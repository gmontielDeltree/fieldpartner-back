import { WithdrawalOrderType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class WithdrawalOrderItemInputDto {
  /** An input of the account or of the platform. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  inputId: string;

  /** A deposit of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  depositId: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  nroLot?: string | null;

  /** What the order asks for. */
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  originalAmount: number;

  /**
   * Already withdrawn when the order is created (the labor order printed from an activity is
   * born withdrawn: the activity execution moves the stock). Only what is pending is reserved.
   */
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  withdrawnAmount?: number;
}

/**
 * The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body.
 * The number, the state and the reservation are the back's.
 */
export class CreateWithdrawalOrderDto {
  @IsOptional()
  @IsEnum(WithdrawalOrderType)
  orderType?: WithdrawalOrderType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaignId?: string | null;

  /** Third party that takes the supplies out. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  withdrawId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractorId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fieldName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  unitMeasurement?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  zafra?: string | null;

  /** The activity's crop as the front keeps it (free JSON). */
  @IsOptional()
  @IsObject()
  cropData?: Record<string, unknown> | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  labor?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  laborNro?: string | null;

  /** `YYYY-MM-DD`; today when it does not come. */
  @IsOptional()
  @IsDateString({ strict: true })
  creationDate?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => WithdrawalOrderItemInputDto)
  items: WithdrawalOrderItemInputDto[];
}
