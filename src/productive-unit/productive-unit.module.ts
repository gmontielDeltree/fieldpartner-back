import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductiveUnitController } from './productive-unit.controller';
import { ProductiveUnitRepository } from './productive-unit.repository';
import { ProductiveUnitService } from './productive-unit.service';
import { ProductiveUnitBusiness } from './businessLogic/productive-unit.business';

@Module({
  imports: [PrismaModule],
  controllers: [ProductiveUnitController],
  providers: [ProductiveUnitService, ProductiveUnitRepository, ProductiveUnitBusiness],
})
export class ProductiveUnitModule {}
