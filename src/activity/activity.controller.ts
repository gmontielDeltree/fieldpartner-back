import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { IdempotencyKey } from '../common/idempotency/idempotency';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CropCycleService } from './crop-cycle.service';
import { ActivityService } from './activity.service';
import {
  CopyCampaignPlanDto,
  CreateCropCycleDto,
  CropCycleQueryDto,
  CropCycleValuationDto,
  ReplicateLotPlanDto,
  UpdateCropCycleDto,
} from './dto/crop-cycle-input.dto';
import { ActivityQueryDto, CreateActivityDto, UpdateActivityDto } from './dto/activity-input.dto';
import { ExecuteActivityDto } from './dto/execute-activity.dto';

type CallerRequest = Request & { caller: Caller };

// Per-account data: RolesGuard resolves req.caller; the services scope every query to it.
@Controller('crop-cycles')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class CropCycleController {
  constructor(private readonly service: CropCycleService) {}

  @Post()
  create(@Body() dto: CreateCropCycleDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  /** The plan of a campaign to another one without plan (zafras by position). */
  @Post('copy-campaign')
  copyCampaign(@Body() dto: CopyCampaignPlanDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.copyCampaign(dto, req.caller, query.accountId);
  }

  /** The cycles of a lot to other lots of the campaign, scaled by hectares. */
  @Post('replicate-lot')
  replicateLot(@Body() dto: ReplicateLotPlanDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.replicateLot(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: CropCycleQueryDto, @Req() req: CallerRequest) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCropCycleDto, @Req() req: CallerRequest) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.remove(id, req.caller);
  }

  /** Annual plan valuation: replaces the stored one. */
  @Put(':id/valuation')
  setValuation(@Param('id') id: string, @Body() dto: CropCycleValuationDto, @Req() req: CallerRequest) {
    return this.service.setValuation(id, dto, req.caller);
  }

  @Delete(':id/valuation')
  clearValuation(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.clearValuation(id, req.caller);
  }
}

@Controller('activities')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class ActivityController {
  constructor(private readonly service: ActivityService) {}

  @Post()
  create(@Body() dto: CreateActivityDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: ActivityQueryDto, @Req() req: CallerRequest) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.findOne(id, req.caller);
  }

  /** The lines that come replace the stored ones; an executed labor is 409. */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateActivityDto, @Req() req: CallerRequest) {
    return this.service.update(id, dto, req.caller);
  }

  /**
   * Executes a SCHEDULED labor in one transaction (execution + stock outflows + order completed +
   * harvest income + EXECUTED). Once per labor: an executed one is 409.
   */
  @Post(':id/execute')
  @HttpCode(HttpStatus.OK)
  execute(
    @Param('id') id: string,
    @Body() dto: ExecuteActivityDto,
    @Req() req: CallerRequest,
    @IdempotencyKey() key?: string,
  ) {
    return this.service.execute(id, dto, req.caller, key);
  }

  /** Numbers its printed work order once (reprints keep the number). */
  @Post(':id/work-order')
  @HttpCode(HttpStatus.OK)
  stampWorkOrder(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.stampWorkOrder(id, req.caller);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.remove(id, req.caller);
  }
}
