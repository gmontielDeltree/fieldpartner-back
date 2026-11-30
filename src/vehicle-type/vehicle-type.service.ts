import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { VehicleTypeRepository } from './vehicle-type.repository';
import { CreateVehicleTypeDto } from './dto/create-vehicle-type.dto';
import { UpdateVehicleTypeDto } from './dto/update-vehicle-type.dto';
import { VehicleTypeDto } from './dto/vehicle-type.dto';

/** Vehicle type names of an account (KAN-72): suggestions for the vehicle form. Every operation is scoped to the caller (see account-scope). */
@Injectable()
export class VehicleTypeService {
  constructor(private readonly repository: VehicleTypeRepository) {}

  create(dto: CreateVehicleTypeDto, caller: Caller, accountId?: string): Promise<VehicleTypeDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string): Promise<VehicleTypeDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<VehicleTypeDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Vehicle type ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateVehicleTypeDto, caller: Caller): Promise<VehicleTypeDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<VehicleTypeDto> {
    await this.findOne(id, caller);
    return this.repository.remove(id);
  }
}
