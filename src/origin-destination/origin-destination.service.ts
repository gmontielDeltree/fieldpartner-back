import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { OriginDestinationRepository } from './origin-destination.repository';
import { CreateOriginDestinationDto } from './dto/create-origin-destination.dto';
import { UpdateOriginDestinationDto } from './dto/update-origin-destination.dto';
import { OriginDestinationDto } from './dto/origin-destination.dto';

/** Places where grain comes from or goes to (KAN-72); `?q=` searches by name prefix. Every operation is scoped to the caller (see account-scope). */
@Injectable()
export class OriginDestinationService {
  constructor(private readonly repository: OriginDestinationRepository) {}

  create(dto: CreateOriginDestinationDto, caller: Caller, accountId?: string): Promise<OriginDestinationDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string, q?: string): Promise<OriginDestinationDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId), q);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<OriginDestinationDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Origin/destination ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateOriginDestinationDto, caller: Caller): Promise<OriginDestinationDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<OriginDestinationDto> {
    await this.findOne(id, caller);
    // Still referenced (FK RESTRICT): 409 RECORD_IN_USE instead of the filter's generic answer.
    return deleteUnlessInUse(
      () => this.repository.remove(id),
      'No se puede borrar el origen/destino: lo usan contratos u otros registros de la cuenta',
    );
  }
}
