import { Prisma } from '@prisma/client';

/** The two catalogs a cooperative keeps for its producers (KAN-74). */
export type CooperativeCatalogKind = 'zones' | 'categories';

/** Controlled response shape (same for zones and categories). */
export const COOPERATIVE_CATALOG_SELECT = {
  id: true,
  accountId: true,
  code: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CooperativeCatalogDto = Prisma.CooperativeZoneGetPayload<{
  select: typeof COOPERATIVE_CATALOG_SELECT;
}>;

/** Singular noun for user-facing messages (both are feminine in Spanish). */
export const KIND_LABEL: Record<CooperativeCatalogKind, string> = {
  zones: "zona",
  categories: "categoría",
};
