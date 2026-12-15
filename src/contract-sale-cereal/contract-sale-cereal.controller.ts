import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IdempotencyKey } from '../common/idempotency/idempotency';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { ContractSaleCerealService } from './contract-sale-cereal.service';
import { CreateContractSaleCerealDto } from './dto/create-contract-sale-cereal.dto';
import { UpdateContractSaleCerealDto } from './dto/update-contract-sale-cereal.dto';
import { UpdateDeliveryDateDto } from './dto/update-delivery-date.dto';
import { ContractSaleCerealQueryDto } from './dto/contract-sale-cereal-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
// No DELETE (the screens never had one): a contract is deactivated with `isActive`.
@Controller('contract-sale-cereals')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class ContractSaleCerealController {
  constructor(private readonly service: ContractSaleCerealService) {}

  /** Number + contract + delivery dates + committed kg, all or nothing. */
  @Post()
  create(
    @Body() dto: CreateContractSaleCerealDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
    @IdempotencyKey() key?: string,
  ) {
    return this.service.create(dto, req.caller, query.accountId, key);
  }

  @Get()
  findAll(@Query() query: ContractSaleCerealQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  /** Contract, delivery dates and the committed kg difference, all or nothing. */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateContractSaleCerealDto, @Req() req: Request & { caller: Caller }) {
    return this.service.update(id, dto, req.caller);
  }

  @Patch(':id/delivery-dates/:dateId')
  updateDeliveryDate(
    @Param('id') id: string,
    @Param('dateId') dateId: string,
    @Body() dto: UpdateDeliveryDateDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.updateDeliveryDate(id, dateId, dto, req.caller);
  }
}
