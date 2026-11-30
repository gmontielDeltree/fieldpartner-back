import { CurrencyCode } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class WithdrawalLineDto {
  /** A line of the order. The same line twice adds up. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  itemId: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  amount: number;
}

/** A withdrawal against the order: each line at most what it still has pending. */
export class ConfirmWithdrawalDto {
  @IsDateString()
  withdrawalDate: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => WithdrawalLineDto)
  items: WithdrawalLineDto[];

  /**
   * The activity execution already took the stock out (its "Labores" outflow releases the
   * reservation too): only the order is updated, no movement.
   */
  @IsOptional()
  @IsBoolean()
  skipStock?: boolean;

  @IsOptional()
  @IsEnum(CurrencyCode)
  currency?: CurrencyCode;
}
