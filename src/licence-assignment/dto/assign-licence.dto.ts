import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Upper bound for a seat's hectares: far above any real farm, it only stops typos. */
export const MAX_SEAT_HECTARES = 10_000_000;

/**
 * Licensee data ("Parte A" of the spec) and its hectares, zone and category ("Parte B").
 * Optional texts: an empty string clears the value.
 */
export class LicenseeDataDto {
  /** Contact person (required, V4). */
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120)
  contact: string;

  /** Licensee email (required, V4). */
  @Transform(lowerTrim) @IsEmail() @MaxLength(200)
  email: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  fantasyName?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  socialReason?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  tributaryCode?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  address?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  locality?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  province?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20)
  zipCode?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  observation?: string;

  /** "Cant Hectáreas Permit." (MaxUnitVal): > 0 (V2). */
  @IsInt() @Min(1) @Max(MAX_SEAT_HECTARES)
  hectaresAllowed: number;

  /** Cooperative zone and category (KAN-74), of the same account. */
  @IsString() @IsNotEmpty()
  zoneId: string;

  @IsString() @IsNotEmpty()
  categoryId: string;
}

/** The producer's first administrator ("Parte C"). */
export class LicenseeAdminDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120)
  username: string;

  @Transform(lowerTrim) @IsEmail()
  email: string;

  /** Temporary: the admin picks its own on the first login (NEW_PASSWORD_REQUIRED). Cognito checks the policy. */
  @IsString() @IsNotEmpty()
  password: string;
}

/** POST /licence-assignments/:seatNumber */
export class AssignLicenceDto extends LicenseeDataDto {
  @ValidateNested() @Type(() => LicenseeAdminDto)
  admin: LicenseeAdminDto;
}

/**
 * PATCH /licence-assignments/:seatNumber — everything optional; the admin is not here (after the
 * assignment the producer manages its users from the front). Written by hand instead of
 * `PartialType` (`@nestjs/mapped-types` is ESM-only and Jest cannot load it).
 */
export class UpdateLicenceAssignmentDto {
  @IsOptional() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120)
  contact?: string;

  @IsOptional() @Transform(lowerTrim) @IsEmail() @MaxLength(200)
  email?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  fantasyName?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  socialReason?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  tributaryCode?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  address?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  locality?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  province?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20)
  zipCode?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  observation?: string;

  @IsOptional() @IsInt() @Min(1) @Max(MAX_SEAT_HECTARES)
  hectaresAllowed?: number;

  @IsOptional() @IsString() @IsNotEmpty()
  zoneId?: string;

  @IsOptional() @IsString() @IsNotEmpty()
  categoryId?: string;
}

/** Optional texts of the licensee: an empty string is stored as null. */
export const LICENSEE_OPTIONAL_FIELDS = [
  'fantasyName',
  'socialReason',
  'tributaryCode',
  'phone',
  'address',
  'locality',
  'province',
  'zipCode',
  'observation',
] as const;
