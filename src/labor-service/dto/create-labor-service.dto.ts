import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body. */
export class CreateLaborServiceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  service: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}
