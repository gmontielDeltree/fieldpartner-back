import { AccountStatus, LicenceAssignmentStatus, Prisma, UserRole, UserState } from '@prisma/client';

/** Prisma `select` behind the response: no internal columns of the producer's users. */
export const LICENCE_ASSIGNMENT_SELECT = {
  id: true,
  seatNumber: true,
  code: true,
  status: true,
  hectaresAllowed: true,
  contact: true,
  email: true,
  fantasyName: true,
  socialReason: true,
  tributaryCode: true,
  phone: true,
  address: true,
  locality: true,
  province: true,
  zipCode: true,
  observation: true,
  releasedAt: true,
  createdAt: true,
  updatedAt: true,
  zone: { select: { id: true, code: true, description: true } },
  category: { select: { id: true, code: true, description: true } },
  licenseeAccount: {
    select: {
      id: true,
      denomination: true,
      status: true,
      // The producer's first administrator (created with the assignment).
      licences: {
        select: {
          users: {
            where: { role: UserRole.ADMIN },
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { username: true, email: true, state: true },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 1,
      },
    },
  },
} as const satisfies Prisma.LicenceAssignmentSelect;

export type LicenceAssignmentRow = Prisma.LicenceAssignmentGetPayload<{
  select: typeof LICENCE_ASSIGNMENT_SELECT;
}>;

type CatalogRef = { id: string; code: string; description: string };

/** Fields and hectares the producer manages (active fields; V5 counts the same thing). */
export interface LicenseeUsage {
  fieldsCount: number;
  hectaresUsed: number;
}

export interface LicenceAssignmentDto {
  id: string;
  seatNumber: number;
  code: string;
  status: LicenceAssignmentStatus;
  hectaresAllowed: number;
  contact: string;
  email: string;
  fantasyName: string | null;
  socialReason: string | null;
  tributaryCode: string | null;
  phone: string | null;
  address: string | null;
  locality: string | null;
  province: string | null;
  zipCode: string | null;
  observation: string | null;
  zone: CatalogRef;
  category: CatalogRef;
  licensee: {
    accountId: string;
    denomination: string;
    status: AccountStatus;
    fieldsCount: number;
    hectaresUsed: number;
    admin: { username: string; email: string; state: UserState } | null;
  };
  releasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One of the cooperative's seats; `assignment` null = available. */
export interface LicenceSeatDto {
  seatNumber: number;
  code: string;
  assignment: LicenceAssignmentDto | null;
}

export interface LicenceSeatsSummaryDto {
  licenceId: string | null;
  licenceType: string | null;
  startDate: string | null;
  endDate: string | null;
  seats: number;
  assigned: number;
  available: number;
  /** The cooperative's licensable hectares (MaxHaLicenciable). */
  maxHectares: number;
  /** Σ hectaresAllowed of the assigned seats. */
  assignedHectares: number;
  availableHectares: number;
}

export interface LicenceSeatsDto {
  summary: LicenceSeatsSummaryDto;
  seats: LicenceSeatDto[];
}

export function toLicenceAssignment(row: LicenceAssignmentRow, usage?: LicenseeUsage): LicenceAssignmentDto {
  const { zone, category, licenseeAccount, releasedAt, createdAt, updatedAt, ...data } = row;
  const admin = licenseeAccount.licences[0]?.users[0] ?? null;
  return {
    ...data,
    zone,
    category,
    licensee: {
      accountId: licenseeAccount.id,
      denomination: licenseeAccount.denomination,
      status: licenseeAccount.status,
      fieldsCount: usage?.fieldsCount ?? 0,
      hectaresUsed: usage?.hectaresUsed ?? 0,
      admin,
    },
    releasedAt: releasedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}
