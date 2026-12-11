import { Injectable } from '@nestjs/common';
import { Prisma, WithdrawalState } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WITHDRAWAL_ORDER_SELECT, WITHDRAWAL_SELECT } from './dto/withdrawal-order.dto';
import { WithdrawalOrderQueryDto } from './dto/withdrawal-order-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

export type WithdrawalOrderRow = Prisma.WithdrawalOrderGetPayload<{ select: typeof WITHDRAWAL_ORDER_SELECT }>;

@Injectable()
export class WithdrawalOrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ─────────────────────────────────────────────────────────────────

  findAll(accountId: string, filter: Omit<WithdrawalOrderQueryDto, 'accountId'>): Promise<WithdrawalOrderRow[]> {
    return this.prisma.withdrawalOrder.findMany({
      where: {
        accountId,
        ...(filter.orderNumber && { orderNumber: filter.orderNumber }),
        ...(filter.campaignId && { campaignId: filter.campaignId }),
        ...(filter.fieldName && { fieldName: filter.fieldName }),
        ...(filter.contractorId && { contractorId: filter.contractorId }),
      },
      select: WITHDRAWAL_ORDER_SELECT,
      orderBy: { orderNumber: 'desc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN, or an id already scoped). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<WithdrawalOrderRow | null> {
    return db.withdrawalOrder.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: WITHDRAWAL_ORDER_SELECT,
    });
  }

  /** Every confirmed withdrawal of the order's lines, oldest first. */
  withdrawalsOf(orderId: string) {
    return this.prisma.withdrawalOrderWithdrawal.findMany({
      where: { item: { withdrawalOrderId: orderId } },
      select: WITHDRAWAL_SELECT,
      orderBy: [{ withdrawalDate: 'asc' }, { createdAt: 'asc' }],
    });
  }

  // ── Writes (inside the business transaction) ──────────────────────────────

  /** Locks the order until the transaction ends: two withdrawals on it run one after the other. */
  async lockOrder(id: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM withdrawal_orders WHERE id = ${id} FOR UPDATE`;
  }

  create(data: Prisma.WithdrawalOrderUncheckedCreateInput, db: Db): Promise<WithdrawalOrderRow> {
    return db.withdrawalOrder.create({ data, select: WITHDRAWAL_ORDER_SELECT });
  }

  async setWithdrawn(itemId: string, withdrawnAmount: Prisma.Decimal, db: Db): Promise<void> {
    await db.withdrawalOrderItem.update({ where: { id: itemId }, data: { withdrawnAmount }, select: { id: true } });
  }

  async insertWithdrawals(rows: Prisma.WithdrawalOrderWithdrawalCreateManyInput[], db: Db): Promise<void> {
    await db.withdrawalOrderWithdrawal.createMany({ data: rows });
  }

  async setState(id: string, state: WithdrawalState, db: Db): Promise<void> {
    await db.withdrawalOrder.update({ where: { id }, data: { state }, select: { id: true } });
  }

  /** Whether the order is the reservation of a scheduled labor (`Activity.withdrawalOrderId`). */
  async isActivityReservation(id: string, db: Db): Promise<boolean> {
    return (await db.activity.count({ where: { withdrawalOrderId: id } })) > 0;
  }

  delete(id: string, db: Db): Promise<WithdrawalOrderRow> {
    return db.withdrawalOrder.delete({ where: { id }, select: WITHDRAWAL_ORDER_SELECT });
  }

  // ── References (validated against the account) ────────────────────────────

  campaignOf(accountId: string, id: string, db: Db) {
    return db.campaign.findFirst({ where: { id, accountId }, select: { id: true } });
  }

  socialEntitiesOf(accountId: string, ids: string[], db: Db) {
    return db.socialEntity.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  /** Inputs of the account or of the platform, with the unit their movements are written in. */
  usableInputs(accountId: string, ids: string[], db: Db) {
    return db.input.findMany({
      where: { id: { in: ids }, OR: [{ accountId }, { accountId: null }] },
      select: { id: true, unitMeasurement: true },
    });
  }

  depositsOf(accountId: string, ids: string[], db: Db) {
    return db.deposit.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }
}
