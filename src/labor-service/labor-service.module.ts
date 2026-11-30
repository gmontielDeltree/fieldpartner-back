import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LaborServiceController } from './labor-service.controller';
import { LaborServiceRepository } from './labor-service.repository';
import { LaborServiceService } from './labor-service.service';

@Module({
  imports: [PrismaModule],
  controllers: [LaborServiceController],
  providers: [LaborServiceService, LaborServiceRepository],
})
export class LaborServiceModule {}
