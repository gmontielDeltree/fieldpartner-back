import { Prisma } from '@prisma/client';

/** Controlled response shape for labor-services. */
export const LABOR_SERVICE_SELECT = {
  id: true,
  accountId: true,
  service: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type LaborServiceDto = Prisma.LaborServiceGetPayload<{ select: typeof LABOR_SERVICE_SELECT }>;
