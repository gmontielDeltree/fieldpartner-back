import { IsDateString, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { LicenceStatus } from '@prisma/client';

/** Stored statuses the backoffice may set. EXPIRED is computed from `endDate`, never written. */
export const WRITABLE_LICENCE_STATUSES = [LicenceStatus.ACTIVE, LicenceStatus.SUSPENDED, LicenceStatus.INACTIVE] as const;

/**
 * PATCH /accounts/:id/licence (GENERAL_ADMIN, backoffice): renew/extend, seats (users and
 * licenciador) and suspend/reactivate. A CANCELLED account is a 409.
 * Without `licenceId` it acts on the account's ACTIVE licence (else its most recent one).
 */
export class UpdateLicenceDto {
  @IsOptional()
  @IsString()
  licenceId?: string;

  /** `YYYY-MM-DD` (or ISO); after today and not before the start date. */
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  activeUsersAllowed?: number;

  /** Licenciador seats of a Cat B/C licence (1..N); never below an assigned seat. */
  @IsOptional()
  @IsInt()
  @Min(0)
  amountLicencesAllowed?: number;

  @IsOptional()
  @IsIn(WRITABLE_LICENCE_STATUSES)
  status?: (typeof WRITABLE_LICENCE_STATUSES)[number];
}
