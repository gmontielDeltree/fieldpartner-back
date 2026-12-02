import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { ContractSaleCerealRepository } from './contract-sale-cereal.repository';
import { ContractSaleCerealBusiness } from './businessLogic/contract-sale-cereal.business';
import { CreateContractSaleCerealDto } from './dto/create-contract-sale-cereal.dto';
import { UpdateContractSaleCerealDto } from './dto/update-contract-sale-cereal.dto';
import { UpdateDeliveryDateDto } from './dto/update-delivery-date.dto';
import { ContractSaleCerealQueryDto } from './dto/contract-sale-cereal-query.dto';
import {
  ContractDeliveryDateDto,
  ContractSaleCerealDto,
  toContractDeliveryDateDto,
  toContractSaleCerealDto,
} from './dto/contract-sale-cereal.dto';

/**
 * Cereal sale contracts (KAN-73). Every operation is scoped to the caller (see account-scope);
 * the writes with committed kg live in ContractSaleCerealBusiness.
 */
@Injectable()
export class ContractSaleCerealService {
  constructor(
    private readonly repository: ContractSaleCerealRepository,
    private readonly business: ContractSaleCerealBusiness,
  ) {}

  async create(dto: CreateContractSaleCerealDto, caller: Caller, accountId?: string): Promise<ContractSaleCerealDto> {
    const target = resolveTargetAccount(caller, accountId);
    return toContractSaleCerealDto(await this.business.create(target, dto));
  }

  async findAll(caller: Caller, query: ContractSaleCerealQueryDto): Promise<ContractSaleCerealDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toContractSaleCerealDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<ContractSaleCerealDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Sale contract ${id} not found`);
    return toContractSaleCerealDto(found);
  }

  async update(id: string, dto: UpdateContractSaleCerealDto, caller: Caller): Promise<ContractSaleCerealDto> {
    return toContractSaleCerealDto(await this.business.update(id, accountFilter(caller), dto));
  }

  /** The delivery tracking screen: delivered kg and done flag of one date. Kg committed do not change. */
  async updateDeliveryDate(
    contractId: string,
    dateId: string,
    dto: UpdateDeliveryDateDto,
    caller: Caller,
  ): Promise<ContractDeliveryDateDto> {
    const found = await this.repository.findDeliveryDate(contractId, dateId, accountFilter(caller));
    if (!found) throw new NotFoundException(`Delivery date ${dateId} not found`);
    const row = await this.repository.updateDeliveryDate(dateId, {
      ...(dto.deliveredKg !== undefined && { deliveredKg: dto.deliveredKg }),
      ...(dto.isCompleted !== undefined && { isCompleted: dto.isCompleted }),
    });
    return toContractDeliveryDateDto(row);
  }
}
