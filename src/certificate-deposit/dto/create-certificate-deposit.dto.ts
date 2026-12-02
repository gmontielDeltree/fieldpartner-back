import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/** A row of the certificate: a transport document of the account, by its number. */
export class CertificateDepositRowDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  documentNumber: string;

  /** `YYYY-MM-DD`. */
  @IsOptional()
  @IsDateString({ strict: true })
  documentDate?: string | null;

  /** Kg the plant confirmed for the document: they go to the delivered grain. */
  @IsNumber(NUMBER)
  @Min(0)
  netKg: number;

  @IsOptional() @IsNumber(NUMBER) @Min(0) mermaScreeningKg?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) screeningRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) screeningAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingHumidity?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) mermaDryingKg?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingAmount?: number | null;
}

/**
 * A deposit certificate. The account comes from the caller (or `?accountId=` for a
 * GENERAL_ADMIN). Every row is a transport document of the account not certified yet: the back
 * marks them DELIVERED and adds the rows' kg to the delivered grain, in one transaction. Header
 * data is a copy of the certificate (text and amounts).
 */
export class CreateCertificateDepositDto {
  /** Number of the electronic certificate: unique per account (409 when repeated). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  coe: string;

  @IsOptional() @IsDateString({ strict: true }) issueDate?: string | null;
  @IsOptional() @IsString() @MaxLength(100) certificateType?: string | null;
  @IsOptional() @IsString() @MaxLength(200) grainAndType?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  campaignYear?: number | null;

  /** A campaign of the account (optional). */
  @IsOptional() @IsString() @MaxLength(100) campaignId?: string | null;

  /** Name of the uploaded file (the upload goes through the images API). */
  @IsOptional() @IsString() @MaxLength(300) certificateFile?: string | null;
  @IsOptional() @IsString() @MaxLength(50) plantNumber?: string | null;

  @IsOptional() @IsString() @MaxLength(300) depositaryBusinessName?: string | null;
  @IsOptional() @IsString() @MaxLength(300) depositaryAddress?: string | null;
  @IsOptional() @IsString() @MaxLength(200) depositaryLocality?: string | null;
  @IsOptional() @IsString() @MaxLength(200) depositaryProvince?: string | null;
  @IsOptional() @IsString() @MaxLength(20) depositaryTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(100) depositaryVatCondition?: string | null;
  @IsOptional() @IsString() @MaxLength(300) depositorBusinessName?: string | null;
  @IsOptional() @IsString() @MaxLength(300) depositorAddress?: string | null;
  @IsOptional() @IsString() @MaxLength(200) depositorLocality?: string | null;
  @IsOptional() @IsString() @MaxLength(200) depositorProvince?: string | null;
  @IsOptional() @IsString() @MaxLength(20) depositorTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(100) depositorVatCondition?: string | null;
  @IsOptional() @IsString() @MaxLength(50) depositorGrossIncomeNumber?: string | null;

  @IsOptional() @IsNumber(NUMBER) @Min(0) storageRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) haulageRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) generalExpensesRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) screeningRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingFromPercentage?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingToPercentage?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) excessRate?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) otherRate?: number | null;
  @IsOptional() @IsString() @MaxLength(2000) ratesObservations?: string | null;

  @IsOptional() @IsNumber(NUMBER) @Min(0) grossWeight?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) mermaVolatile?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) mermaDrying?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) mermaScreening?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) netWeight?: number | null;

  @IsOptional() @IsString() @MaxLength(100) paymentMethod?: string | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) generalExpensesAmount?: number | null;
  @IsOptional() @IsString() @MaxLength(50) vatRate?: string | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) vatAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) screeningAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) nonTaxedAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) dryingAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) vatPerceptions?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) otherAmount?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) otherPerceptions?: number | null;
  @IsOptional() @IsNumber(NUMBER) @Min(0) totalAmount?: number | null;

  @IsOptional() @IsString() @MaxLength(4000) additionalData?: string | null;
  @IsOptional() @IsString() @MaxLength(50) analysisNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) grade?: string | null;
  @IsOptional() @IsString() @MaxLength(50) proteinContent?: string | null;
  @IsOptional() @IsString() @MaxLength(50) factor?: string | null;

  /** The transport documents of the certificate (at least one). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CertificateDepositRowDto)
  transports: CertificateDepositRowDto[];
}
