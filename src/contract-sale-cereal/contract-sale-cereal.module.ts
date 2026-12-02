import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StockModule } from '../stock/stock.module';
import { NumeratorModule } from '../numerator/numerator.module';
import { ContractSaleCerealController } from './contract-sale-cereal.controller';
import { ContractSaleCerealRepository } from './contract-sale-cereal.repository';
import { ContractSaleCerealService } from './contract-sale-cereal.service';
import { ContractSaleCerealBusiness } from './businessLogic/contract-sale-cereal.business';

/** Cereal sale contracts with their delivery dates and committed kg (KAN-73). */
@Module({
  imports: [PrismaModule, StockModule, NumeratorModule],
  controllers: [ContractSaleCerealController],
  providers: [ContractSaleCerealService, ContractSaleCerealRepository, ContractSaleCerealBusiness],
})
export class ContractSaleCerealModule {}
