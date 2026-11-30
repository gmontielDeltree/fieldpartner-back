import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NumeratorModule } from '../numerator/numerator.module';
import { PurchaseOrderController } from './purchase-order.controller';
import { PurchaseOrderRepository } from './purchase-order.repository';
import { PurchaseOrderService } from './purchase-order.service';

@Module({
  imports: [PrismaModule, NumeratorModule],
  controllers: [PurchaseOrderController],
  providers: [PurchaseOrderService, PurchaseOrderRepository],
})
export class PurchaseOrderModule {}
