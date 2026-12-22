import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import {
  CooperativeCategoryController,
  CooperativeZoneController,
} from './cooperative-catalog.controller';
import { CooperativeCatalogService } from './cooperative-catalog.service';
import { CooperativeCatalogRepository } from './cooperative-catalog.repository';
import { CooperativeCatalogBusiness } from './businessLogic/cooperative-catalog.business';

/** Zones and categories of a cooperative (Cat B/C) for its licensed producers (KAN-74). */
@Module({
  imports: [PrismaModule],
  controllers: [CooperativeZoneController, CooperativeCategoryController],
  providers: [CooperativeCatalogService, CooperativeCatalogRepository, CooperativeCatalogBusiness],
  exports: [CooperativeCatalogRepository],
})
export class CooperativeCatalogModule {}
