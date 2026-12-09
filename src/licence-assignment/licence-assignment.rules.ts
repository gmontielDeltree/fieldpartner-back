import { HttpStatus } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../common/exceptions/business.exception';

/** Pure rules of the cooperative's seats (KAN-60): no Prisma, no HTTP. */

const pad4 = (value: number) => String(value).padStart(4, '0');

/**
 * Seat code shown as "ID de licencia": licence type letter (C/L/H) + total seats + seat number,
 * e.g. `L00030001` (decision 2026-12-09: unique within the cooperative, no account prefix).
 */
export const seatCode = (licenceTypeLabel: string, seats: number, seatNumber: number): string =>
  `${licenceTypeLabel.trim().charAt(0).toUpperCase()}${pad4(seats)}${pad4(seatNumber)}`;

/** 400 if the seat is not one of the licence's seats. */
export function assertSeatInRange(seatNumber: number, seats: number): void {
  if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > seats) {
    throw new BusinessException(
      BusinessErrorCode.SEAT_OUT_OF_RANGE,
      `La licencia tiene ${seats} lugares: el ${seatNumber} no existe`,
      HttpStatus.BAD_REQUEST,
      { seats, seatNumber },
    );
  }
}

/**
 * V3 / V5: `used + requested` may not exceed `max`. A max of 0 means "no limit" (Cat A accounts
 * created before M103 have 0). `message` explains which limit it is.
 */
export function assertWithinHectares(
  max: number,
  used: number,
  requested: number,
  message: string,
): void {
  if (max > 0 && used + requested > max) {
    throw new BusinessException(BusinessErrorCode.HECTARE_LIMIT_EXCEEDED, message, HttpStatus.CONFLICT, {
      maxHectares: max,
      usedHectares: used,
      requestedHectares: requested,
      availableHectares: Math.max(0, max - used),
    });
  }
}

/** Hectares with at most two decimals, for messages and responses. */
export const roundHectares = (hectares: number) => Math.round(hectares * 100) / 100;
