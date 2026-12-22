import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateZipCodeDto } from './dto/create-zip-code.dto';
import { UpdateZipCodeDto } from './dto/update-zip-code.dto';
import { ZipCodeQueryDto } from './dto/zip-code-query.dto';
import { ZipCodeRepository } from './zip-code.repository';

@Injectable()
export class ZipCodeService {
  constructor(private readonly zipCodeRepository: ZipCodeRepository) {}

  create(dto: CreateZipCodeDto) {
    return this.zipCodeRepository.create(dto);
  }

  findAll(query: ZipCodeQueryDto) {
    return this.zipCodeRepository.search(query);
  }

  async findOne(id: number) {
    const zipCode = await this.zipCodeRepository.findOne(id);
    if (!zipCode) throw new NotFoundException(`ZipCode ${id} not found`);
    return zipCode;
  }

  async update(id: number, dto: UpdateZipCodeDto) {
    await this.findOne(id);
    return this.zipCodeRepository.update(id, dto);
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.zipCodeRepository.remove(id);
  }
}
