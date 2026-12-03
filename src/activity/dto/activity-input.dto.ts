import { applyDecorators } from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsNumber, IsOptional, Min, ValidateNested } from 'class-validator';
import { ActivityStatus, ActivityType } from '@prisma/client';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';
import { NUMBER, OptId, OptNumber, OptSignedNumber, OptText, ReqId } from './validators';

const Lines = (type: () => new (...args: never[]) => unknown, max = 200) =>
  applyDecorators(IsOptional(), IsArray(), ArrayMaxSize(max), ValidateNested({ each: true }), Type(type));

/** Sowing data (SOWING labors). */
export class ActivitySowingDto {
  @OptNumber() seedWeight1000?: number | null;
  @OptNumber() targetDensity?: number | null;
  @OptNumber() totalSeeds?: number | null;
  @OptNumber() rowSpacing?: number | null;
  @OptText(100) sowingType?: string | null;
  @OptNumber() depth?: number | null;
  @OptText(200) inoculantBrand?: string | null;
  @OptText(200) inoculantFormulation?: string | null;
}

/** A supply: dose per ha and/or total (without total, dose × hectares). */
export class ActivitySupplyDto {
  /** An input of the account or of the platform. */
  @ReqId() inputId: string;

  @IsNumber(NUMBER)
  @Min(0)
  dosePerHa: number;

  @OptNumber() totalQuantity?: number | null;
  @OptNumber() hectares?: number | null;
  @OptNumber() unitPrice?: number | null;
  /** A deposit of the account. */
  @OptId() depositId?: string | null;
  @OptText(100) location?: string | null;
  @OptText(100) lotNumber?: string | null;
}

/** A service: units × unit price (the planning sends hectares × price per ha). */
export class ActivityServiceDto {
  /** A labor service of the account; without it, `description`. */
  @OptId() laborServiceId?: string | null;
  @OptText(300) description?: string | null;
  /** A third party of the account. */
  @OptId() contractorId?: string | null;

  @IsNumber(NUMBER)
  @Min(0)
  units: number;

  @IsNumber(NUMBER)
  @Min(0)
  unitPrice: number;

  @OptText(1000) comment?: string | null;
}

export class ActivityVehicleDto {
  /** A vehicle of the account. */
  @ReqId() vehicleId: string;
  @OptNumber() hours?: number | null;
}

/**
 * The cycle of a labor by its keys (the lot's agenda has no cycle at hand): the back takes the
 * cycle of the lot in the campaign with that zafra and crop, or creates it (without dates).
 */
export class ActivityCycleKeyDto {
  /** A campaign of the account (open). */
  @ReqId() campaignId: string;
  /** A lot of the campaign's lot layout. */
  @ReqId() lotId: string;
  /** One of the campaign's zafras; empty = none. */
  @OptText(50) zafra?: string | null;
  @OptId() cropId?: string | null;
}

/** States a body can ask for; EXECUTED comes only from the execution (phase 3). */
export const WRITABLE_STATUSES = [ActivityStatus.PLANNED, ActivityStatus.SCHEDULED] as const;

/**
 * A labor of a crop cycle: `cycleId` or `cycle` (its keys), exactly one. It is born PLANNED
 * (annual planning) or SCHEDULED (lot agenda: its supplies with a deposit are reserved with one
 * withdrawal order). The lines that come replace the stored ones whole; the totals are the back's.
 */
export class CreateActivityDto {
  /** A cycle of the account. */
  @OptId() cycleId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ActivityCycleKeyDto)
  cycle?: ActivityCycleKeyDto;

  @IsOptional()
  @IsIn(WRITABLE_STATUSES)
  status?: (typeof WRITABLE_STATUSES)[number];

  @IsEnum(ActivityType)
  type: ActivityType;

  /** `YYYY-MM-DD`: planned (tentative) date. */
  @IsDateString({ strict: true })
  date: string;

  @OptNumber() hectares?: number | null;
  /** Third parties of the account. */
  @OptId() contractorId?: string | null;
  @OptId() engineerId?: string | null;
  @OptText(2000) comment?: string | null;
  @OptNumber() estimatedYield?: number | null;
  @OptNumber() estimatedYieldTotal?: number | null;
  @OptNumber() estimatedHarvestPrice?: number | null;

  @IsOptional()
  @IsBoolean()
  fertilization?: boolean | null;

  @IsOptional()
  @IsBoolean()
  phytosanitary?: boolean | null;

  @OptSignedNumber() temperatureMin?: number | null;
  @OptSignedNumber() temperatureMax?: number | null;
  @OptNumber() humidityMin?: number | null;
  @OptNumber() humidityMax?: number | null;
  @OptNumber() windMin?: number | null;
  @OptNumber() windMax?: number | null;

  /** Only for SOWING; `null` removes it. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ActivitySowingDto)
  sowing?: ActivitySowingDto | null;

  @Lines(() => ActivitySupplyDto) supplies?: ActivitySupplyDto[];
  @Lines(() => ActivityServiceDto) services?: ActivityServiceDto[];
  @Lines(() => ActivityVehicleDto, 50) vehicles?: ActivityVehicleDto[];
}

/**
 * Anything; another cycle (`cycleId` or `cycle`) moves the labor. PLANNED ⇄ SCHEDULED reserves or
 * releases its supplies; an EXECUTED labor is read-only (409).
 */
export class UpdateActivityDto extends PartialType(CreateActivityDto) {}

export class ActivityQueryDto extends AccountScopeQueryDto {
  @OptId() cycleId?: string;
  @OptId() campaignId?: string;
  @OptId() lotId?: string;
  @OptId() fieldId?: string;

  @IsOptional()
  @IsEnum(ActivityStatus)
  status?: ActivityStatus;

  /** `true`: only the annual plan's labors; `false`: only those added in the lot agenda. */
  @IsOptional()
  @IsIn(['true', 'false'])
  inPlan?: 'true' | 'false';
}
