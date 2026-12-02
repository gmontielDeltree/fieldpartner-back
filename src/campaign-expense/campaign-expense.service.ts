import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CampaignExpenseRepository } from './campaign-expense.repository';
import { CampaignExpenseBusiness } from './businessLogic/campaign-expense.business';
import { CreateCampaignExpenseDto } from './dto/create-campaign-expense.dto';
import { UpdateCampaignExpenseDto } from './dto/update-campaign-expense.dto';
import { CampaignExpenseQueryDto } from './dto/campaign-expense-query.dto';
import { CampaignExpenseDto, toCampaignExpenseDto } from './dto/campaign-expense.dto';

/**
 * Campaign expenses (KAN-73). Every operation is scoped to the caller (see account-scope); the
 * writes live in CampaignExpenseBusiness.
 */
@Injectable()
export class CampaignExpenseService {
  constructor(
    private readonly repository: CampaignExpenseRepository,
    private readonly business: CampaignExpenseBusiness,
  ) {}

  async create(dto: CreateCampaignExpenseDto, caller: Caller, accountId?: string): Promise<CampaignExpenseDto> {
    return toCampaignExpenseDto(await this.business.create(resolveTargetAccount(caller, accountId), dto));
  }

  async findAll(caller: Caller, query: CampaignExpenseQueryDto): Promise<CampaignExpenseDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toCampaignExpenseDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CampaignExpenseDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Campaign expense ${id} not found`);
    return toCampaignExpenseDto(found);
  }

  async update(id: string, dto: UpdateCampaignExpenseDto, caller: Caller): Promise<CampaignExpenseDto> {
    return toCampaignExpenseDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async remove(id: string, caller: Caller): Promise<void> {
    await this.business.remove(id, accountFilter(caller));
  }
}
