import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../common/exceptions/business.exception';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { CountryRepository } from './country.repository';
import { CreateCountryDto } from './dto/create-country.dto';
import { UpdateCountryDto } from './dto/update-country.dto';

@Injectable()
export class CountryService {
  constructor(private readonly countryRepository: CountryRepository) {}

  create(dto: CreateCountryDto) {
    return this.countryRepository.create(dto);
  }

  findAll() {
    return this.countryRepository.findAll();
  }

  async findOne(id: string) {
    const country = await this.countryRepository.findOne(id);
    if (!country) throw new NotFoundException(`Country ${id} not found`);
    return country;
  }

  findByCode(code: string) {
    return this.countryRepository.findByCode(code);
  }

  async update(id: string, dto: UpdateCountryDto) {
    await this.findOne(id);
    return this.countryRepository.update(id, dto);
  }

  /**
   * Fields, zones and inputs point at the country by id (FK RESTRICT → P2003); accounts, licences,
   * companies, deposits, third parties and purchase orders keep its code as text. Either way a
   * country in use is a 409 CATALOG_IN_USE, and nothing is left without its country.
   */
  async remove(id: string) {
    const { code } = await this.findOne(id);
    if (await this.countryRepository.isCodeInUse(code)) {
      throw new BusinessException(
        BusinessErrorCode.CATALOG_IN_USE,
        'No se puede borrar el país: lo usan cuentas, campos, zonas, insumos u otros registros',
        HttpStatus.CONFLICT,
      );
    }
    return deleteUnlessInUse(
      () => this.countryRepository.remove(id),
      'No se puede borrar el país: lo usan cuentas, campos, zonas, insumos u otros registros',
      BusinessErrorCode.CATALOG_IN_USE,
    );
  }
}
