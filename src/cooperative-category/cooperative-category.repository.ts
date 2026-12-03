import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { COOPERATIVE_CATEGORY_SELECT, CooperativeCategoryDto } from './dto/cooperative-category.dto';

type CategoryData = { code: string; description: string };

@Injectable()
export class CooperativeCategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, data: CategoryData): Promise<CooperativeCategoryDto> {
    return this.prisma.cooperativeCategory.create({
      data: { ...data, accountId },
      select: COOPERATIVE_CATEGORY_SELECT,
    });
  }

  findAll(accountId: string): Promise<CooperativeCategoryDto[]> {
    return this.prisma.cooperativeCategory.findMany({
      where: { accountId },
      select: COOPERATIVE_CATEGORY_SELECT,
      orderBy: { code: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<CooperativeCategoryDto | null> {
    return this.prisma.cooperativeCategory.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: COOPERATIVE_CATEGORY_SELECT,
    });
  }

  update(id: string, data: Partial<CategoryData>): Promise<CooperativeCategoryDto> {
    return this.prisma.cooperativeCategory.update({
      where: { id },
      data,
      select: COOPERATIVE_CATEGORY_SELECT,
    });
  }

  remove(id: string): Promise<CooperativeCategoryDto> {
    return this.prisma.cooperativeCategory.delete({ where: { id }, select: COOPERATIVE_CATEGORY_SELECT });
  }
}
