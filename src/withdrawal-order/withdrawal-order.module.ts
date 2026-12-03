import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NumeratorModule } from '../numerator/numerator.module';
import { StockModule } from '../stock/stock.module';
import { WithdrawalOrderController } from './withdrawal-order.controller';
import { WithdrawalOrderRepository } from './withdrawal-order.repository';
import { WithdrawalOrderService } from './withdrawal-order.service';
import { WithdrawalOrderBusiness } from './businessLogic/withdrawal-order.business';

/** Withdrawal orders with their lines, history and stock reservation (KAN-72). */
@Module({
  imports: [PrismaModule, NumeratorModule, StockModule],
  controllers: [WithdrawalOrderController],
  providers: [WithdrawalOrderService, WithdrawalOrderRepository, WithdrawalOrderBusiness],
  exports: [WithdrawalOrderBusiness],
})
export class WithdrawalOrderModule {}
