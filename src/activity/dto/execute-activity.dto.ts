import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsISO8601, IsNumber, IsOptional, Min, ValidateNested } from 'class-validator';
import { NUMBER, OptId, OptNumber, OptSignedNumber, OptText, ReqId } from './validators';
import { ActivityServiceDto, ActivityVehicleDto } from './activity-input.dto';

const Lines = (type: () => new (...args: never[]) => unknown, max = 200) =>
  applyDecorators(IsOptional(), IsArray(), ArrayMaxSize(max), ValidateNested({ each: true }), Type(type));

/** A supply actually used: always out of a deposit of the account (its stock is taken out). */
export class ExecutionSupplyDto {
  /** An input of the account or of the platform. */
  @ReqId() inputId: string;

  @IsNumber(NUMBER)
  @Min(0)
  dosePerHa: number;

  /** Without it, dose × hectares of the execution. */
  @OptNumber() totalQuantity?: number | null;
  /** Real price; without it the line costs 0. */
  @OptNumber() unitPrice?: number | null;
  /** A deposit of the account. */
  @ReqId() depositId: string;
  @OptText(100) location?: string | null;
  @OptText(100) lotNumber?: string | null;
}

/**
 * The execution of a SCHEDULED labor (KAN-76 phase 3). Everything is optional except the date: what
 * does not come is taken from the labor as it was scheduled (header, supplies, services and vehicles),
 * which is the quick confirmation from the work order. A HARVEST needs `harvestYield` and
 * `harvestDepositId`.
 */
export class ExecuteActivityDto {
  /** `YYYY-MM-DD`: the day the labor was done. */
  @IsDateString({ strict: true })
  date: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  startTime?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  endTime?: string | null;

  @OptNumber() hectares?: number | null;
  /** Third parties of the account. */
  @OptId() contractorId?: string | null;
  @OptId() engineerId?: string | null;
  @OptText(2000) comment?: string | null;

  @OptSignedNumber() temperatureMin?: number | null;
  @OptSignedNumber() temperatureMax?: number | null;
  @OptNumber() humidityMin?: number | null;
  @OptNumber() humidityMax?: number | null;
  @OptNumber() windMin?: number | null;
  @OptNumber() windMax?: number | null;

  /** HARVEST: yield obtained in Tn/ha (the grain comes into stock as yield × ha × 1000 kg). */
  @OptNumber() harvestYield?: number | null;
  @OptNumber() harvestMoisture?: number | null;
  /** HARVEST: a deposit of the account. */
  @OptId() harvestDepositId?: string | null;

  /** Confirmed from the work order with what was scheduled. */
  @IsOptional()
  @IsBoolean()
  quick?: boolean;

  @Lines(() => ExecutionSupplyDto) supplies?: ExecutionSupplyDto[];
  @Lines(() => ActivityServiceDto) services?: ActivityServiceDto[];
  @Lines(() => ActivityVehicleDto, 50) vehicles?: ActivityVehicleDto[];
}
