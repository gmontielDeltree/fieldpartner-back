import { Prisma } from '@prisma/client';

/** Controlled response shape for social-entities. */
export const SOCIAL_ENTITY_SELECT = {
  id: true,
  accountId: true,
  entityType: true,
  fullName: true,
  businessName: true,
  document: true,
  taxCode: true,
  taxSituation: true,
  phone: true,
  email: true,
  mainContact: true,
  nameMainContact: true,
  secondaryContact: true,
  secondaryContactName: true,
  website: true,
  address: true,
  locality: true,
  zipCode: true,
  province: true,
  countryCode: true,
  isActive: true,
  isEmployee: true,
  fileNumber: true,
  licenseNumber: true,
  categories: true,
  logoFile: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type SocialEntityDto = Prisma.SocialEntityGetPayload<{ select: typeof SOCIAL_ENTITY_SELECT }>;
