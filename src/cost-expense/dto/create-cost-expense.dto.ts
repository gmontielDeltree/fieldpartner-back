import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN), never the body. */
export class CreateCostExpenseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  costCode: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  costCenter: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;
}
