import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

/**
 * Licensee category of a Cat B/C account (licenciador). The account comes from the caller
 * (or `?accountId=` for a GENERAL_ADMIN), never the body. The code is stored in upper case.
 */
export class CreateCooperativeCategoryDto {
  @IsString()
  @Matches(/^\s*[A-Za-z0-9]{1,6}\s*$/, {
    message: 'El código debe ser alfanumérico, de hasta 6 caracteres',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  description: string;
}
