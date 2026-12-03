import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NumeratorModule } from '../numerator/numerator.module';
import { StockModule } from '../stock/stock.module';
import { WithdrawalOrderModule } from '../withdrawal-order/withdrawal-order.module';
import { ActivityController, CropCycleController } from './activity.controller';
import { CropCycleRepository } from './crop-cycle.repository';
import { ActivityRepository } from './activity.repository';
import { CropCycleService } from './crop-cycle.service';
import { ActivityService } from './activity.service';
import { CropCycleBusiness } from './businessLogic/crop-cycle.business';
import { ActivityBusiness } from './businessLogic/activity.business';

/** Crop cycles, their valuation and their labors (KAN-76): routes /crop-cycles and /activities. */
@Module({
  imports: [PrismaModule, WithdrawalOrderModule, StockModule, NumeratorModule],
  controllers: [CropCycleController, ActivityController],
  providers: [CropCycleRepository, ActivityRepository, CropCycleService, ActivityService, CropCycleBusiness, ActivityBusiness],
})
export class ActivityModule {}
