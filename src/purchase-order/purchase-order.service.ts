import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { idempotencyOf } from '../common/idempotency/idempotency';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { PurchaseOrderRepository } from './purchase-order.repository';
import { CreatePurchaseOrderDto, PurchaseOrderItemInputDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchaseOrderDto } from './dto/purchase-order.dto';
import { computeTotals } from './businessLogic/purchase-order-data';

/**
 * Purchase orders (KAN-72). Every operation is scoped to the caller (see account-scope). The
 * number comes from the PURCHASE_ORDER numerator inside the create transaction, and the totals
 * are always recomputed here from the lines and the percentages.
 */
@Injectable()
export class PurchaseOrderService {
  constructor(private readonly repository: PurchaseOrderRepository) {}

  async create(dto: CreatePurchaseOrderDto, caller: Caller, accountId?: string, idempotencyKey?: string): Promise<PurchaseOrderDto> {
    const target = resolveTargetAccount(caller, accountId);
    await this.assertReferences(target, dto.businessId, dto.items);
    const totals = computeTotals(dto.items, dto.taxPercentage ?? 0, dto.otherPercentage ?? 0);
    return this.repository.create(target, dto, totals, idempotencyOf(idempotencyKey, 'POST /purchase-orders', dto));
  }

  findAll(caller: Caller, accountId?: string, orderNumber?: number): Promise<PurchaseOrderDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId), orderNumber);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<PurchaseOrderDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Purchase order ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdatePurchaseOrderDto, caller: Caller): Promise<PurchaseOrderDto> {
    const current = await this.findOne(id, caller);
    await this.assertReferences(current.accountId, dto.businessId, dto.items);
    const totals = computeTotals(
      dto.items ?? current.items,
      dto.taxPercentage ?? current.taxPercentage ?? 0,
      dto.otherPercentage ?? current.otherPercentage ?? 0,
    );
    return this.repository.update(id, dto, totals);
  }

  async remove(id: string, caller: Caller): Promise<PurchaseOrderDto> {
    await this.findOne(id, caller);
    return this.repository.remove(id);
  }

  /** The supplier must be a third party of the account and every input usable by it. */
  private async assertReferences(
    accountId: string,
    businessId: string | null | undefined,
    items: PurchaseOrderItemInputDto[] | undefined,
  ): Promise<void> {
    if (businessId && !(await this.repository.businessOf(accountId, businessId))) {
      throw new BadRequestException(`Unknown supplier ${businessId}`);
    }
    if (!items?.length) return;
    const wanted = [...new Set(items.map((item) => item.inputId))];
    const usable = new Set(await this.repository.usableInputIds(accountId, wanted));
    const unknown = wanted.filter((id) => !usable.has(id));
    if (unknown.length) throw new BadRequestException(`Unknown inputs: ${unknown.join(', ')}`);
  }
}
