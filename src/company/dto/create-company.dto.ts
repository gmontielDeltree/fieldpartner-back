import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * A company ("sociedad") of the account. The account comes from the caller (or `?accountId=` for
 * a GENERAL_ADMIN), never the body. `null` clears an optional field on update.
 */
export class CreateCompanyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fantasyName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  socialReason: string;

  /** CUIT/RUC/CNPJ: unique per account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  tributaryCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  fiscalSituation?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  locality?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  province?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  zipCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  countryCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  secondaryContact?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observation?: string | null;

  /** The stored file name (uniqueName from the images API). */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  companyLogo?: string | null;
}
