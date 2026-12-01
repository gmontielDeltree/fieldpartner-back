import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * A productive unit: a named group of fields of the account. `fieldIds`, when sent on update,
 * replace the whole list. The account comes from the caller (or `?accountId=` for a GENERAL_ADMIN).
 */
export class CreateProductiveUnitDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  fieldIds: string[];
}
