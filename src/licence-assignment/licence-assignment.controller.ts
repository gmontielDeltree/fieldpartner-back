import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Channels } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { LicenceAssignmentService } from './licence-assignment.service';
import { AssignLicenceDto, UpdateLicenceAssignmentDto } from './dto/assign-licence.dto';

type CallerRequest = Request & { caller: Caller };

/**
 * The seats of a cooperative's licence and their producers (KAN-60, spec M103). Every user of
 * the cooperative reads (licensor app); only its ADMIN (or a GENERAL_ADMIN from the BO with
 * `?accountId=`) assigns, edits and releases (decision 2026-12-09).
 */
@Controller('licence-assignments')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
@Channels(Channel.LicenceFront, Channel.Backoffice)
export class LicenceAssignmentController {
  constructor(private readonly service: LicenceAssignmentService) {}

  /** Every seat (available or with its producer) and the hectare summary. */
  @Get()
  list(@Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.list(req.caller, query.accountId);
  }

  @Get(':seatNumber')
  findSeat(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Query() query: AccountScopeQueryDto,
    @Req() req: CallerRequest,
  ) {
    return this.service.findSeat(seatNumber, req.caller, query.accountId);
  }

  /** Creates the producer (account, licence, first ADMIN in Cognito): stricter throttle. */
  @Post(':seatNumber')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ADMIN)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  assign(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Body() dto: AssignLicenceDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: CallerRequest,
  ) {
    return this.service.assign(seatNumber, dto, req.caller, query.accountId);
  }

  @Patch(':seatNumber')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ADMIN)
  update(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Body() dto: UpdateLicenceAssignmentDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: CallerRequest,
  ) {
    return this.service.update(seatNumber, dto, req.caller, query.accountId);
  }

  @Post(':seatNumber/release')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ADMIN)
  release(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Query() query: AccountScopeQueryDto,
    @Req() req: CallerRequest,
  ) {
    return this.service.release(seatNumber, req.caller, query.accountId);
  }
}
