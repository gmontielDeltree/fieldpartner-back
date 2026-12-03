import { LicenceStatus } from '@prisma/client';
import { SeatLicence } from '../dto/licence-seat.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

const pad4 = (value: number): string => String(value).padStart(4, '0');

/**
 * The licence the seats belong to: the account's ACTIVE licence or, without one, the most recent
 * (same rule as `POST /users`). Null when the account has no licence.
 */
export function currentLicence(licences: SeatLicence[]): SeatLicence | null {
  const active = licences.find((licence) => licence.status === LicenceStatus.ACTIVE);
  if (active) return active;
  return [...licences].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

/** ACTIVE and `now` within its dates; the end date counts as a whole day (same as the login). */
export function isLicenceInForce(
  licence: Pick<SeatLicence, 'status' | 'startDate' | 'endDate'>,
  now = Date.now(),
): boolean {
  return (
    licence.status === LicenceStatus.ACTIVE &&
    now >= licence.startDate.getTime() &&
    now < licence.endDate.getTime() + DAY_MS
  );
}

/** Number of seats of the licence (`amountLicencesAllowed`, null = 0). */
export const seatCount = (licence: Pick<SeatLicence, 'amountLicencesAllowed'>): number =>
  Math.max(0, licence.amountLicencesAllowed ?? 0);

/**
 * Display id of a seat, the legacy format of the licenciador (`buildLicenceSeatIds` in
 * fieldpartner-auth): account + first letter of the licence type + seats + number.
 */
export function seatCode(accountId: string, licence: SeatLicence, seatNumber: number): string {
  const typeLetter = (licence.licenceType.label || '').trim().charAt(0).toUpperCase();
  return `${accountId}${typeLetter}${pad4(seatCount(licence))}${pad4(seatNumber)}`;
}

/** Trimmed text or null (an empty field clears the stored value). */
export const textOrNull = (value: string | undefined | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};
