import { Prisma } from '@prisma/client';

/** Controlled response shape for withdrawal-orders, with the lines in the order they were entered. */
export const WITHDRAWAL_ORDER_SELECT = {
  id: true,
  accountId: true,
  orderNumber: true,
  orderType: true,
  state: true,
  campaignId: true,
  withdrawId: true,
  contractorId: true,
  fieldName: true,
  reason: true,
  unitMeasurement: true,
  zafra: true,
  cropData: true,
  labor: true,
  laborNro: true,
  creationDate: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: {
      id: true,
      inputId: true,
      depositId: true,
      location: true,
      nroLot: true,
      originalAmount: true,
      withdrawnAmount: true,
    },
    orderBy: { createdAt: 'asc' },
  },
} as const satisfies Prisma.WithdrawalOrderSelect;

type WithdrawalOrderRow = Prisma.WithdrawalOrderGetPayload<{ select: typeof WITHDRAWAL_ORDER_SELECT }>;
type ItemRow = WithdrawalOrderRow['items'][number];

/** Amounts are `numeric(18,4)` in the database and plain numbers in the API. */
export type WithdrawalOrderItemDto = Omit<ItemRow, 'originalAmount' | 'withdrawnAmount'> & {
  originalAmount: number;
  withdrawnAmount: number;
};
export type WithdrawalOrderDto = Omit<WithdrawalOrderRow, 'items'> & { items: WithdrawalOrderItemDto[] };

export const toWithdrawalOrderDto = (row: WithdrawalOrderRow): WithdrawalOrderDto => ({
  ...row,
  items: row.items.map((item) => ({
    ...item,
    originalAmount: item.originalAmount.toNumber(),
    withdrawnAmount: item.withdrawnAmount.toNumber(),
  })),
});

/** History of an order: every confirmed withdrawal of its lines. */
export const WITHDRAWAL_SELECT = {
  id: true,
  itemId: true,
  amount: true,
  withdrawalDate: true,
  userId: true,
  createdAt: true,
} as const satisfies Prisma.WithdrawalOrderWithdrawalSelect;

type WithdrawalRow = Prisma.WithdrawalOrderWithdrawalGetPayload<{ select: typeof WITHDRAWAL_SELECT }>;
export type WithdrawalDto = Omit<WithdrawalRow, 'amount'> & { amount: number };

export const toWithdrawalDto = (row: WithdrawalRow): WithdrawalDto => ({ ...row, amount: row.amount.toNumber() });
