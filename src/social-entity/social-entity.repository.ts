import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSocialEntityDto } from './dto/create-social-entity.dto';
import { UpdateSocialEntityDto } from './dto/update-social-entity.dto';
import { SOCIAL_ENTITY_SELECT, SocialEntityDto } from './dto/social-entity.dto';
import { socialEntityColumns } from './businessLogic/social-entity-data';

@Injectable()
export class SocialEntityRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, dto: CreateSocialEntityDto): Promise<SocialEntityDto> {
    return this.prisma.socialEntity.create({
      data: { ...socialEntityColumns(dto), accountId },
      select: SOCIAL_ENTITY_SELECT,
    });
  }

  findAll(accountId: string, category?: string): Promise<SocialEntityDto[]> {
    return this.prisma.socialEntity.findMany({
      where: { accountId, ...(category && { categories: { has: category } }) },
      select: SOCIAL_ENTITY_SELECT,
      orderBy: [{ businessName: 'asc' }, { fullName: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<SocialEntityDto | null> {
    return this.prisma.socialEntity.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: SOCIAL_ENTITY_SELECT,
    });
  }

  update(id: string, dto: UpdateSocialEntityDto): Promise<SocialEntityDto> {
    return this.prisma.socialEntity.update({ where: { id }, data: socialEntityColumns(dto), select: SOCIAL_ENTITY_SELECT });
  }

  /** P2003 when a document still points at it (the service turns it into 409). */
  remove(id: string): Promise<SocialEntityDto> {
    return this.prisma.socialEntity.delete({ where: { id }, select: SOCIAL_ENTITY_SELECT });
  }

  /** The subset of `codes` that exist as EntityCategory codes. */
  async existingCategoryCodes(codes: string[]): Promise<string[]> {
    if (!codes.length) return [];
    const rows = await this.prisma.entityCategory.findMany({ where: { code: { in: codes } }, select: { code: true } });
    return rows.map((row) => row.code);
  }
}
