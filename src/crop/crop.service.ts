import { Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode } from '../common/exceptions/business.exception';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { writeUnlessDuplicate } from '../common/exceptions/duplicate';
import { CropType } from '@prisma/client';
import { CropRepository } from './crop.repository';
import { CreateCropDto } from './dto/create-crop.dto';
import { UpdateCropDto } from './dto/update-crop.dto';

@Injectable()
export class CropService {
  constructor(private readonly cropRepository: CropRepository) {}

  create(dto: CreateCropDto) {
    return writeUnlessDuplicate(() => this.cropRepository.create(dto), 'Ya existe un cultivo con ese nombre');
  }

  findAll(cropType?: CropType) {
    return this.cropRepository.findAll(cropType);
  }

  async findOne(id: string) {
    const crop = await this.cropRepository.findOne(id);
    if (!crop) throw new NotFoundException(`Crop ${id} not found`);
    return crop;
  }

  async update(id: string, dto: UpdateCropDto) {
    await this.findOne(id);
    return writeUnlessDuplicate(() => this.cropRepository.update(id, dto), 'Ya existe un cultivo con ese nombre');
  }

  async remove(id: string) {
    await this.findOne(id);
    return deleteUnlessInUse(
      () => this.cropRepository.remove(id),
      'No se puede borrar el cultivo: lo usan insumos, stock, contratos, ciclos u otros registros',
      BusinessErrorCode.CATALOG_IN_USE,
    );
  }
}
