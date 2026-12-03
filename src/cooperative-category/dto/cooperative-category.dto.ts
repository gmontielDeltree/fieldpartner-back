import { Prisma } from '@prisma/client';

/** Controlled response shape for licensee categories. */
export const COOPERATIVE_CATEGORY_SELECT = {
  id: true,
  accountId: true,
  code: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CooperativeCategoryDto = Prisma.CooperativeCategoryGetPayload<{
  select: typeof COOPERATIVE_CATEGORY_SELECT;
}>;

/** Compact reference embedded in a licence seat. */
export const COOPERATIVE_CATEGORY_REF_SELECT = { id: true, code: true, description: true } as const;
