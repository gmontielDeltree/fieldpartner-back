import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from './business.exception';

/** P2003 on a delete: other rows still point at the record (FK `RESTRICT`). */
export const isInUseError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';

/**
 * Runs a delete and turns "still referenced" (P2003) into a 409 with its own code and a message
 * for the user (without ids). Any other error goes through as is.
 */
export async function deleteUnlessInUse<T>(
  remove: () => Promise<T>,
  message: string,
  code: BusinessErrorCode = BusinessErrorCode.RECORD_IN_USE,
): Promise<T> {
  try {
    return await remove();
  } catch (error) {
    if (isInUseError(error)) throw new BusinessException(code, message, HttpStatus.CONFLICT);
    throw error;
  }
}
