import { Prisma } from '@prisma/client';

/** Controlled response shape for the ZipCode catalog. */
export const ZIP_CODE_SELECT = {
  id: true,
  countryCode: true,
  code: true,
  locality: true,
  state: true,
} as const;

export type ZipCodeDto = Prisma.ZipCodeGetPayload<{ select: typeof ZIP_CODE_SELECT }>;

/** A postal code covers a few localities; the search never returns more than this. */
export const ZIP_CODE_SEARCH_LIMIT = 50;
