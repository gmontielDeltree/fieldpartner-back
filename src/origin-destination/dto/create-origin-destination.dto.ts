import { IsBoolean, IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body. */
export class CreateOriginDestinationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;

  @IsOptional()
  @IsBoolean()
  isOrigin?: boolean;

  @IsOptional()
  @IsBoolean()
  isDestination?: boolean;
}
