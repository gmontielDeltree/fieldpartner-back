import { Prisma } from '@prisma/client';

/** Controlled response shape for corporate contracts (the companies come with their name). */
export const CORPORATE_CONTRACT_SELECT = {
  id: true,
  accountId: true,
  code: true,
  description: true,
  isActive: true,
  campaignId: true,
  createdAt: true,
  updatedAt: true,
  companies: {
    select: {
      companyId: true,
      participationPercentage: true,
      activity: true,
      company: { select: { fantasyName: true } },
    },
    orderBy: { participationPercentage: 'desc' },
  },
} as const;

export type CorporateContractRow = Prisma.CorporateContractGetPayload<{ select: typeof CORPORATE_CONTRACT_SELECT }>;

export interface CorporateContractCompanyDto {
  companyId: string;
  companyName: string;
  participationPercentage: number;
  activity: string | null;
}

export interface CorporateContractDto {
  id: string;
  accountId: string;
  code: string;
  description: string;
  isActive: boolean;
  campaignId: string | null;
  companies: CorporateContractCompanyDto[];
  createdAt: Date;
  updatedAt: Date;
}

export function toCorporateContractDto(row: CorporateContractRow): CorporateContractDto {
  const { companies, ...rest } = row;
  return {
    ...rest,
    companies: companies.map((line) => ({
      companyId: line.companyId,
      companyName: line.company.fantasyName,
      participationPercentage: line.participationPercentage.toNumber(),
      activity: line.activity,
    })),
  };
}
