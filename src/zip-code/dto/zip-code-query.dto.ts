import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

const upperTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/**
 * Search by country + code. Both are required: the catalog has tens of thousands of rows
 * and there is no use for listing it whole.
 */
export class ZipCodeQueryDto {
  @Transform(upperTrim)
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be an ISO 3166-1 alpha-2 code (e.g. AR)' })
  countryCode: string;

  @Transform(upperTrim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;
}
