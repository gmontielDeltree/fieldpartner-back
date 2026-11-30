import { Prisma } from '@prisma/client';

/** Controlled response shape for origin-destinations. */
export const ORIGIN_DESTINATION_SELECT = {
  id: true,
  accountId: true,
  name: true,
  lat: true,
  lng: true,
  isOrigin: true,
  isDestination: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type OriginDestinationDto = Prisma.OriginDestinationGetPayload<{ select: typeof ORIGIN_DESTINATION_SELECT }>;
