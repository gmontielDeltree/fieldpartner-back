import { Injectable, NotFoundException } from '@nestjs/common';
import { idempotencyOf } from '../common/idempotency/idempotency';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { WithdrawalOrderRepository, WithdrawalOrderRow } from './withdrawal-order.repository';
import { WithdrawalOrderBusiness } from './businessLogic/withdrawal-order.business';
import { CreateWithdrawalOrderDto } from './dto/create-withdrawal-order.dto';
import { ConfirmWithdrawalDto } from './dto/confirm-withdrawal.dto';
import { WithdrawalOrderQueryDto } from './dto/withdrawal-order-query.dto';
import {
  WithdrawalDto,
  WithdrawalOrderDto,
  toWithdrawalDto,
  toWithdrawalOrderDto,
} from './dto/withdrawal-order.dto';

/**
 * Withdrawal orders (KAN-72). Every operation is scoped to the caller (see account-scope); the
 * writes with stock live in WithdrawalOrderBusiness.
 */
@Injectable()
export class WithdrawalOrderService {
  constructor(
    private readonly repository: WithdrawalOrderRepository,
    private readonly business: WithdrawalOrderBusiness,
  ) {}

  async create(dto: CreateWithdrawalOrderDto, caller: Caller, accountId?: string, idempotencyKey?: string): Promise<WithdrawalOrderDto> {
    const idem = idempotencyOf(idempotencyKey, 'POST /withdrawal-orders', dto);
    return toWithdrawalOrderDto(await this.business.create(resolveTargetAccount(caller, accountId), dto, idem));
  }

  async findAll(caller: Caller, query: WithdrawalOrderQueryDto): Promise<WithdrawalOrderDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toWithdrawalOrderDto);
  }

  async findOne(id: string, caller: Caller): Promise<WithdrawalOrderDto> {
    return toWithdrawalOrderDto(await this.scoped(id, caller));
  }

  async withdrawals(id: string, caller: Caller): Promise<WithdrawalDto[]> {
    const order = await this.scoped(id, caller);
    return (await this.repository.withdrawalsOf(order.id)).map(toWithdrawalDto);
  }

  async confirm(id: string, dto: ConfirmWithdrawalDto, caller: Caller, idempotencyKey?: string): Promise<WithdrawalOrderDto> {
    const order = await this.scoped(id, caller);
    const idem = idempotencyOf(idempotencyKey, `POST /withdrawal-orders/${order.id}/withdrawals`, dto);
    return toWithdrawalOrderDto(await this.business.confirm(order.id, order.accountId, caller.id ?? null, dto, idem));
  }

  async remove(id: string, caller: Caller): Promise<WithdrawalOrderDto> {
    const order = await this.scoped(id, caller);
    return toWithdrawalOrderDto(await this.business.remove(order.id, order.accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  private async scoped(id: string, caller: Caller): Promise<WithdrawalOrderRow> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Withdrawal order ${id} not found`);
    return found;
  }
}
