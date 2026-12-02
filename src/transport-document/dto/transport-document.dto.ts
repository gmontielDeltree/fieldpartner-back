import { Prisma, TransportDocumentStatus } from '@prisma/client';

/** Controlled response shape for transport-documents. */
export const TRANSPORT_DOCUMENT_SELECT = {
  id: true,
  accountId: true,
  documentNumber: true,
  issueDate: true,
  expirationDate: true,
  ctgNumber: true,
  tariff: true,
  companyId: true,
  entityCategoryCode: true,
  exitFieldId: true,
  contractId: true,
  contract: { select: { contractNumber: true } },
  generatorTaxCode: true,
  generatorZipCode: true,
  exitFieldZipCode: true,
  onccaOperatorNumber: true,
  onccaPlantNumber: true,
  primarySenderTaxCode: true,
  secondarySenderTaxCode: true,
  secondarySender2TaxCode: true,
  matTaxCode: true,
  primarySaleBrokerTaxCode: true,
  secondarySaleBrokerTaxCode: true,
  deliveryRepresentativeTaxCode: true,
  receiverRepresentativeTaxCode: true,
  estimatedKg: true,
  grossKg: true,
  tareKg: true,
  netKg: true,
  buyerTaxCode: true,
  quotaAssignerTaxCode: true,
  quotaNumber: true,
  quotaDate: true,
  recipientTaxCode: true,
  isField: true,
  recipientField: true,
  recipientLot: true,
  destinationTaxCode: true,
  destinationAddress: true,
  destinationLocality: true,
  destinationZipCode: true,
  destinationProvince: true,
  transporterTaxCode: true,
  transporterBusinessName: true,
  driverTaxCode: true,
  driverBusinessName: true,
  vehicleChassisId: true,
  vehicleTrailer1Id: true,
  vehicleTrailer2Id: true,
  kmToTravel: true,
  freightType: true,
  referenceRate: true,
  rateTT: true,
  packaging: true,
  quality: true,
  departureDate: true,
  freightPayerTaxCode: true,
  freightIntermediaryTaxCode: true,
  observations: true,
  status: true,
  fileName: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.TransportDocumentSelect;

export type TransportDocumentRow = Prisma.TransportDocumentGetPayload<{ select: typeof TRANSPORT_DOCUMENT_SELECT }>;

type Decimals = 'estimatedKg' | 'grossKg' | 'tareKg' | 'netKg' | 'kmToTravel' | 'referenceRate' | 'rateTT';
type Dates = 'issueDate' | 'expirationDate' | 'quotaDate' | 'departureDate';

export type TransportDocumentDto = Omit<TransportDocumentRow, Decimals | Dates | 'contract'> & {
  /** Number of the sale contract (the screens show it and match it). */
  contractNumber: number;
  /** `YYYY-MM-DD`. */
  issueDate: string;
  expirationDate: string | null;
  quotaDate: string | null;
  departureDate: string | null;
  estimatedKg: number;
  grossKg: number;
  tareKg: number;
  netKg: number;
  kmToTravel: number | null;
  referenceRate: number | null;
  rateTT: number | null;
  status: TransportDocumentStatus;
};

const num = (value: Prisma.Decimal | null): number | null => (value === null ? null : value.toNumber());
const day = (value: Date | null): string | null => (value === null ? null : value.toISOString().slice(0, 10));

/** Kg and rates are `numeric` in the database and plain numbers in the API; dates are `YYYY-MM-DD`. */
export const toTransportDocumentDto = ({ contract, ...row }: TransportDocumentRow): TransportDocumentDto => ({
  ...row,
  contractNumber: contract.contractNumber,
  issueDate: day(row.issueDate) as string,
  expirationDate: day(row.expirationDate),
  quotaDate: day(row.quotaDate),
  departureDate: day(row.departureDate),
  estimatedKg: row.estimatedKg.toNumber(),
  grossKg: row.grossKg.toNumber(),
  tareKg: row.tareKg.toNumber(),
  netKg: row.netKg.toNumber(),
  kmToTravel: num(row.kmToTravel),
  referenceRate: num(row.referenceRate),
  rateTT: num(row.rateTT),
});
