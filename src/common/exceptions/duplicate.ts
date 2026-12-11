import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from './business.exception';

/**
 * Runs a create/update and turns a unique violation (P2002) into a 409 DUPLICATE_ENTRY with a
 * message that says what is repeated (the global filter only says "a record with those data").
 * Any other error goes through as is.
 */
export async function writeUnlessDuplicate<T>(write: () => Promise<T>, message: string): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new BusinessException(BusinessErrorCode.DUPLICATE_ENTRY, message, HttpStatus.CONFLICT);
    }
    throw error;
  }
}
