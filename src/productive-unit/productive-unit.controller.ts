import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { ProductiveUnitService } from './productive-unit.service';
import { CreateProductiveUnitDto } from './dto/create-productive-unit.dto';
import { UpdateProductiveUnitDto } from './dto/update-productive-unit.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('productive-units')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class ProductiveUnitController {
  constructor(private readonly service: ProductiveUnitService) {}

  @Post()
  create(
    @Body() dto: CreateProductiveUnitDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: AccountScopeQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query.accountId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProductiveUnitDto, @Req() req: Request & { caller: Caller }) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
