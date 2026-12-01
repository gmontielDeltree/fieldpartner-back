import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { ProductiveUnitRepository } from './productive-unit.repository';
import { ProductiveUnitBusiness } from './businessLogic/productive-unit.business';
import { CreateProductiveUnitDto } from './dto/create-productive-unit.dto';
import { UpdateProductiveUnitDto } from './dto/update-productive-unit.dto';
import { ProductiveUnitDto, toProductiveUnitDto } from './dto/productive-unit.dto';

/** Productive units (KAN-73). Every operation is scoped to the caller (see account-scope). */
@Injectable()
export class ProductiveUnitService {
  constructor(
    private readonly repository: ProductiveUnitRepository,
    private readonly business: ProductiveUnitBusiness,
  ) {}

  async create(dto: CreateProductiveUnitDto, caller: Caller, accountId?: string): Promise<ProductiveUnitDto> {
    const target = resolveTargetAccount(caller, accountId);
    await this.business.assertFields(target, dto.fieldIds);
    return toProductiveUnitDto(await this.repository.create(target, dto));
  }

  async findAll(caller: Caller, accountId?: string): Promise<ProductiveUnitDto[]> {
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId));
    return rows.map(toProductiveUnitDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<ProductiveUnitDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Productive unit ${id} not found`);
    return toProductiveUnitDto(found);
  }

  async update(id: string, dto: UpdateProductiveUnitDto, caller: Caller): Promise<ProductiveUnitDto> {
    const current = await this.findOne(id, caller);
    await this.business.assertFields(
      current.accountId,
      dto.fieldIds,
      current.fields.map((f) => f.fieldId),
    );
    return toProductiveUnitDto(await this.repository.update(id, dto));
  }

  async remove(id: string, caller: Caller): Promise<ProductiveUnitDto> {
    await this.findOne(id, caller);
    return toProductiveUnitDto(await this.repository.remove(id));
  }
}
