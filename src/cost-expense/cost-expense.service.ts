import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CostExpenseRepository } from './cost-expense.repository';
import { CreateCostExpenseDto } from './dto/create-cost-expense.dto';
import { UpdateCostExpenseDto } from './dto/update-cost-expense.dto';
import { CostExpenseDto } from './dto/cost-expense.dto';

/** Cost and expense concepts of an account (KAN-72); the code is unique per account. Every operation is scoped to the caller (see account-scope). */
@Injectable()
export class CostExpenseService {
  constructor(private readonly repository: CostExpenseRepository) {}

  create(dto: CreateCostExpenseDto, caller: Caller, accountId?: string): Promise<CostExpenseDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string): Promise<CostExpenseDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CostExpenseDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Cost expense ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateCostExpenseDto, caller: Caller): Promise<CostExpenseDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<CostExpenseDto> {
    await this.findOne(id, caller);
    return this.repository.remove(id);
  }
}
