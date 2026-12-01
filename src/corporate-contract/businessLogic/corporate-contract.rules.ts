import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/**
 * The companies of a corporate contract: each one once, each with more than 0 %, and all
 * together 100 % at most (the form lets a contract be saved while it is still being completed).
 */
export function assertParticipations(companies: { companyId: string; participationPercentage: number }[]): void {
  const seen = new Set<string>();
  let total = new Prisma.Decimal(0);
  for (const line of companies) {
    if (seen.has(line.companyId)) {
      throw new BusinessException(
        BusinessErrorCode.VALIDATION_ERROR,
        'Una sociedad aparece dos veces en el contrato',
        HttpStatus.BAD_REQUEST,
        { companyId: line.companyId },
      );
    }
    seen.add(line.companyId);
    if (!(line.participationPercentage > 0)) {
      throw new BusinessException(
        BusinessErrorCode.VALIDATION_ERROR,
        'El porcentaje de participación tiene que ser mayor a 0',
        HttpStatus.BAD_REQUEST,
        { companyId: line.companyId },
      );
    }
    total = total.plus(line.participationPercentage);
  }
  if (total.greaterThan(100)) {
    throw new BusinessException(
      BusinessErrorCode.PARTICIPATION_EXCEEDED,
      'Las sociedades del contrato suman más del 100 %',
      HttpStatus.BAD_REQUEST,
      { total: total.toNumber() },
    );
  }
}
