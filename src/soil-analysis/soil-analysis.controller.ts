import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { SoilAnalysisService } from './soil-analysis.service';
import { CreateSoilAnalysisDto, SoilAnalysisQueryDto, UpdateSoilAnalysisDto } from './dto/soil-analysis-input.dto';

type CallerRequest = Request & { caller: Caller };

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('soil-analyses')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class SoilAnalysisController {
  constructor(private readonly service: SoilAnalysisService) {}

  /** Analysis + its values and files in one write; closed campaign 409. */
  @Post()
  create(@Body() dto: CreateSoilAnalysisDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: SoilAnalysisQueryDto, @Req() req: CallerRequest) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.findOne(id, req.caller);
  }

  /** `values` and `files` replace the stored ones whole. */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSoilAnalysisDto, @Req() req: CallerRequest) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.remove(id, req.caller);
  }
}
