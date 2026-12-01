import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StockModule } from '../stock/stock.module';
import { ExitFieldController } from './exit-field.controller';
import { ExitFieldRepository } from './exit-field.repository';
import { ExitFieldService } from './exit-field.service';
import { ExitFieldBusiness } from './businessLogic/exit-field.business';

/** Field exits with their grain outflow (KAN-72). */
@Module({
  imports: [PrismaModule, StockModule],
  controllers: [ExitFieldController],
  providers: [ExitFieldService, ExitFieldRepository, ExitFieldBusiness],
})
export class ExitFieldModule {}
