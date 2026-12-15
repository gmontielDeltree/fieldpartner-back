import { Injectable } from '@nestjs/common';
import { AccountCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  COOPERATIVE_CATALOG_SELECT,
  CooperativeCatalogDto,
  CooperativeCatalogKind,
} from './dto/cooperative-catalog.dto';
import {
  CreateCooperativeCatalogDto,
  UpdateCooperativeCatalogDto,
} from './dto/create-cooperative-catalog.dto';

/** Zones and categories have the same columns: one repository, the delegate picked by kind. */
@Injectable()
export class CooperativeCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Both delegates have the same shape; Prisma types them apart, so the union is narrowed here.
  private delegate(kind: CooperativeCatalogKind) {
    return (kind === 'zones' ? this.prisma.cooperativeZone : this.prisma.cooperativeCategory) as
      PrismaService['cooperativeZone'];
  }

  accountCategory(accountId: string): Promise<{ category: AccountCategory } | null> {
    return this.prisma.account.findUnique({ where: { id: accountId }, select: { category: true } });
  }

  create(
    kind: CooperativeCatalogKind,
    accountId: string,
    dto: CreateCooperativeCatalogDto,
  ): Promise<CooperativeCatalogDto> {
    return this.delegate(kind).create({
      data: { ...dto, accountId },
      select: COOPERATIVE_CATALOG_SELECT,
    });
  }

  findAll(kind: CooperativeCatalogKind, accountId: string): Promise<CooperativeCatalogDto[]> {
    return this.delegate(kind).findMany({
      where: { accountId },
      select: COOPERATIVE_CATALOG_SELECT,
      orderBy: { code: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(
    kind: CooperativeCatalogKind,
    id: string,
    accountId?: string,
  ): Promise<CooperativeCatalogDto | null> {
    return this.delegate(kind).findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: COOPERATIVE_CATALOG_SELECT,
    });
  }

  update(
    kind: CooperativeCatalogKind,
    id: string,
    dto: UpdateCooperativeCatalogDto,
  ): Promise<CooperativeCatalogDto> {
    return this.delegate(kind).update({ where: { id }, data: dto, select: COOPERATIVE_CATALOG_SELECT });
  }

  remove(kind: CooperativeCatalogKind, id: string): Promise<CooperativeCatalogDto> {
    return this.delegate(kind).delete({ where: { id }, select: COOPERATIVE_CATALOG_SELECT });
  }
}
