import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IdempotencyKey } from '../common/idempotency/idempotency';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { WithdrawalOrderService } from './withdrawal-order.service';
import { CreateWithdrawalOrderDto } from './dto/create-withdrawal-order.dto';
import { ConfirmWithdrawalDto } from './dto/confirm-withdrawal.dto';
import { WithdrawalOrderQueryDto } from './dto/withdrawal-order-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
// No PATCH: an order changes only through its withdrawals (or is deleted).
@Controller('withdrawal-orders')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class WithdrawalOrderController {
  constructor(private readonly service: WithdrawalOrderService) {}

  @Post()
  create(
    @Body() dto: CreateWithdrawalOrderDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
    @IdempotencyKey() key?: string,
  ) {
    return this.service.create(dto, req.caller, query.accountId, key);
  }

  @Get()
  findAll(@Query() query: WithdrawalOrderQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  /** History of the order: every confirmed withdrawal of its lines. */
  @Get(':id/withdrawals')
  withdrawals(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.withdrawals(id, req.caller);
  }

  /** Confirms a withdrawal: stock outflow, withdrawn amounts, history and state, all or nothing. */
  @Post(':id/withdrawals')
  confirm(
    @Param('id') id: string,
    @Body() dto: ConfirmWithdrawalDto,
    @Req() req: Request & { caller: Caller },
    @IdempotencyKey() key?: string,
  ) {
    return this.service.confirm(id, dto, req.caller, key);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
