import { Prisma } from '@prisma/client';

/** Controlled response shape for exit-fields. */
export const EXIT_FIELD_SELECT = {
  id: true,
  accountId: true,
  creationDate: true,
  campaignId: true,
  zafra: true,
  fieldId: true,
  lotId: true,
  cropId: true,
  depositId: true,
  vehicleId: true,
  truckTrailerId: true,
  transportId: true,
  truckerId: true,
  harvesterId: true,
  destination: true,
  ticket: true,
  transportDocumentRef: true,
  additionalInformation: true,
  grossWeight: true,
  tareWeight: true,
  netWeight: true,
  humidityPercentage: true,
  mermaPercentage: true,
  volatilePercentage: true,
  otherPercentage: true,
  totalMerma: true,
  kgNet: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ExitFieldSelect;

export type ExitFieldRow = Prisma.ExitFieldGetPayload<{ select: typeof EXIT_FIELD_SELECT }>;

const DECIMALS = [
  'grossWeight',
  'tareWeight',
  'netWeight',
  'humidityPercentage',
  'mermaPercentage',
  'volatilePercentage',
  'otherPercentage',
  'totalMerma',
  'kgNet',
] as const;
type DecimalKey = (typeof DECIMALS)[number];

/** Weights and percentages are `numeric` in the database and plain numbers in the API. */
export type ExitFieldDto = Omit<ExitFieldRow, DecimalKey> & Record<DecimalKey, number>;

export const toExitFieldDto = (row: ExitFieldRow): ExitFieldDto => {
  const dto = { ...row } as unknown as ExitFieldDto;
  for (const key of DECIMALS) dto[key] = row[key].toNumber();
  return dto;
};
