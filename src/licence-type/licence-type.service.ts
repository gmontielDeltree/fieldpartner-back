import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../common/exceptions/business.exception';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { LicenceTypeRepository } from './licence-type.repository';
import { CreateLicenceTypeDto } from './dto/create-licence-type.dto';
import { UpdateLicenceTypeDto } from './dto/update-licence-type.dto';

@Injectable()
export class LicenceTypeService {
  constructor(private readonly licenceTypeRepository: LicenceTypeRepository) {}

  async create(dto: CreateLicenceTypeDto) {
    await this.assertSystemExists(dto.systemId);
    return this.licenceTypeRepository.create(dto);
  }

  findAll() {
    return this.licenceTypeRepository.findAll();
  }

  async findOne(id: string) {
    const licenceType = await this.licenceTypeRepository.findOne(id);
    if (!licenceType) throw new NotFoundException(`LicenceType ${id} not found`);
    return licenceType;
  }

  async update(id: string, dto: UpdateLicenceTypeDto) {
    await this.findOne(id);
    await this.assertSystemExists(dto.systemId);
    return this.licenceTypeRepository.update(id, dto);
  }

  /** `systemId` is the id of a `/systems` row (not necessarily a UUID: the seed uses `sys-basic`…). */
  private async assertSystemExists(systemId: string | null | undefined): Promise<void> {
    if (!systemId || (await this.licenceTypeRepository.systemExists(systemId))) return;
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      'El sistema indicado no existe',
      HttpStatus.BAD_REQUEST,
      { systemId },
    );
  }

  // Si el tipo está referenciado por licencias vigentes, el delete cae por FK
  // (P2003) y el GlobalExceptionFilter lo traduce; no se borra en cascada.
  async remove(id: string) {
    await this.findOne(id);
    return deleteUnlessInUse(
      () => this.licenceTypeRepository.remove(id),
      'No se puede borrar el tipo de licencia: lo usan licencias',
      BusinessErrorCode.CATALOG_IN_USE,
    );
  }
}
