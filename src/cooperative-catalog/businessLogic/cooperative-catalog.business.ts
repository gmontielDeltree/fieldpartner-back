import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AccountCategory, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { CooperativeCatalogRepository } from '../cooperative-catalog.repository';
import {
  CooperativeCatalogDto,
  CooperativeCatalogKind,
  KIND_LABEL,
} from '../dto/cooperative-catalog.dto';
import {
  CreateCooperativeCatalogDto,
  UpdateCooperativeCatalogDto,
} from '../dto/create-cooperative-catalog.dto';

const COOPERATIVE_CATEGORIES: AccountCategory[] = [AccountCategory.B, AccountCategory.C];

const prismaCode = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;

/**
 * Rules of the cooperative catalogs (KAN-74): only a cooperative (Cat B/C) keeps them, and the
 * code is unique per account. Duplicates and deletes in use get their own message instead of
 * the global filter's generic one.
 */
@Injectable()
export class CooperativeCatalogBusiness {
  constructor(private readonly repository: CooperativeCatalogRepository) {}

  /** 404 if the account does not exist, 403 `ACCOUNT_NOT_COOPERATIVE` if it is Cat A. */
  async assertCooperative(accountId: string): Promise<void> {
    const account = await this.repository.accountCategory(accountId);
    if (!account) throw new NotFoundException(`Account ${accountId} not found`);
    if (!COOPERATIVE_CATEGORIES.includes(account.category)) {
      throw new BusinessException(
        BusinessErrorCode.ACCOUNT_NOT_COOPERATIVE,
        'Las zonas y categorías de cooperativa son solo para cuentas B/C',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  async create(
    kind: CooperativeCatalogKind,
    accountId: string,
    dto: CreateCooperativeCatalogDto,
  ): Promise<CooperativeCatalogDto> {
    await this.assertCooperative(accountId);
    return this.translate(kind, dto.code, () => this.repository.create(kind, accountId, dto));
  }

  update(
    kind: CooperativeCatalogKind,
    id: string,
    dto: UpdateCooperativeCatalogDto,
  ): Promise<CooperativeCatalogDto> {
    return this.translate(kind, dto.code, () => this.repository.update(kind, id, dto));
  }

  remove(kind: CooperativeCatalogKind, id: string): Promise<CooperativeCatalogDto> {
    return this.translate(kind, undefined, () => this.repository.remove(kind, id));
  }

  private async translate<T>(
    kind: CooperativeCatalogKind,
    code: string | undefined,
    write: () => Promise<T>,
  ): Promise<T> {
    try {
      return await write();
    } catch (error) {
      const label = KIND_LABEL[kind];
      if (prismaCode(error) === 'P2002') {
        throw new BusinessException(
          BusinessErrorCode.DUPLICATE_ENTRY,
          `Ya existe una ${label} con el código ${code}`,
          HttpStatus.CONFLICT,
        );
      }
      // The global filter maps P2003 to 400 "missing reference"; here it means "still in use".
      if (prismaCode(error) === 'P2003') {
        throw new BusinessException(
          BusinessErrorCode.RECORD_IN_USE,
          `La ${label} está en uso en licencias asignadas`,
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }
}
