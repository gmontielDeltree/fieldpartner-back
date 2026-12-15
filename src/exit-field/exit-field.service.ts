import { Injectable, NotFoundException } from '@nestjs/common';
import { idempotencyOf } from '../common/idempotency/idempotency';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { ExitFieldRepository } from './exit-field.repository';
import { ExitFieldBusiness } from './businessLogic/exit-field.business';
import { CreateExitFieldDto } from './dto/create-exit-field.dto';
import { ExitFieldQueryDto } from './dto/exit-field-query.dto';
import { ExitFieldDto, toExitFieldDto } from './dto/exit-field.dto';

/**
 * Field exits (KAN-72). Every operation is scoped to the caller (see account-scope); the write
 * with stock lives in ExitFieldBusiness.
 */
@Injectable()
export class ExitFieldService {
  constructor(
    private readonly repository: ExitFieldRepository,
    private readonly business: ExitFieldBusiness,
  ) {}

  async create(dto: CreateExitFieldDto, caller: Caller, accountId?: string, idempotencyKey?: string): Promise<ExitFieldDto> {
    const target = resolveTargetAccount(caller, accountId);
    const idem = idempotencyOf(idempotencyKey, 'POST /exit-fields', dto);
    return toExitFieldDto(await this.business.create(target, caller.id ?? null, dto, idem));
  }

  async findAll(caller: Caller, query: ExitFieldQueryDto): Promise<ExitFieldDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toExitFieldDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<ExitFieldDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Field exit ${id} not found`);
    return toExitFieldDto(found);
  }
}
