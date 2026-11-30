import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CostExpenseController } from './cost-expense.controller';
import { CostExpenseRepository } from './cost-expense.repository';
import { CostExpenseService } from './cost-expense.service';

@Module({
  imports: [PrismaModule],
  controllers: [CostExpenseController],
  providers: [CostExpenseService, CostExpenseRepository],
})
export class CostExpenseModule {}
