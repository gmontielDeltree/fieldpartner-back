import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CampaignExpenseController } from './campaign-expense.controller';
import { CampaignExpenseRepository } from './campaign-expense.repository';
import { CampaignExpenseService } from './campaign-expense.service';
import { CampaignExpenseBusiness } from './businessLogic/campaign-expense.business';

/** Campaign expenses with their line tables (KAN-73). */
@Module({
  imports: [PrismaModule],
  controllers: [CampaignExpenseController],
  providers: [CampaignExpenseService, CampaignExpenseRepository, CampaignExpenseBusiness],
})
export class CampaignExpenseModule {}
