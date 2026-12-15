import { Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode } from '../common/exceptions/business.exception';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { writeUnlessDuplicate } from '../common/exceptions/duplicate';
import { MovementTypeRepository } from './movement-type.repository';
import { CreateMovementTypeDto } from './dto/create-movement-type.dto';
import { UpdateMovementTypeDto } from './dto/update-movement-type.dto';

@Injectable()
export class MovementTypeService {
  constructor(private readonly movementTypeRepository: MovementTypeRepository) {}

  create(dto: CreateMovementTypeDto) {
    return writeUnlessDuplicate(() => this.movementTypeRepository.create(dto), 'Ya existe un tipo de movimiento con ese nombre');
  }

  findAll() {
    return this.movementTypeRepository.findAll();
  }

  async findOne(id: string) {
    const movementType = await this.movementTypeRepository.findOne(id);
    if (!movementType) throw new NotFoundException(`MovementType ${id} not found`);
    return movementType;
  }

  async update(id: string, dto: UpdateMovementTypeDto) {
    await this.findOne(id);
    return writeUnlessDuplicate(() => this.movementTypeRepository.update(id, dto), 'Ya existe un tipo de movimiento con ese nombre');
  }

  async remove(id: string) {
    await this.findOne(id);
    return deleteUnlessInUse(
      () => this.movementTypeRepository.remove(id),
      'No se puede borrar el tipo de movimiento: lo usan movimientos de stock',
      BusinessErrorCode.CATALOG_IN_USE,
    );
  }
}
