import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IdempotencyKey } from '../common/idempotency/idempotency';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { ExitFieldService } from './exit-field.service';
import { CreateExitFieldDto } from './dto/create-exit-field.dto';
import { ExitFieldQueryDto } from './dto/exit-field-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
// No PATCH or DELETE (the screens never had them): an exit already took its grain out of the
// stock, and a mistake is corrected with a stock adjustment.
@Controller('exit-fields')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class ExitFieldController {
  constructor(private readonly service: ExitFieldService) {}

  /** The exit and its grain outflow, all or nothing. */
  @Post()
  create(
    @Body() dto: CreateExitFieldDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
    @IdempotencyKey() key?: string,
  ) {
    return this.service.create(dto, req.caller, query.accountId, key);
  }

  @Get()
  findAll(@Query() query: ExitFieldQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }
}
