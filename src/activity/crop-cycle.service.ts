import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CropCycleRepository } from './crop-cycle.repository';
import { CropCycleBusiness } from './businessLogic/crop-cycle.business';
import {
  CopyCampaignPlanDto,
  CreateCropCycleDto,
  CropCycleQueryDto,
  CropCycleValuationDto,
  ReplicateLotPlanDto,
  UpdateCropCycleDto,
} from './dto/crop-cycle-input.dto';
import { CropCycleDto, toCropCycleDto } from './dto/crop-cycle.dto';

/** Crop cycles and their annual plan valuation (KAN-76), scoped to the caller. */
@Injectable()
export class CropCycleService {
  constructor(
    private readonly repository: CropCycleRepository,
    private readonly business: CropCycleBusiness,
  ) {}

  async create(dto: CreateCropCycleDto, caller: Caller, accountId?: string): Promise<CropCycleDto> {
    return toCropCycleDto(await this.business.create(resolveTargetAccount(caller, accountId), dto));
  }

  async findAll(caller: Caller, query: CropCycleQueryDto): Promise<CropCycleDto[]> {
    const { accountId, ...filter } = query;
    return (await this.repository.findAll(resolveTargetAccount(caller, accountId), filter)).map(toCropCycleDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CropCycleDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Crop cycle ${id} not found`);
    return toCropCycleDto(found);
  }

  async update(id: string, dto: UpdateCropCycleDto, caller: Caller): Promise<CropCycleDto> {
    return toCropCycleDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async remove(id: string, caller: Caller): Promise<void> {
    await this.business.remove(id, accountFilter(caller));
  }

  async setValuation(id: string, dto: CropCycleValuationDto, caller: Caller): Promise<CropCycleDto> {
    return toCropCycleDto(await this.business.setValuation(id, accountFilter(caller), dto));
  }

  async clearValuation(id: string, caller: Caller): Promise<CropCycleDto> {
    return toCropCycleDto(await this.business.clearValuation(id, accountFilter(caller)));
  }

  copyCampaign(dto: CopyCampaignPlanDto, caller: Caller, accountId?: string) {
    return this.business.copyCampaign(resolveTargetAccount(caller, accountId), dto);
  }

  replicateLot(dto: ReplicateLotPlanDto, caller: Caller, accountId?: string) {
    return this.business.replicateLot(resolveTargetAccount(caller, accountId), dto);
  }
}
