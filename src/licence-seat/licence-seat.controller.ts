import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Channels } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { LicenceSeatService } from './licence-seat.service';
import { AssignLicenceSeatDto } from './dto/assign-licence-seat.dto';

/**
 * Seats of the account's licence (licenciador, legacy `/licence-usage`). Only the account's
 * ADMIN (its own account) or a GENERAL_ADMIN (`?accountId=`), from the licenciador or the
 * backoffice.
 */
@Controller('licence-seats')
@UseGuards(RolesGuard)
@Roles(UserRole.GENERAL_ADMIN, UserRole.ADMIN)
@Channels(Channel.LicenceFront, Channel.Backoffice)
export class LicenceSeatController {
  constructor(private readonly service: LicenceSeatService) {}

  @Get()
  summary(@Query() query: AccountScopeQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.summary(req.caller, query.accountId);
  }

  @Get(':seatNumber')
  findOne(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.findOne(seatNumber, req.caller, query.accountId);
  }

  // Creates a Cognito user: tighter rate limit, like the other user creations.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Put(':seatNumber')
  assign(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Body() dto: AssignLicenceSeatDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.assign(seatNumber, dto, req.caller, query.accountId);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':seatNumber/release')
  release(
    @Param('seatNumber', ParseIntPipe) seatNumber: number,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.release(seatNumber, req.caller, query.accountId);
  }
}
