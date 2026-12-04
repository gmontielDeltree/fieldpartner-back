import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { BusinessErrorCode, BusinessException } from '../common/exceptions/business.exception';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CooperativeCategoryRepository } from './cooperative-category.repository';
import { CreateCooperativeCategoryDto } from './dto/create-cooperative-category.dto';
import { UpdateCooperativeCategoryDto } from './dto/update-cooperative-category.dto';
import { CooperativeCategoryDto } from './dto/cooperative-category.dto';

/** Codes are compared and stored in upper case, without surrounding spaces. */
const normalizeCode = (code: string): string => code.trim().toUpperCase();

/**
 * Licensee categories (licenciador) belong to one account: every operation is scoped to the
 * caller (see account-scope). A repeated code in the account is a 409 (P2002, global filter).
 */
@Injectable()
export class CooperativeCategoryService {
  constructor(private readonly repository: CooperativeCategoryRepository) {}

  create(dto: CreateCooperativeCategoryDto, caller: Caller, accountId?: string): Promise<CooperativeCategoryDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), {
      code: normalizeCode(dto.code),
      description: dto.description.trim(),
    });
  }

  findAll(caller: Caller, accountId?: string): Promise<CooperativeCategoryDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CooperativeCategoryDto> {
    const category = await this.repository.findOne(id, accountFilter(caller));
    if (!category) throw new NotFoundException(`Cooperative category ${id} not found`);
    return category;
  }

  async update(id: string, dto: UpdateCooperativeCategoryDto, caller: Caller): Promise<CooperativeCategoryDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, {
      ...(dto.code !== undefined && { code: normalizeCode(dto.code) }),
      ...(dto.description !== undefined && { description: dto.description.trim() }),
    });
  }

  async remove(id: string, caller: Caller): Promise<CooperativeCategoryDto> {
    await this.findOne(id, caller);
    try {
      return await this.repository.remove(id);
    } catch (error) {
      // P2003 here means "still in use" (an assigned licence seat points at it): 409 RECORD_IN_USE.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new BusinessException(
          BusinessErrorCode.RECORD_IN_USE,
          'No se puede borrar la categoría: la usan lugares asignados del licenciador',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }
}
