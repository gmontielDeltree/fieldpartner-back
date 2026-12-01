import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CorporateContractService } from './corporate-contract.service';
import { CreateCorporateContractDto } from './dto/create-corporate-contract.dto';
import { UpdateCorporateContractDto } from './dto/update-corporate-contract.dto';
import { CorporateContractQueryDto } from './dto/corporate-contract-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('corporate-contracts')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class CorporateContractController {
  constructor(private readonly service: CorporateContractService) {}

  @Post()
  create(
    @Body() dto: CreateCorporateContractDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: CorporateContractQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query.accountId, query.code);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCorporateContractDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
