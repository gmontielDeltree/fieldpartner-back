import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CooperativeCategoryService } from './cooperative-category.service';
import { CreateCooperativeCategoryDto } from './dto/create-cooperative-category.dto';
import { UpdateCooperativeCategoryDto } from './dto/update-cooperative-category.dto';

// Per-account data (licenciador): RolesGuard resolves req.caller; the service scopes every query
// to it, like src/zone/.
@Controller('cooperative-categories')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class CooperativeCategoryController {
  constructor(private readonly service: CooperativeCategoryService) {}

  @Post()
  create(
    @Body() dto: CreateCooperativeCategoryDto,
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
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCooperativeCategoryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
