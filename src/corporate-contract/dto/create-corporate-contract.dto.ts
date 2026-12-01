import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** A company taking part in the contract, with its percentage. */
export class CorporateContractCompanyInputDto {
  @IsString()
  @IsNotEmpty()
  companyId: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Max(100)
  participationPercentage: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  activity?: string | null;
}

/**
 * A corporate contract. The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN).
 * `companies` (child rows) replace the whole list when sent on update; the percentages add up to
 * 100 at most and each one is above 0 (checked in the business rules).
 */
export class CreateCorporateContractDto {
  /** The contract id the user types: unique per account and immutable. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  campaignId?: string | null;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CorporateContractCompanyInputDto)
  companies: CorporateContractCompanyInputDto[];
}
