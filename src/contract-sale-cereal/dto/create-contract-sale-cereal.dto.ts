import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrencyCode } from '@prisma/client';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/** A planned delivery: on the edit form, `id` keeps an existing date (and what it delivered). */
export class ContractDeliveryDateInputDto {
  /** An existing date of this contract. Without it, a new date. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  id?: string;

  /** `YYYY-MM-DD`. */
  @IsDateString({ strict: true })
  deliveryDate: string;

  @IsNumber(NUMBER)
  @Min(0.0001)
  kg: number;
}

/**
 * A cereal sale contract. The account comes from the caller (or `?accountId=` for a
 * GENERAL_ADMIN), the number from the numerator, and the amounts (`amountValue`,
 * `valueUsdQuote`) are the back's: the body brings kg and quotes.
 */
export class CreateContractSaleCerealDto {
  /** `YYYY-MM-DD`: date of the contract. */
  @IsDateString({ strict: true })
  contractDate: string;

  /** A campaign of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  campaignId: string;

  /** Optional; when it comes, one of the campaign's zafras. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  zafra?: string | null;

  /** A company of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  companyId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  cropId: string;

  /** Third parties of the account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  producerId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerId?: string | null;

  /** An origin-destination of the account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  destinationId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  delivererId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  brokerId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  commissionAgentId?: string | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  brokerPercentage?: number | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  brokerAmountValue?: number | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  commissionAgentPercentage?: number | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  commissionAgentAmountValue?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  condition?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  paymentMethod?: string | null;

  @IsOptional()
  @IsBoolean()
  isOpenContract?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  contractType?: string | null;

  /** Kg sold: what the contract commits. */
  @IsNumber(NUMBER)
  @Min(0.0001)
  kg: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  kms?: number | null;

  /** Price per quintal (100 kg): amountValue = kg / 100 × quintalQuote. */
  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  quintalQuote?: number | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  valueQuote?: number | null;

  /** USD per kg: valueUsdQuote = kg × usdQuote. */
  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  usdQuote?: number | null;

  /** Defaults to the account's currency. */
  @IsOptional()
  @IsEnum(CurrencyCode)
  currency?: CurrencyCode;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  valueCollected?: number | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** At most the contract's kg in total. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ContractDeliveryDateInputDto)
  deliveryDates?: ContractDeliveryDateInputDto[];
}
