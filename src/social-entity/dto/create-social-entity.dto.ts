import { EntityType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** A file already uploaded to storage (the same shape the front uses everywhere). */
export class SocialEntityFileDto {
  @IsString()
  @MaxLength(300)
  originalName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  uniqueName: string;
}

/**
 * The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body.
 * At least one of `fullName` / `businessName` is required (checked in the business logic,
 * because either may be the name depending on `entityType`). `null` clears a field on update.
 */
export class CreateSocialEntityDto {
  @IsOptional()
  @IsEnum(EntityType)
  entityType?: EntityType | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fullName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  document?: string | null;

  /** CUIT/RUC/CNPJ. */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  taxCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  taxSituation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  mainContact?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameMainContact?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  secondaryContact?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  secondaryContactName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string | null;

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
  @MaxLength(20)
  zipCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  province?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  countryCode?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isEmployee?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  fileNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  licenseNumber?: string | null;

  /** EntityCategory codes; unknown codes are rejected. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  categories?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SocialEntityFileDto)
  logoFile?: SocialEntityFileDto | null;
}
