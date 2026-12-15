import { CurrencyCode, Prisma } from '@prisma/client';

/** Controlled response shape for contract-sale-cereals. */
export const CONTRACT_SALE_CEREAL_SELECT = {
  id: true,
  accountId: true,
  contractNumber: true,
  contractDate: true,
  campaignId: true,
  zafra: true,
  companyId: true,
  cropId: true,
  producerId: true,
  buyerId: true,
  destinationId: true,
  delivererId: true,
  brokerId: true,
  commissionAgentId: true,
  brokerPercentage: true,
  brokerAmountValue: true,
  commissionAgentPercentage: true,
  commissionAgentAmountValue: true,
  condition: true,
  paymentMethod: true,
  isOpenContract: true,
  contractType: true,
  kg: true,
  kms: true,
  quintalQuote: true,
  valueQuote: true,
  usdQuote: true,
  valueUsdQuote: true,
  currency: true,
  amountValue: true,
  valueCollected: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  deliveryDates: {
    select: { id: true, deliveryDate: true, kg: true, deliveredKg: true, isCompleted: true },
    orderBy: { deliveryDate: 'asc' },
  },
} as const satisfies Prisma.ContractSaleCerealSelect;

export type ContractSaleCerealRow = Prisma.ContractSaleCerealGetPayload<{ select: typeof CONTRACT_SALE_CEREAL_SELECT }>;

export interface ContractDeliveryDateDto {
  id: string;
  /** `YYYY-MM-DD`. */
  deliveryDate: string;
  kg: number;
  deliveredKg: number | null;
  isCompleted: boolean;
}

export interface ContractSaleCerealDto {
  id: string;
  accountId: string;
  contractNumber: number;
  /** `YYYY-MM-DD`. */
  contractDate: string;
  campaignId: string;
  zafra: string;
  companyId: string;
  cropId: string;
  producerId: string | null;
  buyerId: string | null;
  destinationId: string | null;
  delivererId: string | null;
  brokerId: string | null;
  commissionAgentId: string | null;
  brokerPercentage: number | null;
  brokerAmountValue: number | null;
  commissionAgentPercentage: number | null;
  commissionAgentAmountValue: number | null;
  condition: string | null;
  paymentMethod: string | null;
  isOpenContract: boolean;
  contractType: string | null;
  kg: number;
  kms: number | null;
  quintalQuote: number | null;
  valueQuote: number | null;
  usdQuote: number | null;
  valueUsdQuote: number | null;
  currency: CurrencyCode;
  amountValue: number | null;
  valueCollected: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  deliveryDates: ContractDeliveryDateDto[];
  /** Kg delivered: the deposit certificate rows of the contract's transport documents. Not stored. */
  deliveredKg: number;
  /**
   * Kg delivered above the contract (deliveredKg − kg, ≥ 0). Over-delivery is not blocked (grain
   * tolerances are a commercial decision): the back only reports it.
   */
  overDeliveredKg: number;
}

const num = (value: Prisma.Decimal | null): number | null => (value === null ? null : value.toNumber());
const day = (value: Date): string => value.toISOString().slice(0, 10);

/** Amounts are `numeric` in the database and plain numbers in the API; dates are `YYYY-MM-DD`. */
export const toContractSaleCerealDto = (row: ContractSaleCerealRow, deliveredKg = 0): ContractSaleCerealDto => ({
  ...row,
  deliveredKg,
  overDeliveredKg: Math.max(0, new Prisma.Decimal(deliveredKg).minus(row.kg).toNumber()),
  contractDate: day(row.contractDate),
  brokerPercentage: num(row.brokerPercentage),
  brokerAmountValue: num(row.brokerAmountValue),
  commissionAgentPercentage: num(row.commissionAgentPercentage),
  commissionAgentAmountValue: num(row.commissionAgentAmountValue),
  kg: row.kg.toNumber(),
  kms: num(row.kms),
  quintalQuote: num(row.quintalQuote),
  valueQuote: num(row.valueQuote),
  usdQuote: num(row.usdQuote),
  valueUsdQuote: num(row.valueUsdQuote),
  amountValue: num(row.amountValue),
  valueCollected: num(row.valueCollected),
  deliveryDates: row.deliveryDates.map(toContractDeliveryDateDto),
});

export const toContractDeliveryDateDto = (
  row: ContractSaleCerealRow['deliveryDates'][number],
): ContractDeliveryDateDto => ({
  id: row.id,
  deliveryDate: day(row.deliveryDate),
  kg: row.kg.toNumber(),
  deliveredKg: num(row.deliveredKg),
  isCompleted: row.isCompleted,
});
