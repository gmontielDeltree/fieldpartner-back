import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const CODE_PATTERN = /^[A-Z0-9]{1,6}$/;
const CODE_MESSAGE = 'El código es alfanumérico, de hasta 6 caracteres';

/** POST /cooperative-zones and /cooperative-categories. The account comes from the caller. */
export class CreateCooperativeCatalogDto {
  @Transform(upperTrim)
  @IsString()
  @Matches(CODE_PATTERN, { message: CODE_MESSAGE })
  code: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  description: string;
}

/**
 * PATCH: both fields optional. The code stays editable: assignments reference the row by id.
 * Written by hand instead of `PartialType` (`@nestjs/mapped-types` is ESM-only and Jest cannot load it).
 */
export class UpdateCooperativeCatalogDto {
  @IsOptional()
  @Transform(upperTrim)
  @IsString()
  @Matches(CODE_PATTERN, { message: CODE_MESSAGE })
  code?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  description?: string;
}
