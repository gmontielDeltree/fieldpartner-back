import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CooperativeCategoryController } from './cooperative-category.controller';
import { CooperativeCategoryRepository } from './cooperative-category.repository';
import { CooperativeCategoryService } from './cooperative-category.service';

@Module({
  imports: [PrismaModule],
  controllers: [CooperativeCategoryController],
  providers: [CooperativeCategoryService, CooperativeCategoryRepository],
  exports: [CooperativeCategoryService],
})
export class CooperativeCategoryModule {}
