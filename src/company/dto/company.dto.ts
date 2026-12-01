import { Prisma } from '@prisma/client';

/** Controlled response shape for companies. */
export const COMPANY_SELECT = {
  id: true,
  accountId: true,
  fantasyName: true,
  socialReason: true,
  tributaryCode: true,
  fiscalSituation: true,
  email: true,
  phone: true,
  address: true,
  locality: true,
  province: true,
  zipCode: true,
  countryCode: true,
  website: true,
  secondaryContact: true,
  observation: true,
  companyLogo: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CompanyDto = Prisma.CompanyGetPayload<{ select: typeof COMPANY_SELECT }>;
