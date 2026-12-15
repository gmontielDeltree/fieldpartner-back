import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { SocialEntityRepository } from './social-entity.repository';
import { CreateSocialEntityDto } from './dto/create-social-entity.dto';
import { UpdateSocialEntityDto } from './dto/update-social-entity.dto';
import { SocialEntityDto } from './dto/social-entity.dto';
import { assertHasName } from './businessLogic/social-entity-data';

/**
 * Third parties of the account (KAN-72). Every operation is scoped to the caller (see
 * account-scope). CUIT and document are unique per account (P2002 → 409); deleting one that a
 * document still uses fails with 409.
 */
@Injectable()
export class SocialEntityService {
  constructor(private readonly repository: SocialEntityRepository) {}

  async create(dto: CreateSocialEntityDto, caller: Caller, accountId?: string): Promise<SocialEntityDto> {
    const target = resolveTargetAccount(caller, accountId);
    assertHasName(dto);
    await this.assertCategories(dto.categories);
    return this.repository.create(target, dto);
  }

  findAll(caller: Caller, accountId?: string, category?: string): Promise<SocialEntityDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId), category);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<SocialEntityDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Third party ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateSocialEntityDto, caller: Caller): Promise<SocialEntityDto> {
    const current = await this.findOne(id, caller);
    assertHasName({
      fullName: dto.fullName !== undefined ? dto.fullName : current.fullName,
      businessName: dto.businessName !== undefined ? dto.businessName : current.businessName,
    });
    await this.assertCategories(dto.categories);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<SocialEntityDto> {
    await this.findOne(id, caller);
    // Still referenced (FK RESTRICT): 409 RECORD_IN_USE instead of the filter's generic answer.
    return deleteUnlessInUse(
      () => this.repository.remove(id),
      'No se puede borrar el tercero: lo usan órdenes, contratos u otros registros de la cuenta',
    );
  }

  private async assertCategories(codes: string[] | undefined): Promise<void> {
    if (!codes?.length) return;
    const wanted = [...new Set(codes)];
    const found = new Set(await this.repository.existingCategoryCodes(wanted));
    const unknown = wanted.filter((code) => !found.has(code));
    if (unknown.length) throw new BadRequestException(`Unknown entity categories: ${unknown.join(', ')}`);
  }
}
