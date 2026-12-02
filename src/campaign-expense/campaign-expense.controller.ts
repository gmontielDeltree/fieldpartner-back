import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CampaignExpenseService } from './campaign-expense.service';
import { CreateCampaignExpenseDto } from './dto/create-campaign-expense.dto';
import { UpdateCampaignExpenseDto } from './dto/update-campaign-expense.dto';
import { CampaignExpenseQueryDto } from './dto/campaign-expense-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('campaign-expenses')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class CampaignExpenseController {
  constructor(private readonly service: CampaignExpenseService) {}

  /** Expense + its lines in one write; the same lot twice is 409; closed campaign 409. */
  @Post()
  create(
    @Body() dto: CreateCampaignExpenseDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: CampaignExpenseQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCampaignExpenseDto, @Req() req: Request & { caller: Caller }) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
