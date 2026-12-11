import { HttpStatus } from '@nestjs/common';
import { AccountStatus, LicenceStatus } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/**
 * State rules of accounts and licences (decided 03-12-2026, see docs/estados-y-transiciones.md).
 * The same status is always allowed (no change).
 */

/** CANCELLED is terminal; nobody goes back to PENDING. */
export const ACCOUNT_TRANSITIONS: Record<AccountStatus, AccountStatus[]> = {
  PENDING: [AccountStatus.ACTIVE, AccountStatus.CANCELLED],
  ACTIVE: [AccountStatus.INACTIVE, AccountStatus.SUSPENDED, AccountStatus.CANCELLED],
  INACTIVE: [AccountStatus.ACTIVE, AccountStatus.CANCELLED],
  SUSPENDED: [AccountStatus.ACTIVE, AccountStatus.CANCELLED],
  CANCELLED: [],
};

/**
 * Stored licence statuses: ACTIVE ↔ SUSPENDED, ACTIVE ↔ INACTIVE. EXPIRED is computed from the end
 * date and never written; a legacy row stored as EXPIRED can only go back to ACTIVE (renewal).
 */
export const LICENCE_TRANSITIONS: Record<LicenceStatus, LicenceStatus[]> = {
  ACTIVE: [LicenceStatus.SUSPENDED, LicenceStatus.INACTIVE],
  SUSPENDED: [LicenceStatus.ACTIVE],
  INACTIVE: [LicenceStatus.ACTIVE],
  EXPIRED: [LicenceStatus.ACTIVE],
};

export function assertAccountTransition(from: AccountStatus, to: AccountStatus | undefined): void {
  if (to === undefined || to === from || ACCOUNT_TRANSITIONS[from].includes(to)) return;
  throw new BusinessException(
    BusinessErrorCode.INVALID_ACCOUNT_STATE_TRANSITION,
    `La cuenta no puede pasar de ${from} a ${to}`,
    HttpStatus.CONFLICT,
    { from, to, allowed: ACCOUNT_TRANSITIONS[from] },
  );
}

export function assertLicenceTransition(from: LicenceStatus, to: LicenceStatus | undefined): void {
  if (to === undefined || to === from || LICENCE_TRANSITIONS[from].includes(to)) return;
  throw new BusinessException(
    BusinessErrorCode.INVALID_LICENCE_STATE_TRANSITION,
    `La licencia no puede pasar de ${from} a ${to}`,
    HttpStatus.CONFLICT,
    { from, to, allowed: LICENCE_TRANSITIONS[from] },
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A new end date: after today (the end date counts as a whole day, as in the login) and not before
 * the start date. Renewing an expired licence is just this.
 */
export function assertLicenceEndDate(endDate: Date, startDate: Date, now = Date.now()): void {
  if (Number.isNaN(endDate.getTime()) || endDate.getTime() + DAY_MS <= now || endDate < startDate) {
    throw new BusinessException(
      BusinessErrorCode.LICENCE_END_DATE_INVALID,
      'La fecha de fin de la licencia tiene que ser posterior a hoy y a su fecha de inicio',
      HttpStatus.BAD_REQUEST,
      { endDate: endDate.toISOString?.() ?? null, startDate: startDate.toISOString() },
    );
  }
}

/** A CANCELLED account is terminal: its licence is not renewed, suspended nor resized. */
export function assertAccountNotCancelled(status: AccountStatus): void {
  if (status !== AccountStatus.CANCELLED) return;
  throw new BusinessException(
    BusinessErrorCode.ACCOUNT_CANCELLED,
    'La cuenta está dada de baja (CANCELLED): su licencia ya no se puede modificar',
    HttpStatus.CONFLICT,
  );
}

/**
 * Licenciador seats (`amountLicencesAllowed`, seats 1..N of a Cat B/C licence): never below the
 * highest assigned seat, or that seat (and its licensee) would be left outside the licence.
 */
export function assertLicenceAmount(requested: number, highestAssignedSeat: number): void {
  if (requested >= highestAssignedSeat) return;
  throw new BusinessException(
    BusinessErrorCode.LICENCE_SEATS_IN_USE,
    `El lugar ${highestAssignedSeat} del licenciador está asignado: la licencia no puede quedar con ${requested} lugares`,
    HttpStatus.CONFLICT,
    { highestAssignedSeat, requested },
  );
}

/** Seats: never below the users that already hold one (ACTIVE). */
export function assertSeats(requested: number, inUse: number): void {
  if (requested < inUse) {
    throw new BusinessException(
      BusinessErrorCode.LICENCE_SEATS_IN_USE,
      `La licencia tiene ${inUse} usuarios activos: no puede quedar con ${requested} lugares`,
      HttpStatus.CONFLICT,
      { inUse, requested },
    );
  }
}
