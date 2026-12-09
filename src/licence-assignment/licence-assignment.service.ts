import { Injectable } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { resolveTargetAccount } from '../auth/account-scope';
import { LicenceAssignmentBusiness } from './businessLogic/licence-assignment.business';
import { AssignLicenceDto, UpdateLicenceAssignmentDto } from './dto/assign-licence.dto';
import { LicenceAssignmentDto, LicenceSeatsDto } from './dto/licence-assignment.dto';

/**
 * The seats of the caller's cooperative (KAN-60). The account always comes from the caller; a
 * GENERAL_ADMIN names it with `?accountId=` (see account-scope).
 */
@Injectable()
export class LicenceAssignmentService {
  constructor(private readonly business: LicenceAssignmentBusiness) {}

  list(caller: Caller, accountId?: string): Promise<LicenceSeatsDto> {
    return this.business.listSeats(resolveTargetAccount(caller, accountId));
  }

  findSeat(seatNumber: number, caller: Caller, accountId?: string): Promise<LicenceAssignmentDto> {
    return this.business.findSeat(resolveTargetAccount(caller, accountId), seatNumber);
  }

  assign(
    seatNumber: number,
    dto: AssignLicenceDto,
    caller: Caller,
    accountId?: string,
  ): Promise<LicenceAssignmentDto> {
    return this.business.assign(resolveTargetAccount(caller, accountId), seatNumber, dto);
  }

  update(
    seatNumber: number,
    dto: UpdateLicenceAssignmentDto,
    caller: Caller,
    accountId?: string,
  ): Promise<LicenceAssignmentDto> {
    return this.business.update(resolveTargetAccount(caller, accountId), seatNumber, dto);
  }

  release(seatNumber: number, caller: Caller, accountId?: string): Promise<LicenceAssignmentDto> {
    return this.business.release(resolveTargetAccount(caller, accountId), seatNumber);
  }
}
