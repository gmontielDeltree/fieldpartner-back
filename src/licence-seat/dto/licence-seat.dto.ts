import {
  AccountCategory,
  AccountStatus,
  LicenceSeatStatus,
  LicenceStatus,
  Prisma,
  UserState,
} from '@prisma/client';
import { ZONE_REF_SELECT } from '../../zone/dto/zone.dto';
import { LICENSEE_FIELDS, LicenseeField } from './assign-licence-seat.dto';

/** Compact reference of the seat's category (a cooperative category of KAN-74, `/cooperative-categories`). */
export const COOPERATIVE_CATEGORY_REF_SELECT = { id: true, code: true, description: true } as const;

/**
 * Prisma `select` of a stored seat. The administrator goes without `cognitoId` nor
 * `activeSessionId`.
 */
export const LICENCE_SEAT_SELECT = {
  id: true,
  seatNumber: true,
  status: true,
  assignedAt: true,
  releasedAt: true,
  adminUser: { select: { id: true, email: true, username: true, state: true } },
  zone: { select: ZONE_REF_SELECT },
  cooperativeCategory: { select: COOPERATIVE_CATEGORY_REF_SELECT },
  fantasyName: true,
  socialReason: true,
  tributaryCode: true,
  phone: true,
  address: true,
  locality: true,
  province: true,
  zipCode: true,
  secondaryContact: true,
  website: true,
  observation: true,
} satisfies Prisma.LicenceSeatSelect;

export type LicenceSeatRow = Prisma.LicenceSeatGetPayload<{ select: typeof LICENCE_SEAT_SELECT }>;

/** What the seat operations need about the account and its licences. */
export const SEAT_ACCOUNT_SELECT = {
  id: true,
  denomination: true,
  countryCode: true,
  category: true,
  status: true,
  currency: true,
  licences: {
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      activeUsersAllowed: true,
      amountLicencesAllowed: true,
      createdAt: true,
      licenceType: { select: { id: true, label: true, description: true } },
    },
  },
} satisfies Prisma.AccountSelect;

export type SeatAccount = Prisma.AccountGetPayload<{ select: typeof SEAT_ACCOUNT_SELECT }>;
export type SeatLicence = SeatAccount['licences'][number];

export type LicenseeDto = Record<LicenseeField, string | null>;

/** A seat as the licenciador shows it. An available seat has no licensee nor administrator. */
export interface LicenceSeatDto {
  seatNumber: number;
  /** Display id, legacy format: account + type letter + seats (4) + number (4). */
  code: string;
  status: 'AVAILABLE' | 'ASSIGNED';
  assigned: boolean;
  assignedAt: string | null;
  releasedAt: string | null;
  admin: { id: string; email: string; username: string; state: UserState } | null;
  zone: { id: string; name: string } | null;
  cooperativeCategory: { id: string; code: string; description: string } | null;
  licensee: LicenseeDto | null;
}

export interface SeatLicenceDto {
  id: string;
  status: LicenceStatus;
  startDate: string;
  endDate: string;
  /** ACTIVE and today within its dates (the end date counts as a whole day). */
  inForce: boolean;
  activeUsersAllowed: number;
  amountLicencesAllowed: number;
  licenceType: { id: string; label: string; description: string | null };
}

export interface LicenceSeatSummaryDto {
  account: {
    id: string;
    denomination: string;
    countryCode: string;
    category: AccountCategory;
    status: AccountStatus;
  };
  licence: SeatLicenceDto;
  total: number;
  assigned: number;
  available: number;
  seats: LicenceSeatDto[];
}

const emptyLicensee = (): LicenseeDto =>
  Object.fromEntries(LICENSEE_FIELDS.map((field) => [field, null])) as LicenseeDto;

/** Maps a stored seat (or none) to the response. A RELEASED seat answers as AVAILABLE. */
export function toLicenceSeat(seatNumber: number, code: string, row?: LicenceSeatRow | null): LicenceSeatDto {
  const assigned = row?.status === LicenceSeatStatus.ASSIGNED;
  const licensee = emptyLicensee();
  if (assigned) for (const field of LICENSEE_FIELDS) licensee[field] = row[field];
  return {
    seatNumber,
    code,
    status: assigned ? 'ASSIGNED' : 'AVAILABLE',
    assigned,
    assignedAt: assigned && row.assignedAt ? row.assignedAt.toISOString() : null,
    releasedAt: row?.releasedAt ? row.releasedAt.toISOString() : null,
    admin: assigned ? row.adminUser : null,
    zone: assigned ? row.zone : null,
    cooperativeCategory: assigned ? row.cooperativeCategory : null,
    licensee: assigned ? licensee : null,
  };
}
