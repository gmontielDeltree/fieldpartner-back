import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

/**
 * List filters. `orderNumber` finds the order with that number (the screens and the activities
 * link orders by it); field + campaign + contractor find the labor order of an activity.
 */
export class WithdrawalOrderQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderNumber?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaignId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fieldName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractorId?: string;
}
