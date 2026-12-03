import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/** A measured variable: its code (`fosforo_bray`, `materia_organica`…) and value. */
export class SoilAnalysisValueDto {
  @IsString()
  @Matches(/^[a-z0-9_]{1,100}$/, { message: 'variable: código en minúsculas, números y _' })
  variable: string;

  @IsNumber(NUMBER)
  value: number;
}

/** A file already uploaded through the images API, by its file name. */
export class SoilAnalysisFileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  fileName: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  originalName?: string | null;
}

/** A soil analysis of a lot: the lab report, the characterization, the variables and the files. */
export class CreateSoilAnalysisDto {
  /** A lot of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lotId: string;

  /** A campaign of the account (open); optional. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaignId?: string | null;

  /** `YYYY-MM-DD`: sample date. */
  @IsDateString({ strict: true })
  date: string;

  /** The laboratory: a third party of the account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  laboratoryId?: string | null;

  @IsOptional() @IsString() @MaxLength(300) labReference?: string | null;
  @IsOptional() @IsString() @MaxLength(300) technicalManager?: string | null;
  @IsOptional() @IsString() @MaxLength(100) registrationNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(500) characterization1?: string | null;
  @IsOptional() @IsString() @MaxLength(500) characterization2?: string | null;

  /** Sampling depth (cm). */
  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  depth?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SoilAnalysisValueDto)
  values?: SoilAnalysisValueDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SoilAnalysisFileDto)
  files?: SoilAnalysisFileDto[];
}

/** Anything; `values` and `files` replace the stored ones whole. */
export class UpdateSoilAnalysisDto extends PartialType(CreateSoilAnalysisDto) {}

export class SoilAnalysisQueryDto extends AccountScopeQueryDto {
  @IsOptional() @IsString() @MaxLength(100) lotId?: string;
  @IsOptional() @IsString() @MaxLength(100) fieldId?: string;
  @IsOptional() @IsString() @MaxLength(100) campaignId?: string;
}
