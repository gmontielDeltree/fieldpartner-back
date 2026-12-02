import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/** Optional free text (references to activities, names…), empty → null. */
const OptText = (max = 200) => applyDecorators(IsOptional(), IsString(), MaxLength(max));
/** Optional non-negative amount or quantity. */
const OptNumber = () => applyDecorators(IsOptional(), IsNumber(NUMBER), Min(0));
/** Optional `YYYY-MM-DD`. */
const OptDate = () => applyDecorators(IsOptional(), IsDateString({ strict: true }));
const Lines = (max = 500) => applyDecorators(IsOptional(), IsArray(), ArrayMaxSize(max), ValidateNested({ each: true }));

/** Company and corporate contract of a line (text: the screen keeps id and name). */
class PartyRefs {
  @OptText() companyRef?: string | null;
  @OptText(300) companyName?: string | null;
  @OptText() contractRef?: string | null;
  @OptText(300) contractName?: string | null;
}

/** Section B: input of an executed labor. Total = quantity per ha × hectares × unit value. */
export class CampaignExpenseInputDto extends PartyRefs {
  @OptText() activityRef?: string | null;
  @OptText() sourceLineRef?: string | null;
  @OptText() laborRef?: string | null;
  @OptText(300) laborName?: string | null;
  @OptText() inputRef?: string | null;
  @OptText(300) inputName?: string | null;
  @OptNumber() quantityPerHa?: number | null;
  @OptNumber() hectares?: number | null;
  @OptText(50) unit?: string | null;
  /** Without it the line keeps `totalValue` as it comes (a total typed by hand). */
  @OptNumber() unitValue?: number | null;
  @OptNumber() totalValue?: number | null;
}

/** The harvest row. Total = yield × unit value. */
export class CampaignExpenseHarvestDto extends PartyRefs {
  @OptText() activityRef?: string | null;
  @OptText() laborRef?: string | null;
  @OptText() cropRef?: string | null;
  @OptText(300) cropName?: string | null;
  @OptText(50) yieldUnit?: string | null;
  @OptNumber() yieldQuantity?: number | null;
  @OptNumber() unitValue?: number | null;
  @OptNumber() totalValue?: number | null;
}

/** Section D: service of an executed labor. Total = units (the service's total) × unit value. */
export class CampaignExpenseServiceDto {
  @OptText() activityRef?: string | null;
  @OptText() sourceLineRef?: string | null;
  @OptDate() date?: string | null;
  @OptText() laborRef?: string | null;
  @OptText(300) laborName?: string | null;
  @OptText(300) service?: string | null;
  @OptText(300) contractor?: string | null;
  @OptNumber() units?: number | null;
  @OptText(50) unit?: string | null;
  @OptNumber() hectares?: number | null;
  @OptNumber() unitValue?: number | null;
  @OptNumber() totalValue?: number | null;
}

/** A cost concept of a machinery. Total = quantity × unit value. */
export class CampaignExpenseConceptDto {
  @OptText() conceptRef?: string | null;
  @OptText(50) conceptCode?: string | null;
  @OptText(300) conceptName?: string | null;
  @OptText() costCenter?: string | null;
  @OptNumber() quantity?: number | null;
  @OptText(50) unit?: string | null;
  @OptNumber() unitValue?: number | null;
}

/** Section C: machinery of an executed labor. Total = sum of its concepts. */
export class CampaignExpenseMachineryDto {
  @OptText() activityRef?: string | null;
  @OptText() sourceLineRef?: string | null;
  @OptDate() date?: string | null;
  @OptText() laborRef?: string | null;
  @OptText(300) laborName?: string | null;
  @OptText() vehicleRef?: string | null;
  @OptText(300) vehicleName?: string | null;
  @OptNumber() hours?: number | null;

  @Lines(100)
  @Type(() => CampaignExpenseConceptDto)
  concepts?: CampaignExpenseConceptDto[];
}

/** Section E: an additional expense typed by hand. */
export class CampaignExpenseAdditionalDto extends PartyRefs {
  /** `YYYY-MM-DD`. */
  @IsDateString({ strict: true })
  date: string;

  @OptText() laborRef?: string | null;
  @OptText(300) laborName?: string | null;
  @OptText() expenseTypeRef?: string | null;
  @OptText(300) expenseTypeName?: string | null;
  @OptText(500) description?: string | null;

  @IsNumber(NUMBER)
  @Min(0)
  amount: number;

  @OptText(300) reference?: string | null;
}

/**
 * The valuation of a lot in a campaign + zafra. The account comes from the caller (or
 * `?accountId=` for a GENERAL_ADMIN); campaign, field, lot and crop are of the account. Line
 * totals are the back's. The line arrays that come replace the stored ones whole.
 */
export class CreateCampaignExpenseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  campaignId: string;

  /** Optional; when it comes, one of the campaign's zafras. */
  @OptText(50) zafra?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fieldId: string;

  /** A lot of the field. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lotId: string;

  @OptText(100) cropId?: string | null;
  @OptText(300) cropName?: string | null;
  @OptNumber() hectares?: number | null;
  @OptText(20) alternativeCurrency?: string | null;
  @OptNumber() alternativeCurrencyRate?: number | null;

  @Lines()
  @Type(() => CampaignExpenseInputDto)
  inputs?: CampaignExpenseInputDto[];

  /** `null` removes the harvest row. */
  @IsOptional()
  @ValidateNested()
  @Type(() => CampaignExpenseHarvestDto)
  harvest?: CampaignExpenseHarvestDto | null;

  @Lines()
  @Type(() => CampaignExpenseServiceDto)
  services?: CampaignExpenseServiceDto[];

  @Lines()
  @Type(() => CampaignExpenseMachineryDto)
  machineries?: CampaignExpenseMachineryDto[];

  @Lines()
  @Type(() => CampaignExpenseAdditionalDto)
  additionals?: CampaignExpenseAdditionalDto[];
}
