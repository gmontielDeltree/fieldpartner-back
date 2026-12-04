import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../common/exceptions/business.exception';
import { EntityCategoryRepository } from './entity-category.repository';
import { CreateEntityCategoryDto } from './dto/create-entity-category.dto';
import { UpdateEntityCategoryDto } from './dto/update-entity-category.dto';

@Injectable()
export class EntityCategoryService {
  constructor(private readonly entityCategoryRepository: EntityCategoryRepository) {}

  create(dto: CreateEntityCategoryDto) {
    return this.entityCategoryRepository.create(dto);
  }

  findAll() {
    return this.entityCategoryRepository.findAll();
  }

  async findOne(id: string) {
    const entityCategory = await this.entityCategoryRepository.findOne(id);
    if (!entityCategory) throw new NotFoundException(`Entity category ${id} not found`);
    return entityCategory;
  }

  async update(id: string, dto: UpdateEntityCategoryDto) {
    await this.findOne(id);
    return this.entityCategoryRepository.update(id, dto);
  }

  /**
   * Third parties and transport documents keep the category as its code (text, no FK): one that
   * is still used is a 409 CATALOG_IN_USE instead of leaving them with a code that no longer exists.
   */
  async remove(id: string) {
    const { code } = await this.findOne(id);
    if (await this.entityCategoryRepository.isCodeInUse(code)) {
      throw new BusinessException(
        BusinessErrorCode.CATALOG_IN_USE,
        'No se puede borrar la categoría de terceros: la usan terceros o cartas de porte',
        HttpStatus.CONFLICT,
      );
    }
    return this.entityCategoryRepository.remove(id);
  }
}
