import { Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode } from '../common/exceptions/business.exception';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { CategoryRepository } from './category.repository';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoryService {
  constructor(private readonly categoryRepository: CategoryRepository) {}

  create(dto: CreateCategoryDto) {
    return this.categoryRepository.create(dto);
  }

  findAll() {
    return this.categoryRepository.findAll();
  }

  async findOne(id: string) {
    const category = await this.categoryRepository.findOne(id);
    if (!category) throw new NotFoundException(`Category ${id} not found`);
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto) {
    await this.findOne(id);
    return this.categoryRepository.update(id, dto);
  }

  async remove(id: string) {
    await this.findOne(id);
    return deleteUnlessInUse(
      () => this.categoryRepository.remove(id),
      'No se puede borrar la categoría de insumos: la usan insumos',
      BusinessErrorCode.CATALOG_IN_USE,
    );
  }
}
