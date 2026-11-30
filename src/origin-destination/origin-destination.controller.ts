import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { OriginDestinationQueryDto } from './dto/origin-destination-query.dto';
import { OriginDestinationService } from './origin-destination.service';
import { CreateOriginDestinationDto } from './dto/create-origin-destination.dto';
import { UpdateOriginDestinationDto } from './dto/update-origin-destination.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('origin-destinations')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class OriginDestinationController {
  constructor(private readonly service: OriginDestinationService) {}

  @Post()
  create(
    @Body() dto: CreateOriginDestinationDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: OriginDestinationQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query.accountId, query.q);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateOriginDestinationDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
