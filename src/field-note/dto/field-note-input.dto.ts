import { PartialType } from '@nestjs/mapped-types';
import { FieldNoteFileKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

const COORD = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 10 };

/** A detail of an inspection point (sample number, pest…) and its value. */
export class FieldNoteDetailDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  value?: string | null;
}

/** A photo or an audio already uploaded through the images API, by its file name. */
export class FieldNoteFileDto {
  @IsEnum(FieldNoteFileKind)
  kind: FieldNoteFileKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  fileName: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  originalName?: string | null;
}

/** An inspection point: where (WGS84 longitude / latitude) and what was seen. */
export class FieldNotePointDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string | null;

  @IsNumber(COORD)
  @Min(-180)
  @Max(180)
  longitude: number;

  @IsNumber(COORD)
  @Min(-90)
  @Max(90)
  latitude: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => FieldNoteDetailDto)
  details?: FieldNoteDetailDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => FieldNoteFileDto)
  files?: FieldNoteFileDto[];
}

/** A field tour of a lot with its inspection points. */
export class CreateFieldNoteDto {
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

  /** `YYYY-MM-DD`. */
  @IsDateString({ strict: true })
  date: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  name: string;

  /** `YYYY-MM-DD`; null clears it. */
  @IsOptional()
  @IsDateString({ strict: true })
  nextVisit?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => FieldNotePointDto)
  points?: FieldNotePointDto[];
}

/** Anything; `points` replaces the stored points whole. */
export class UpdateFieldNoteDto extends PartialType(CreateFieldNoteDto) {}

export class FieldNoteQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lotId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  fieldId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaignId?: string;

  /** `YYYY-MM-DD`, inclusive. */
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
