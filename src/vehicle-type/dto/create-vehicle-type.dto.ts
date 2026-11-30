import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body. */
export class CreateVehicleTypeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;
}
