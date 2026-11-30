import { Prisma } from '@prisma/client';

/** Controlled response shape for vehicle-types. */
export const VEHICLE_TYPE_SELECT = {
  id: true,
  accountId: true,
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type VehicleTypeDto = Prisma.VehicleTypeGetPayload<{ select: typeof VEHICLE_TYPE_SELECT }>;
