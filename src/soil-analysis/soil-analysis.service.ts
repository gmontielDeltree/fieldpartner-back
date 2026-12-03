import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { SoilAnalysisRepository } from './soil-analysis.repository';
import { SoilAnalysisBusiness } from './businessLogic/soil-analysis.business';
import { CreateSoilAnalysisDto, SoilAnalysisQueryDto, UpdateSoilAnalysisDto } from './dto/soil-analysis-input.dto';
import { SoilAnalysisDto, toSoilAnalysisDto } from './dto/soil-analysis.dto';

/** Soil analyses of the lots (KAN-76 phase 4), scoped to the caller; the writes live in SoilAnalysisBusiness. */
@Injectable()
export class SoilAnalysisService {
  constructor(
    private readonly repository: SoilAnalysisRepository,
    private readonly business: SoilAnalysisBusiness,
  ) {}

  async create(dto: CreateSoilAnalysisDto, caller: Caller, accountId?: string): Promise<SoilAnalysisDto> {
    return toSoilAnalysisDto(await this.business.create(resolveTargetAccount(caller, accountId), caller.id ?? null, dto));
  }

  async findAll(caller: Caller, query: SoilAnalysisQueryDto): Promise<SoilAnalysisDto[]> {
    const { accountId, ...filter } = query;
    return (await this.repository.findAll(resolveTargetAccount(caller, accountId), filter)).map(toSoilAnalysisDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<SoilAnalysisDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Soil analysis ${id} not found`);
    return toSoilAnalysisDto(found);
  }

  async update(id: string, dto: UpdateSoilAnalysisDto, caller: Caller): Promise<SoilAnalysisDto> {
    return toSoilAnalysisDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async remove(id: string, caller: Caller): Promise<void> {
    await this.business.remove(id, accountFilter(caller));
  }
}
