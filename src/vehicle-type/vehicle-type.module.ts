import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { VehicleTypeController } from './vehicle-type.controller';
import { VehicleTypeRepository } from './vehicle-type.repository';
import { VehicleTypeService } from './vehicle-type.service';

@Module({
  imports: [PrismaModule],
  controllers: [VehicleTypeController],
  providers: [VehicleTypeService, VehicleTypeRepository],
})
export class VehicleTypeModule {}
