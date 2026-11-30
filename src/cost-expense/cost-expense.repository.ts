import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCostExpenseDto } from './dto/create-cost-expense.dto';
import { UpdateCostExpenseDto } from './dto/update-cost-expense.dto';
import { COST_EXPENSE_SELECT, CostExpenseDto } from './dto/cost-expense.dto';

@Injectable()
export class CostExpenseRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, dto: CreateCostExpenseDto): Promise<CostExpenseDto> {
    return this.prisma.costExpense.create({ data: { ...dto, accountId }, select: COST_EXPENSE_SELECT });
  }

  findAll(accountId: string): Promise<CostExpenseDto[]> {
    return this.prisma.costExpense.findMany({
      where: { accountId },
      select: COST_EXPENSE_SELECT,
      orderBy: { costCode: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<CostExpenseDto | null> {
    return this.prisma.costExpense.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: COST_EXPENSE_SELECT,
    });
  }

  update(id: string, dto: UpdateCostExpenseDto): Promise<CostExpenseDto> {
    return this.prisma.costExpense.update({ where: { id }, data: dto, select: COST_EXPENSE_SELECT });
  }

  remove(id: string): Promise<CostExpenseDto> {
    return this.prisma.costExpense.delete({ where: { id }, select: COST_EXPENSE_SELECT });
  }
}
