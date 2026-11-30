import { Prisma } from '@prisma/client';

/** Controlled response shape for cost-expenses. */
export const COST_EXPENSE_SELECT = {
  id: true,
  accountId: true,
  costCode: true,
  costCenter: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CostExpenseDto = Prisma.CostExpenseGetPayload<{ select: typeof COST_EXPENSE_SELECT }>;
