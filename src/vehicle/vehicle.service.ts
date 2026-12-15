import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { VehicleRepository } from './vehicle.repository';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleDto } from './dto/vehicle.dto';

/**
 * Vehicles of an account (KAN-72). Every operation is scoped to the caller (see account-scope).
 * Deleting one that a field exit still uses fails with 409.
 */
@Injectable()
export class VehicleService {
  constructor(private readonly repository: VehicleRepository) {}

  create(dto: CreateVehicleDto, caller: Caller, accountId?: string): Promise<VehicleDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string): Promise<VehicleDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<VehicleDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Vehicle ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateVehicleDto, caller: Caller): Promise<VehicleDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<VehicleDto> {
    await this.findOne(id, caller);
    // Still referenced (FK RESTRICT): 409 RECORD_IN_USE instead of the filter's generic answer.
    return deleteUnlessInUse(
      () => this.repository.remove(id),
      'No se puede borrar el vehículo: lo usan salidas de campo, cartas de porte u otros registros',
    );
  }
}
