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
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { FuelType } from '@prisma/client';

/** A file the front already uploaded through the images API. */
export class VehicleFileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  originalName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  uniqueName: string;
}

export class VehicleMaintenanceInputDto {
  @IsOptional()
  @IsDateString({ strict: true })
  date?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  km?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observation?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  nextMaintenanceDate?: string | null;

  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

export class VehicleSpecificationInputDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}

/**
 * The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body.
 * Dates are `YYYY-MM-DD`. `maintenances` and `specifications`, when sent, replace the lists.
 */
export class CreateVehicleDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vehicleType?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  make?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  modelYear?: string | null;

  /** Unique per account when present. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  patent?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  tara?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  net?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  gross?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  chassisNumber?: string | null;

  @IsOptional()
  @IsEnum(FuelType)
  fuelType?: FuelType | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fuelCapacity?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  connectivity?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  owner?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  lastMaintenance?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  insurer?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  coverageType?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  policyNumber?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  insuranceStartDate?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  insuranceDueDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => VehicleFileDto)
  insurancePolicyFile?: VehicleFileDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => VehicleFileDto)
  photoFile?: VehicleFileDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => VehicleFileDto)
  documentFile?: VehicleFileDto | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => VehicleMaintenanceInputDto)
  maintenances?: VehicleMaintenanceInputDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => VehicleSpecificationInputDto)
  specifications?: VehicleSpecificationInputDto[];
}
