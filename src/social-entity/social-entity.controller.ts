import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { SocialEntityQueryDto } from './dto/social-entity-query.dto';
import { SocialEntityService } from './social-entity.service';
import { CreateSocialEntityDto } from './dto/create-social-entity.dto';
import { UpdateSocialEntityDto } from './dto/update-social-entity.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('social-entities')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class SocialEntityController {
  constructor(private readonly service: SocialEntityService) {}

  @Post()
  create(
    @Body() dto: CreateSocialEntityDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: SocialEntityQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query.accountId, query.category);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSocialEntityDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.remove(id, req.caller);
  }
}
