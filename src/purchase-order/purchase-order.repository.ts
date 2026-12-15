import { Injectable } from '@nestjs/common';
import { IdempotencyRequest, runIdempotent } from '../common/idempotency/idempotency';
import { NumeratorType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NumeratorRepository } from '../numerator/numerator.repository';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PURCHASE_ORDER_SELECT, PurchaseOrderDto } from './dto/purchase-order.dto';
import { PurchaseOrderTotals, itemRows, toDate, today } from './businessLogic/purchase-order-data';

/** The order's own columns from the DTO (no number, account, items or totals). */
const headerColumns = (dto: CreatePurchaseOrderDto | UpdatePurchaseOrderDto) => {
  const columns = { ...dto };
  delete columns.items;
  return { ...columns, creationDate: toDate(dto.creationDate) };
};

@Injectable()
export class PurchaseOrderRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numerators: NumeratorRepository,
  ) {}

  /**
   * One transaction: takes the next PURCHASE_ORDER number and writes the order with its lines.
   * If the write fails the number is given back with the rollback.
   */
  create(accountId: string, dto: CreatePurchaseOrderDto, totals: PurchaseOrderTotals, idem?: IdempotencyRequest): Promise<PurchaseOrderDto> {
    return this.prisma.$transaction((tx) => runIdempotent(tx, accountId, idem, async () => {
      const orderNumber = await this.numerators.takeNext(accountId, NumeratorType.PURCHASE_ORDER, tx);
      const header = headerColumns(dto);
      return tx.purchaseOrder.create({
        data: {
          ...header,
          creationDate: header.creationDate ?? today(),
          ...totals,
          accountId,
          orderNumber,
          items: { create: itemRows(dto.items) },
        },
        select: PURCHASE_ORDER_SELECT,
      });
    }));
  }

  findAll(accountId: string, orderNumber?: number): Promise<PurchaseOrderDto[]> {
    return this.prisma.purchaseOrder.findMany({
      where: { accountId, ...(orderNumber && { orderNumber }) },
      select: PURCHASE_ORDER_SELECT,
      orderBy: { orderNumber: 'desc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<PurchaseOrderDto | null> {
    return this.prisma.purchaseOrder.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: PURCHASE_ORDER_SELECT,
    });
  }

  /** Header, totals and (when sent) the whole list of lines, in one nested write. */
  update(id: string, dto: UpdatePurchaseOrderDto, totals: PurchaseOrderTotals): Promise<PurchaseOrderDto> {
    const data: Prisma.PurchaseOrderUpdateInput = {
      ...headerColumns(dto),
      ...totals,
      ...(dto.items && { items: { deleteMany: {}, create: itemRows(dto.items) } }),
    };
    return this.prisma.purchaseOrder.update({ where: { id }, data, select: PURCHASE_ORDER_SELECT });
  }

  remove(id: string): Promise<PurchaseOrderDto> {
    return this.prisma.purchaseOrder.delete({ where: { id }, select: PURCHASE_ORDER_SELECT });
  }

  // ── References (validated against the caller's account) ───────────────────

  businessOf(accountId: string, id: string) {
    return this.prisma.socialEntity.findFirst({ where: { id, accountId }, select: { id: true } });
  }

  /** Inputs the account may use: its own and the platform ones (`accountId` null). */
  async usableInputIds(accountId: string, ids: string[]): Promise<string[]> {
    const rows = await this.prisma.input.findMany({
      where: { id: { in: ids }, OR: [{ accountId }, { accountId: null }] },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
}

