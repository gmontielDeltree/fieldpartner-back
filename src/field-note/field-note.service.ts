import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { FieldNoteRepository } from './field-note.repository';
import { FieldNoteBusiness } from './businessLogic/field-note.business';
import { CreateFieldNoteDto, FieldNoteQueryDto, UpdateFieldNoteDto } from './dto/field-note-input.dto';
import { FieldNoteDto, FieldNoteRow, PointLocations, toFieldNoteDto } from './dto/field-note.dto';

const toDto = ([row, locations]: [FieldNoteRow, PointLocations]) => toFieldNoteDto(row, locations);

/** Field tours of the lots (KAN-76 phase 4), scoped to the caller; the writes live in FieldNoteBusiness. */
@Injectable()
export class FieldNoteService {
  constructor(
    private readonly repository: FieldNoteRepository,
    private readonly business: FieldNoteBusiness,
  ) {}

  async create(dto: CreateFieldNoteDto, caller: Caller, accountId?: string): Promise<FieldNoteDto> {
    return toDto(await this.business.create(resolveTargetAccount(caller, accountId), caller.id ?? null, dto));
  }

  async findAll(caller: Caller, query: FieldNoteQueryDto): Promise<FieldNoteDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    const locations = await this.repository.locationsOf(rows.flatMap((r) => r.points.map((p) => p.id)));
    return rows.map((r) => toFieldNoteDto(r, locations));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<FieldNoteDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Field note ${id} not found`);
    return toFieldNoteDto(found, await this.repository.locationsOf(found.points.map((p) => p.id)));
  }

  async update(id: string, dto: UpdateFieldNoteDto, caller: Caller): Promise<FieldNoteDto> {
    return toDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async remove(id: string, caller: Caller): Promise<void> {
    await this.business.remove(id, accountFilter(caller));
  }
}
