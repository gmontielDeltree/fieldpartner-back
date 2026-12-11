import { HttpStatus } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from './exceptions/business.exception';

/**
 * Licensed hectares (spec M103, KAN-60). V3: the hectares a cooperative assigns to its producers
 * ≤ its `maxHectares`. V5: the hectares of an account's active fields ≤ its `maxHectares`.
 */

/** Hectares with at most two decimals, for messages and responses. */
export const roundHectares = (hectares: number) => Math.round(hectares * 100) / 100;

/**
 * `used + requested` may not exceed `max`; 409 `HECTARE_LIMIT_EXCEEDED` with the numbers in
 * `details`. A max of 0 means "no limit" (Cat A accounts created before M103 have 0).
 */
export function assertWithinHectares(max: number, used: number, requested: number, message: string): void {
  if (max > 0 && used + requested > max) {
    throw new BusinessException(BusinessErrorCode.HECTARE_LIMIT_EXCEEDED, message, HttpStatus.CONFLICT, {
      maxHectares: max,
      usedHectares: roundHectares(used),
      requestedHectares: roundHectares(requested),
      availableHectares: roundHectares(Math.max(0, max - used)),
    });
  }
}
