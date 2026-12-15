import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** The licensee (the cooperative/company that receives the seat), as the licenciador loads it. */
export const LICENSEE_FIELDS = [
  'fantasyName',
  'socialReason',
  'tributaryCode',
  'phone',
  'address',
  'locality',
  'province',
  'zipCode',
  'secondaryContact',
  'website',
  'observation',
] as const;

export type LicenseeField = (typeof LICENSEE_FIELDS)[number];

/**
 * PUT /licence-seats/:seatNumber — assigns the seat or edits its assignment.
 * The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body.
 * The licensee block is sent whole: an empty or missing field clears it.
 */
export class AssignLicenceSeatDto {
  @IsString() @IsNotEmpty() @MaxLength(120)
  username: string;

  @IsEmail()
  email: string;

  /**
   * Temporary password of the licensee's administrator (Cognito asks for a new one on the first
   * login). Required only when the administrator is new or its email changes (checked by
   * LicenceSeatBusiness); otherwise ignored. Same policy as the user pool.
   */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @Matches(/[a-z]/, { message: 'La contraseña debe incluir una minúscula' })
  @Matches(/[A-Z]/, { message: 'La contraseña debe incluir una mayúscula' })
  @Matches(/[0-9]/, { message: 'La contraseña debe incluir un número' })
  @Matches(/[\W_]/, { message: 'La contraseña debe incluir un carácter especial' })
  password?: string;

  /** A zone of the account (`/zones`). */
  @IsString() @IsNotEmpty()
  zoneId: string;

  /** A licensee category of the account (`/cooperative-categories`). */
  @IsString() @IsNotEmpty()
  cooperativeCategoryId: string;

  @IsString() @IsNotEmpty() @MaxLength(120)
  fantasyName: string;

  @IsOptional() @IsString() @MaxLength(120)
  socialReason?: string;

  @IsOptional() @IsString() @MaxLength(40)
  tributaryCode?: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(200)
  address?: string;

  @IsOptional() @IsString() @MaxLength(120)
  locality?: string;

  @IsOptional() @IsString() @MaxLength(120)
  province?: string;

  @IsOptional() @IsString() @MaxLength(20)
  zipCode?: string;

  @IsOptional() @IsString() @MaxLength(120)
  secondaryContact?: string;

  @IsOptional() @IsString() @MaxLength(200)
  website?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  observation?: string;
}
