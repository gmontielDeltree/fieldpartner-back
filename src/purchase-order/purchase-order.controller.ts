import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IdempotencyKey } from '../common/idempotency/idempotency';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { PurchaseOrderQueryDto } from './dto/purchase-order-query.dto';
import { PurchaseOrderService } from './purchase-order.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('purchase-orders')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class PurchaseOrderController {
  constructor(private readonly service: PurchaseOrderService) {}

  @Post()
  create(
    @Body() dto: CreatePurchaseOrderDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
    @IdempotencyKey() key?: string,
  ) {
    return this.service.create(dto, req.caller, query.accountId, key);
  }

  @Get()
  findAll(@Query() query: PurchaseOrderQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query.accountId, query.orderNumber);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseOrderDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
