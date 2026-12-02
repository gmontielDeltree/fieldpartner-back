import { Prisma } from '@prisma/client';

const ROW_SELECT = {
  id: true,
  transportDocumentId: true,
  transportDocument: { select: { documentNumber: true, contractId: true } },
  documentDate: true,
  netKg: true,
  mermaScreeningKg: true,
  screeningRate: true,
  screeningAmount: true,
  dryingHumidity: true,
  mermaDryingKg: true,
  dryingRate: true,
  dryingAmount: true,
} as const satisfies Prisma.CertificateDepositTransportSelect;

/** Controlled response shape for certificate-deposits. */
export const CERTIFICATE_DEPOSIT_SELECT = {
  id: true,
  accountId: true,
  coe: true,
  issueDate: true,
  certificateType: true,
  grainAndType: true,
  campaignYear: true,
  campaignId: true,
  certificateFile: true,
  plantNumber: true,
  depositaryBusinessName: true,
  depositaryAddress: true,
  depositaryLocality: true,
  depositaryProvince: true,
  depositaryTaxCode: true,
  depositaryVatCondition: true,
  depositorBusinessName: true,
  depositorAddress: true,
  depositorLocality: true,
  depositorProvince: true,
  depositorTaxCode: true,
  depositorVatCondition: true,
  depositorGrossIncomeNumber: true,
  storageRate: true,
  haulageRate: true,
  generalExpensesRate: true,
  screeningRate: true,
  dryingFromPercentage: true,
  dryingToPercentage: true,
  dryingRate: true,
  excessRate: true,
  otherRate: true,
  ratesObservations: true,
  grossWeight: true,
  mermaVolatile: true,
  mermaDrying: true,
  mermaScreening: true,
  netWeight: true,
  paymentMethod: true,
  generalExpensesAmount: true,
  vatRate: true,
  vatAmount: true,
  screeningAmount: true,
  nonTaxedAmount: true,
  dryingAmount: true,
  vatPerceptions: true,
  otherAmount: true,
  otherPerceptions: true,
  totalAmount: true,
  additionalData: true,
  analysisNumber: true,
  grade: true,
  proteinContent: true,
  factor: true,
  createdAt: true,
  updatedAt: true,
  transports: { select: ROW_SELECT, orderBy: { transportDocument: { documentNumber: 'asc' } } },
} as const satisfies Prisma.CertificateDepositSelect;

export type CertificateDepositRow = Prisma.CertificateDepositGetPayload<{ select: typeof CERTIFICATE_DEPOSIT_SELECT }>;

type Plain<T> = {
  [K in keyof T]: T[K] extends Prisma.Decimal ? number : T[K] extends Prisma.Decimal | null ? number | null : T[K] extends Date | null ? string | null : T[K];
};

export type CertificateDepositRowDto = Plain<Omit<CertificateDepositRow['transports'][number], 'transportDocument'>> & {
  documentNumber: string;
  contractId: string;
};

export type CertificateDepositDto = Plain<Omit<CertificateDepositRow, 'transports' | 'createdAt' | 'updatedAt'>> & {
  createdAt: Date;
  updatedAt: Date;
  /** Sum of the rows' net kg (what was delivered). */
  deliveredKg: number;
  transports: CertificateDepositRowDto[];
};

const isDecimal = (value: unknown): value is Prisma.Decimal => Prisma.Decimal.isDecimal(value);

/** Decimals → numbers, `DATE` columns → `YYYY-MM-DD` (createdAt/updatedAt stay timestamps). */
const plain = (row: Record<string, unknown>, keep: string[] = []) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      isDecimal(value) ? value.toNumber() : value instanceof Date && !keep.includes(key) ? value.toISOString().slice(0, 10) : value,
    ]),
  );

export const toCertificateDepositDto = ({ transports, ...row }: CertificateDepositRow): CertificateDepositDto => {
  const rows = transports.map(({ transportDocument, ...r }) => ({
    ...(plain(r) as Plain<typeof r>),
    documentNumber: transportDocument.documentNumber,
    contractId: transportDocument.contractId,
  }));
  return {
    ...(plain(row, ['createdAt', 'updatedAt']) as CertificateDepositDto),
    deliveredKg: transports.reduce((sum, r) => sum.plus(r.netKg), new Prisma.Decimal(0)).toNumber(),
    transports: rows,
  };
};
