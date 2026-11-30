import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { LaborServiceRepository } from './labor-service.repository';
import { CreateLaborServiceDto } from './dto/create-labor-service.dto';
import { UpdateLaborServiceDto } from './dto/update-labor-service.dto';
import { LaborServiceDto } from './dto/labor-service.dto';

/** Labor and service concepts of an account (KAN-72). Every operation is scoped to the caller (see account-scope). */
@Injectable()
export class LaborServiceService {
  constructor(private readonly repository: LaborServiceRepository) {}

  create(dto: CreateLaborServiceDto, caller: Caller, accountId?: string): Promise<LaborServiceDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string): Promise<LaborServiceDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<LaborServiceDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Labor service ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateLaborServiceDto, caller: Caller): Promise<LaborServiceDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<LaborServiceDto> {
    await this.findOne(id, caller);
    return this.repository.remove(id);
  }
}
