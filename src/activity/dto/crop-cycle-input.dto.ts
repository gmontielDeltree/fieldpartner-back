import { PartialType, PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrencyOperation } from '@prisma/client';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';
import { NUMBER, OptDate, OptId, OptNumber, OptText, ReqId } from './validators';

/**
 * A crop cycle: one crop of a lot in a campaign + zafra. The account comes from the caller (or
 * `?accountId=` for a GENERAL_ADMIN); the lot must be of the campaign's lot layout.
 */
export class CreateCropCycleDto {
  @ReqId() campaignId: string;
  /** Optional; when it comes, one of the campaign's zafras. */
  @OptText(50) zafra?: string | null;
  @ReqId() lotId: string;
  /** Optional: a preparation can come before choosing the crop. */
  @OptId() cropId?: string | null;
  /** `YYYY-MM-DD`; with both dates the cycles of the lot in the campaign cannot overlap. */
  @OptDate() startDate?: string | null;
  @OptDate() endDate?: string | null;
}

/** Crop, zafra and dates; campaign and lot are fixed. */
export class UpdateCropCycleDto extends PartialType(PickType(CreateCropCycleDto, ['zafra', 'cropId', 'startDate', 'endDate'] as const)) {}

export class CropCyclePriceDto {
  @ReqId() itemId: string;

  @IsNumber(NUMBER)
  @Min(0)
  unitPrice: number;
}

/** The annual plan valuation of a cycle: replaces the stored one whole. */
export class CropCycleValuationDto {
  @OptNumber() historicalYield?: number | null;
  @OptText(20) alternativeCurrency?: string | null;
  @OptNumber() alternativeRate?: number | null;

  @IsOptional()
  @IsEnum(CurrencyOperation)
  alternativeOperation?: CurrencyOperation | null;

  @OptNumber() futurePrice?: number | null;

  /** Unit price per supply (`itemId` = input id). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CropCyclePriceDto)
  supplyPrices?: CropCyclePriceDto[];

  /** Unit price per labor service (`itemId` = labor service id). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CropCyclePriceDto)
  servicePrices?: CropCyclePriceDto[];
}

/** Copies the plan of a campaign to another one without plan (same number of zafras). */
export class CopyCampaignPlanDto {
  @ReqId() fromCampaignId: string;
  @ReqId() toCampaignId: string;
}

/** Copies the cycles of a lot (and their labors) to other lots of the same campaign, scaled by hectares. */
export class ReplicateLotPlanDto {
  @ReqId() campaignId: string;
  @ReqId() sourceLotId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  targetLotIds: string[];
}

export class CropCycleQueryDto extends AccountScopeQueryDto {
  @OptId() campaignId?: string;
  @OptId() lotId?: string;
  @OptId() fieldId?: string;
}
