import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { OriginDestinationController } from './origin-destination.controller';
import { OriginDestinationRepository } from './origin-destination.repository';
import { OriginDestinationService } from './origin-destination.service';

@Module({
  imports: [PrismaModule],
  controllers: [OriginDestinationController],
  providers: [OriginDestinationService, OriginDestinationRepository],
})
export class OriginDestinationModule {}
