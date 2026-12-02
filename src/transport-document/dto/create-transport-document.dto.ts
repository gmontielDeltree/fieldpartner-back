import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/**
 * A transport document (carta de porte). The account comes from the caller (or `?accountId=`
 * for a GENERAL_ADMIN), the net kg is the back's (gross − tare) and the status is not in the
 * body: it is born GENERATED and only a deposit certificate makes it DELIVERED.
 * The CUITs of the AFIP form are free text; company, field exit, contract and vehicles are ids
 * of the account.
 */
export class CreateTransportDocumentDto {
  /** Number of the carta de porte: unique per account (409 when repeated). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  documentNumber: string;

  /** `YYYY-MM-DD`. */
  @IsDateString({ strict: true })
  issueDate: string;

  @IsOptional()
  @IsDateString({ strict: true })
  expirationDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  ctgNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  tariff?: string | null;

  /** A company of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  companyId: string;

  /** Code of `entity_categories`. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entityCategoryCode?: string | null;

  /** A field exit of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  exitFieldId: string;

  /** A sale contract of the account. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contractId: string;

  @IsOptional() @IsString() @MaxLength(20) generatorTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) generatorZipCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) exitFieldZipCode?: string | null;
  @IsOptional() @IsString() @MaxLength(50) onccaOperatorNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) onccaPlantNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(20) primarySenderTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) secondarySenderTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) secondarySender2TaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) matTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) primarySaleBrokerTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) secondarySaleBrokerTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) deliveryRepresentativeTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) receiverRepresentativeTaxCode?: string | null;

  @IsNumber(NUMBER)
  @Min(0)
  estimatedKg: number;

  @IsNumber(NUMBER)
  @Min(0)
  grossKg: number;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  tareKg?: number;

  @IsOptional() @IsString() @MaxLength(20) buyerTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) quotaAssignerTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(50) quotaNumber?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  quotaDate?: string | null;

  @IsOptional() @IsString() @MaxLength(20) recipientTaxCode?: string | null;

  @IsOptional()
  @IsBoolean()
  isField?: boolean;

  @IsOptional() @IsString() @MaxLength(200) recipientField?: string | null;
  @IsOptional() @IsString() @MaxLength(200) recipientLot?: string | null;
  @IsOptional() @IsString() @MaxLength(20) destinationTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(300) destinationAddress?: string | null;
  @IsOptional() @IsString() @MaxLength(200) destinationLocality?: string | null;
  @IsOptional() @IsString() @MaxLength(20) destinationZipCode?: string | null;
  @IsOptional() @IsString() @MaxLength(200) destinationProvince?: string | null;
  @IsOptional() @IsString() @MaxLength(20) transporterTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(300) transporterBusinessName?: string | null;
  @IsOptional() @IsString() @MaxLength(20) driverTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(300) driverBusinessName?: string | null;

  /** Vehicles of the account. */
  @IsOptional() @IsString() @MaxLength(100) vehicleChassisId?: string | null;
  @IsOptional() @IsString() @MaxLength(100) vehicleTrailer1Id?: string | null;
  @IsOptional() @IsString() @MaxLength(100) vehicleTrailer2Id?: string | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  kmToTravel?: number | null;

  @IsOptional() @IsString() @MaxLength(50) freightType?: string | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  referenceRate?: number | null;

  @IsOptional()
  @IsNumber(NUMBER)
  @Min(0)
  rateTT?: number | null;

  @IsOptional() @IsString() @MaxLength(50) packaging?: string | null;
  @IsOptional() @IsString() @MaxLength(50) quality?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  departureDate?: string | null;

  @IsOptional() @IsString() @MaxLength(20) freightPayerTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(20) freightIntermediaryTaxCode?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observations?: string | null;

  /** Name of the uploaded file (the upload goes through the images API). */
  @IsOptional() @IsString() @MaxLength(300) fileName?: string | null;
}
