import { CampaignState, Prisma } from '@prisma/client';

const ORDER = { orderBy: { position: 'asc' } } as const;
const PARTIES = { companyRef: true, companyName: true, contractRef: true, contractName: true } as const;

const INPUT_SELECT = {
  id: true, activityRef: true, sourceLineRef: true, laborRef: true, laborName: true, inputRef: true, inputName: true,
  quantityPerHa: true, hectares: true, unit: true, ...PARTIES, unitValue: true, totalValue: true,
} as const;
const HARVEST_SELECT = {
  id: true, activityRef: true, laborRef: true, cropRef: true, cropName: true, yieldUnit: true, yieldQuantity: true,
  ...PARTIES, unitValue: true, totalValue: true,
} as const;
const SERVICE_SELECT = {
  id: true, activityRef: true, sourceLineRef: true, date: true, laborRef: true, laborName: true, service: true,
  contractor: true, units: true, unit: true, hectares: true, unitValue: true, totalValue: true,
} as const;
const CONCEPT_SELECT = {
  id: true, conceptRef: true, conceptCode: true, conceptName: true, costCenter: true, quantity: true, unit: true,
  unitValue: true, totalValue: true,
} as const;
const MACHINERY_SELECT = {
  id: true, activityRef: true, sourceLineRef: true, date: true, laborRef: true, laborName: true, vehicleRef: true,
  vehicleName: true, hours: true, totalValue: true, concepts: { select: CONCEPT_SELECT, ...ORDER },
} as const;
const ADDITIONAL_SELECT = {
  id: true, date: true, laborRef: true, laborName: true, ...PARTIES, expenseTypeRef: true, expenseTypeName: true,
  description: true, amount: true, reference: true,
} as const;

/** Controlled response shape for campaign-expenses. */
export const CAMPAIGN_EXPENSE_SELECT = {
  id: true,
  accountId: true,
  campaignId: true,
  campaign: { select: { name: true, state: true } },
  zafra: true,
  fieldId: true,
  field: { select: { name: true } },
  lotId: true,
  lot: { select: { name: true } },
  cropId: true,
  cropName: true,
  hectares: true,
  alternativeCurrency: true,
  alternativeCurrencyRate: true,
  createdAt: true,
  updatedAt: true,
  inputs: { select: INPUT_SELECT, ...ORDER },
  harvest: { select: HARVEST_SELECT },
  services: { select: SERVICE_SELECT, ...ORDER },
  machineries: { select: MACHINERY_SELECT, ...ORDER },
  additionals: { select: ADDITIONAL_SELECT, ...ORDER },
} as const satisfies Prisma.CampaignExpenseSelect;

export type CampaignExpenseRow = Prisma.CampaignExpenseGetPayload<{ select: typeof CAMPAIGN_EXPENSE_SELECT }>;

/** Decimals → numbers, `DATE` columns → `YYYY-MM-DD`; every line gets its alternative-currency total. */
type Plain<T> = {
  [K in keyof T]: T[K] extends Prisma.Decimal
    ? number
    : T[K] extends Prisma.Decimal | null
      ? number | null
      : T[K] extends Date | null
        ? string | null
        : T[K];
};
type Line<T> = Plain<T> & { totalValueAlt: number };

export type CampaignExpenseDto = Plain<
  Omit<CampaignExpenseRow, 'campaign' | 'field' | 'lot' | 'inputs' | 'harvest' | 'services' | 'machineries' | 'additionals' | 'createdAt' | 'updatedAt'>
> & {
  campaignName: string;
  fieldName: string;
  lotName: string;
  /** The campaign is CLOSED: the expense is read-only. */
  isClosed: boolean;
  createdAt: Date;
  updatedAt: Date;
  inputs: Line<CampaignExpenseRow['inputs'][number]>[];
  harvest: Line<NonNullable<CampaignExpenseRow['harvest']>> | null;
  services: Line<CampaignExpenseRow['services'][number]>[];
  machineries: (Line<Omit<CampaignExpenseRow['machineries'][number], 'concepts'>> & {
    concepts: Line<CampaignExpenseRow['machineries'][number]['concepts'][number]>[];
  })[];
  additionals: Line<Omit<CampaignExpenseRow['additionals'][number], 'amount'> & { amount: Prisma.Decimal }>[];
};

const isDecimal = (value: unknown): value is Prisma.Decimal => Prisma.Decimal.isDecimal(value);

const plain = <T extends object>(row: T): Plain<T> =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      isDecimal(value) ? value.toNumber() : value instanceof Date ? value.toISOString().slice(0, 10) : value,
    ]),
  ) as Plain<T>;

/** total / rate, or 0 without a rate (the screen's rule). */
export const alternativeTotal = (total: Prisma.Decimal.Value, rate: Prisma.Decimal | null): number =>
  rate && rate.greaterThan(0) ? new Prisma.Decimal(total).dividedBy(rate).toDecimalPlaces(4).toNumber() : 0;

export const toCampaignExpenseDto = (row: CampaignExpenseRow): CampaignExpenseDto => {
  const rate = row.alternativeCurrencyRate;
  const line = <T extends { totalValue?: Prisma.Decimal; amount?: Prisma.Decimal }>(l: T) => ({
    ...plain(l),
    totalValueAlt: alternativeTotal(l.totalValue ?? l.amount ?? 0, rate),
  });
  const { campaign, field, lot, inputs, harvest, services, machineries, additionals, createdAt, updatedAt, ...header } = row;
  return {
    ...plain(header),
    campaignName: campaign.name,
    fieldName: field.name,
    lotName: lot.name,
    isClosed: campaign.state === CampaignState.CLOSED,
    createdAt,
    updatedAt,
    inputs: inputs.map(line),
    harvest: harvest ? line(harvest) : null,
    services: services.map(line),
    machineries: machineries.map(({ concepts, ...m }) => ({ ...line(m), concepts: concepts.map(line) })),
    additionals: additionals.map(line),
  } as CampaignExpenseDto;
};
