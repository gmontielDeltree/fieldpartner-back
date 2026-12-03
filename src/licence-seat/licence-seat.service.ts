import { Injectable } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { resolveTargetAccount } from '../auth/account-scope';
import { LicenceSeatBusiness } from './businessLogic/licence-seat.business';
import { AssignLicenceSeatDto } from './dto/assign-licence-seat.dto';
import { LicenceSeatDto, LicenceSeatSummaryDto } from './dto/licence-seat.dto';

/**
 * Facade of the licenciador's seats. The account is the caller's (an ADMIN); a GENERAL_ADMIN
 * names it with `?accountId=` (see account-scope). Rules in LicenceSeatBusiness.
 */
@Injectable()
export class LicenceSeatService {
  constructor(private readonly business: LicenceSeatBusiness) {}

  summary(caller: Caller, accountId?: string): Promise<LicenceSeatSummaryDto> {
    return this.business.summary(resolveTargetAccount(caller, accountId));
  }

  findOne(seatNumber: number, caller: Caller, accountId?: string): Promise<LicenceSeatDto> {
    return this.business.findOne(resolveTargetAccount(caller, accountId), seatNumber);
  }

  assign(
    seatNumber: number,
    dto: AssignLicenceSeatDto,
    caller: Caller,
    accountId?: string,
  ): Promise<LicenceSeatDto> {
    return this.business.assign(resolveTargetAccount(caller, accountId), seatNumber, dto);
  }

  release(seatNumber: number, caller: Caller, accountId?: string): Promise<LicenceSeatDto> {
    return this.business.release(resolveTargetAccount(caller, accountId), seatNumber);
  }
}
