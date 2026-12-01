import { IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/**
 * A field exit. The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never
 * the body. Net weight, total shrink and kgNet are the back's: the body brings the scale weights
 * and the percentages.
 */
export class CreateExitFieldDto {
  /** `YYYY-MM-DD`: date of the exit and of its stock outflow. */
  @IsDateString({ strict: true })
  creationDate: string;

  /** A campaign of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  campaignId: string;

  /** Required when the campaign has zafras; one of them. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  zafra?: string | null;

  /** Field and lot the grain comes from (the lot inside the field). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  fieldId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lotId?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  cropId: string;

  /** A deposit of the account: the grain leaves its stock. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  depositId: string;

  /** Vehicles of the account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vehicleId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  truckTrailerId?: string | null;

  /** Third parties of the account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  transportId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  truckerId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  harvesterId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  destination?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  ticket?: string | null;

  /** Number of the transport document (carta de porte) as the user writes it. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  transportDocumentRef?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  additionalInformation?: string | null;

  /** Kg on the scale. */
  @IsNumber(NUMBER)
  @Min(0)
  grossWeight: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  tareWeight?: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  humidityPercentage?: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  mermaPercentage?: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  volatilePercentage?: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  @Max(100)
  otherPercentage?: number;
}
