import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Channels } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CooperativeCatalogService } from './cooperative-catalog.service';
import { CooperativeCatalogKind } from './dto/cooperative-catalog.dto';
import {
  CreateCooperativeCatalogDto,
  UpdateCooperativeCatalogDto,
} from './dto/create-cooperative-catalog.dto';

type CallerRequest = Request & { caller: Caller };

/** Writes: the cooperative's ADMIN (or a GENERAL_ADMIN); every role of the account reads. */
const WRITE_ROLES = [UserRole.GENERAL_ADMIN, UserRole.ADMIN];

/**
 * Routes shared by `/cooperative-zones` and `/cooperative-categories` (KAN-74). Every user of a
 * cooperative (Cat B/C) uses the licensor app; the BO reaches them as GENERAL_ADMIN with
 * `?accountId=`.
 */
abstract class CooperativeCatalogController {
  protected abstract readonly kind: CooperativeCatalogKind;

  constructor(private readonly service: CooperativeCatalogService) {}

  @Get()
  findAll(@Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.findAll(this.kind, req.caller, query.accountId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.findOne(this.kind, id, req.caller);
  }

  @Post()
  @Roles(...WRITE_ROLES)
  create(
    @Body() dto: CreateCooperativeCatalogDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: CallerRequest,
  ) {
    return this.service.create(this.kind, dto, req.caller, query.accountId);
  }

  @Patch(':id')
  @Roles(...WRITE_ROLES)
  update(@Param('id') id: string, @Body() dto: UpdateCooperativeCatalogDto, @Req() req: CallerRequest) {
    return this.service.update(this.kind, id, dto, req.caller);
  }

  @Delete(':id')
  @Roles(...WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.remove(this.kind, id, req.caller);
  }
}

@Controller('cooperative-zones')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
@Channels(Channel.LicenceFront, Channel.Backoffice)
export class CooperativeZoneController extends CooperativeCatalogController {
  protected readonly kind = 'zones' as const;

  constructor(service: CooperativeCatalogService) {
    super(service);
  }
}

@Controller('cooperative-categories')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
@Channels(Channel.LicenceFront, Channel.Backoffice)
export class CooperativeCategoryController extends CooperativeCatalogController {
  protected readonly kind = 'categories' as const;

  constructor(service: CooperativeCatalogService) {
    super(service);
  }
}
