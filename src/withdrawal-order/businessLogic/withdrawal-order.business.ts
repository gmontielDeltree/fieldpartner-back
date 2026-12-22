import { HttpStatus, Injectable } from '@nestjs/common';
import { IdempotencyRequest, runIdempotent } from '../../common/idempotency/idempotency';
import { InOutDirection, NumeratorType, Prisma, StockItemType, WithdrawalState } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { NumeratorRepository } from '../../numerator/numerator.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { PlannedChange, StockBusiness } from '../../stock/businessLogic/stock.business';
import { StockKey, stockKeyOf } from '../../stock/businessLogic/stock.rules';
import { StockRepository } from '../../stock/stock.repository';
import { ConfirmWithdrawalDto } from '../dto/confirm-withdrawal.dto';
import { CreateWithdrawalOrderDto } from '../dto/create-withdrawal-order.dto';
import { WithdrawalOrderRow, WithdrawalOrderRepository } from '../withdrawal-order.repository';
import { assertNewItem, pendingOf, planWithdrawal, stateOf, toAmount } from './withdrawal-order.rules';

type Tx = Prisma.TransactionClient;

/** Movement type of the outflows (`movement_types.name`, seed `mvt-withdraw`). */
export const WITHDRAWAL_MOVEMENT_TYPE = 'Orden de Retiro';
/** `stock_movements.sourceType` of the outflows; `sourceId` is the order id. */
export const WITHDRAWAL_SOURCE = 'WITHDRAWAL_ORDER';

const text = (value?: string | null) => (value ?? '').trim();
const ref = (value?: string | null) => text(value) || null;

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

const today = () => new Date(new Date().toISOString().slice(0, 10));

interface ItemPlace {
  inputId: string;
  depositId: string;
  location: string;
  nroLot: string;
}

/**
 * Withdrawal orders (KAN-72). Each operation is one transaction over the order, its lines, its
 * history and the stock (through `StockBusiness.*Within`): nothing is undone by hand.
 *   - create: CLIENT number + order + lines + reservation of what each line has pending;
 *   - confirm: outflow "Orden de Retiro" per line releasing that reservation (unless the
 *     activity already moved the stock), withdrawn amounts, history and state;
 *   - remove: releases what was still pending and deletes the order (lines and history cascade).
 */
@Injectable()
export class WithdrawalOrderBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: WithdrawalOrderRepository,
    private readonly numerators: NumeratorRepository,
    private readonly stock: StockBusiness,
    private readonly stocks: StockRepository,
  ) {}

  create(accountId: string, dto: CreateWithdrawalOrderDto, idem?: IdempotencyRequest): Promise<WithdrawalOrderRow> {
    return this.prisma.$transaction((tx) => runIdempotent(tx, accountId, idem, () => this.createWithin(tx, accountId, dto)));
  }

  /** Same as `create`, inside the caller's transaction (a scheduled labor, KAN-76). */
  async createWithin(tx: Tx, accountId: string, dto: CreateWithdrawalOrderDto): Promise<WithdrawalOrderRow> {
    const campaignId = ref(dto.campaignId);
    const items = dto.items.map((item) => {
      const row = {
        inputId: item.inputId,
        depositId: item.depositId,
        location: text(item.location),
        nroLot: text(item.nroLot),
        originalAmount: toAmount(item.originalAmount),
        withdrawnAmount: toAmount(item.withdrawnAmount ?? 0),
      };
      assertNewItem(row.originalAmount, row.withdrawnAmount);
      return row;
    });

    await this.assertReferences(accountId, dto, tx);
    const orderNumber = await this.numerators.takeNext(accountId, NumeratorType.CLIENT, tx);
    const created = await this.orders.create(
      {
        accountId,
        orderNumber,
        orderType: dto.orderType,
        state: stateOf(items),
        campaignId,
        withdrawId: ref(dto.withdrawId),
        contractorId: ref(dto.contractorId),
        fieldName: ref(dto.fieldName),
        reason: ref(dto.reason),
        unitMeasurement: ref(dto.unitMeasurement),
        zafra: ref(dto.zafra),
        cropData: (dto.cropData ?? Prisma.DbNull) as Prisma.InputJsonValue,
        labor: ref(dto.labor),
        laborNro: ref(dto.laborNro),
        creationDate: dto.creationDate ? new Date(dto.creationDate) : today(),
        items: { create: items },
      },
      tx,
    );

    const reservations: { key: StockKey; delta: number }[] = [];
    for (const item of items) {
      const pending = pendingOf(item);
      if (pending.isZero()) continue;
      reservations.push({ key: await this.stockKeyFor(accountId, campaignId, item, tx), delta: pending.toNumber() });
    }
    if (reservations.length) await this.stock.reserveWithin(tx, accountId, reservations);
    return created;
  }

  /** `orderId` already scoped to the caller's account by the service. */
  confirm(orderId: string, accountId: string, userId: string | null, dto: ConfirmWithdrawalDto, idem?: IdempotencyRequest): Promise<WithdrawalOrderRow> {
    return this.prisma.$transaction((tx) => runIdempotent(tx, accountId, idem, async () => {
      await this.orders.lockOrder(orderId, tx);
      const order = (await this.orders.findOne(orderId, accountId, tx)) as WithdrawalOrderRow;
      if (order.state === WithdrawalState.COMPLETED) {
        throw new BusinessException(
          BusinessErrorCode.WITHDRAWAL_ORDER_COMPLETED,
          `La orden de retiro N° ${order.orderNumber} ya está completada`,
          HttpStatus.CONFLICT,
        );
      }
      const plan = planWithdrawal(order.items, dto.items);
      const planned = order.items.flatMap((item) => {
        const amount = plan.get(item.id);
        return amount ? [{ item, amount }] : [];
      });

      if (dto.skipStock) {
        // No movement, but the reservation of what is withdrawn is released (as `completeWithin`
        // does): otherwise it stays reserved with no pending line to ever release it.
        const releases: { key: StockKey; delta: number }[] = [];
        for (const { item, amount } of planned) {
          const key = await this.stocks.findMatchingSupplyStock(accountId, { ...item, campaignId: order.campaignId }, tx);
          if (key) releases.push({ key, delta: -amount.toNumber() });
        }
        if (releases.length) await this.stock.reserveWithin(tx, accountId, releases);
      } else {
        const movementType = await this.stocks.movementTypeByName(WITHDRAWAL_MOVEMENT_TYPE, tx);
        if (!movementType) throw invalidReference(`El tipo de movimiento "${WITHDRAWAL_MOVEMENT_TYPE}"`);
        const inputIds = [...new Set(planned.map(({ item }) => item.inputId))];
        const units = new Map((await this.orders.usableInputs(accountId, inputIds, tx)).map((i) => [i.id, i.unitMeasurement]));
        const changes: PlannedChange[] = [];
        for (const { item, amount } of planned) {
          changes.push({
            key: await this.stockKeyFor(accountId, order.campaignId, item, tx),
            direction: InOutDirection.OUT,
            amount: amount.toNumber(),
            releaseReserved: amount.toNumber(),
            unitMeasurement: units.get(item.inputId) ?? undefined,
          });
        }
        await this.stock.moveWithin(tx, accountId, userId, changes, {
          movementTypeId: movementType.id,
          operationDate: dto.withdrawalDate,
          detail: `Orden de retiro N° ${order.orderNumber}`,
          voucher: String(order.orderNumber),
          currency: dto.currency,
          sourceType: WITHDRAWAL_SOURCE,
          sourceId: order.id,
        });
      }

      const withdrawalDate = new Date(dto.withdrawalDate);
      const finalItems = order.items.map((item) => {
        const amount = plan.get(item.id);
        return amount ? { ...item, withdrawnAmount: item.withdrawnAmount.plus(amount) } : item;
      });
      for (const item of finalItems) {
        if (plan.has(item.id)) await this.orders.setWithdrawn(item.id, item.withdrawnAmount, tx);
      }
      await this.orders.insertWithdrawals(
        [...plan].map(([itemId, amount]) => ({ itemId, amount, withdrawalDate, userId })),
        tx,
      );
      await this.orders.setState(order.id, stateOf(finalItems), tx);
      return (await this.orders.findOne(order.id, accountId, tx)) as WithdrawalOrderRow;
    }));
  }

  /**
   * DELETE /withdrawal-orders/:id: releases what each line still had reserved and deletes the order.
   * Not a COMPLETED order (its stock already went out: 409 WITHDRAWAL_ORDER_COMPLETED) nor the
   * reservation of a labor (409 WITHDRAWAL_ORDER_OF_ACTIVITY: it is released by unscheduling or
   * deleting the labor, which calls `removeWithin`).
   */
  remove(orderId: string, accountId: string): Promise<WithdrawalOrderRow> {
    return this.prisma.$transaction(async (tx) => {
      await this.orders.lockOrder(orderId, tx);
      const order = (await this.orders.findOne(orderId, accountId, tx)) as WithdrawalOrderRow;
      if (order.state === WithdrawalState.COMPLETED) {
        throw new BusinessException(
          BusinessErrorCode.WITHDRAWAL_ORDER_COMPLETED,
          `La orden de retiro N° ${order.orderNumber} está completada: no se borra (el stock ya salió)`,
          HttpStatus.CONFLICT,
        );
      }
      if (await this.orders.isActivityReservation(order.id, tx)) {
        throw new BusinessException(
          BusinessErrorCode.WITHDRAWAL_ORDER_OF_ACTIVITY,
          `La orden de retiro N° ${order.orderNumber} es la reserva de una labor programada: se libera desprogramando o borrando la labor`,
          HttpStatus.CONFLICT,
        );
      }
      return this.removeWithin(tx, accountId, orderId);
    });
  }

  /** Same as `remove`, inside the caller's transaction (a scheduled labor, KAN-76). */
  async removeWithin(tx: Tx, accountId: string, orderId: string): Promise<WithdrawalOrderRow> {
    await this.orders.lockOrder(orderId, tx);
    const order = (await this.orders.findOne(orderId, accountId, tx)) as WithdrawalOrderRow;
    const releases: { key: StockKey; delta: number }[] = [];
    for (const item of order.items) {
      const pending = pendingOf(item);
      if (pending.isZero()) continue;
      // Without a balance row there is nothing reserved to release.
      const key = await this.stocks.findMatchingSupplyStock(accountId, { ...item, campaignId: order.campaignId }, tx);
      if (key) releases.push({ key, delta: -pending.toNumber() });
    }
    if (releases.length) await this.stock.reserveWithin(tx, accountId, releases);
    return this.orders.delete(order.id, tx);
  }

  /**
   * The execution of the labor that owns the order (KAN-76) used the supplies: what each line still had
   * pending is released from the reservation (no movement: the execution takes the stock out with its own
   * "Labores" outflow), recorded as withdrawn on `withdrawalDate` and the order is COMPLETED. The order
   * comes locked (`lockedOrder`), inside the caller's transaction.
   */
  async completeWithin(
    tx: Tx,
    accountId: string,
    order: WithdrawalOrderRow,
    userId: string | null,
    withdrawalDate: Date,
  ): Promise<void> {
    const pending = order.items.map((item) => ({ item, amount: pendingOf(item) })).filter(({ amount }) => !amount.isZero());
    const releases: { key: StockKey; delta: number }[] = [];
    for (const { item, amount } of pending) {
      const key = await this.stocks.findMatchingSupplyStock(accountId, { ...item, campaignId: order.campaignId }, tx);
      if (key) releases.push({ key, delta: -amount.toNumber() });
      await this.orders.setWithdrawn(item.id, item.originalAmount, tx);
    }
    if (releases.length) await this.stock.reserveWithin(tx, accountId, releases);
    if (pending.length) {
      await this.orders.insertWithdrawals(
        pending.map(({ item, amount }) => ({ itemId: item.id, amount, withdrawalDate, userId })),
        tx,
      );
    }
    await this.orders.setState(order.id, WithdrawalState.COMPLETED, tx);
  }

  /** An order locked (`FOR UPDATE`) with its lines; null when it no longer exists. */
  async lockedOrder(tx: Tx, accountId: string, orderId: string): Promise<WithdrawalOrderRow | null> {
    await this.orders.lockOrder(orderId, tx);
    return this.orders.findOne(orderId, accountId, tx);
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /**
   * The balance row of a line: the matching one (`findMatchingSupplyStock`) or, when there is
   * none yet, the line's own identity under the order's campaign (the stock creates it; an
   * outflow there only passes if the deposit allows negative stock). Also the row an activity execution
   * takes its supplies from (KAN-76).
   */
  async stockKeyFor(accountId: string, campaignId: string | null, item: ItemPlace, tx: Tx): Promise<StockKey> {
    const found = await this.stocks.findMatchingSupplyStock(accountId, { ...item, campaignId }, tx);
    return (
      found ??
      stockKeyOf({
        itemType: StockItemType.SUPPLY,
        inputId: item.inputId,
        campaignId,
        depositId: item.depositId,
        location: item.location,
        nroLot: item.nroLot,
      })
    );
  }

  /** Campaign, third parties, inputs and deposits of the order belong to (or are usable by) the account. */
  private async assertReferences(accountId: string, dto: CreateWithdrawalOrderDto, tx: Tx): Promise<void> {
    const campaignId = ref(dto.campaignId);
    if (campaignId && !(await this.orders.campaignOf(accountId, campaignId, tx))) throw invalidReference('La campaña indicada');
    const parties = [...new Set([ref(dto.withdrawId), ref(dto.contractorId)].filter((id): id is string => !!id))];
    if (parties.length && (await this.orders.socialEntitiesOf(accountId, parties, tx)).length !== parties.length) {
      throw invalidReference('El tercero indicado');
    }
    const inputIds = [...new Set(dto.items.map((i) => i.inputId))];
    if ((await this.orders.usableInputs(accountId, inputIds, tx)).length !== inputIds.length) {
      throw invalidReference('El insumo indicado');
    }
    const depositIds = [...new Set(dto.items.map((i) => i.depositId))];
    if ((await this.orders.depositsOf(accountId, depositIds, tx)).length !== depositIds.length) {
      throw invalidReference('El depósito indicado');
    }
  }
}
