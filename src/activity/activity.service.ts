import { Injectable, NotFoundException } from '@nestjs/common';
import { idempotencyOf } from '../common/idempotency/idempotency';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { ActivityRepository } from './activity.repository';
import { ActivityBusiness } from './businessLogic/activity.business';
import { ActivityQueryDto, CreateActivityDto, UpdateActivityDto } from './dto/activity-input.dto';
import { ActivityDto, toActivityDto } from './dto/activity.dto';
import { ExecuteActivityDto } from './dto/execute-activity.dto';

/** Labors of the crop cycles (KAN-76), scoped to the caller. */
@Injectable()
export class ActivityService {
  constructor(
    private readonly repository: ActivityRepository,
    private readonly business: ActivityBusiness,
  ) {}

  async create(dto: CreateActivityDto, caller: Caller, accountId?: string): Promise<ActivityDto> {
    return toActivityDto(await this.business.create(resolveTargetAccount(caller, accountId), dto));
  }

  async findAll(caller: Caller, query: ActivityQueryDto): Promise<ActivityDto[]> {
    const { accountId, ...filter } = query;
    return (await this.repository.findAll(resolveTargetAccount(caller, accountId), filter)).map(toActivityDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<ActivityDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Activity ${id} not found`);
    return toActivityDto(found);
  }

  async update(id: string, dto: UpdateActivityDto, caller: Caller): Promise<ActivityDto> {
    return toActivityDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async execute(id: string, dto: ExecuteActivityDto, caller: Caller, idempotencyKey?: string): Promise<ActivityDto> {
    const idem = idempotencyOf(idempotencyKey, `POST /activities/${id}/execute`, dto);
    return toActivityDto(await this.business.execute(id, accountFilter(caller), caller.id ?? null, dto, idem));
  }

  async stampWorkOrder(id: string, caller: Caller): Promise<ActivityDto> {
    return toActivityDto(await this.business.stampWorkOrder(id, accountFilter(caller)));
  }

  async remove(id: string, caller: Caller): Promise<void> {
    await this.business.remove(id, accountFilter(caller));
  }
}
