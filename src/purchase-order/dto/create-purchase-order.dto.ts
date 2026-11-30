import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseOrderItemInputDto {
  /** An input of the account or of the platform. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  inputId: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  supplyAmount: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  unitMeasurement?: string | null;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  unitPrice: number;
}

/**
 * The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body.
 * The number comes from the PURCHASE_ORDER numerator and the totals are computed by the back,
 * so neither is accepted here. The supplier fields are the snapshot printed on the order.
 */
export class CreatePurchaseOrderDto {
  /** A third party of the account. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  businessId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  businessName?: string | null;

  /** Stored file name of the supplier logo. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  businessLogo?: string | null;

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
  @MaxLength(3)
  countryCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  contact?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  commercialTerms?: string | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1000)
  taxPercentage?: number;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1000)
  otherPercentage?: number;

  @IsOptional()
  @IsBoolean()
  sent?: boolean;

  /** `YYYY-MM-DD`; today when omitted on create. */
  @IsOptional()
  @IsDateString({ strict: true })
  creationDate?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemInputDto)
  items: PurchaseOrderItemInputDto[];
}
