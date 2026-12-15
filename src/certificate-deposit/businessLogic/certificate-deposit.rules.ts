import { HttpStatus } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { Prisma } from '@prisma/client';
import { CropDeliveryChange } from '../../stock/businessLogic/stock.business';
import { CertifiedDocument } from '../certificate-deposit.repository';

/** Deposit certificate rules (KAN-73) as pure functions. */

export const documentNumberOf = (value: string) => value.trim();

/** Each transport document once per certificate. */
export function assertUniqueRows(numbers: string[]): void {
  const repeated = [...new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i))];
  if (repeated.length) {
    throw new BusinessException(
      BusinessErrorCode.VALIDATION_ERROR,
      `La carta de porte ${repeated.join(', ')} está más de una vez en el certificado`,
      HttpStatus.BAD_REQUEST,
      { documentNumbers: repeated },
    );
  }
}

/**
 * Every row is a transport document of the account (user's decision: the documents are loaded
 * before the certificate, so the delivered grain is complete). Returns them by number.
 */
export function matchDocuments(numbers: string[], documents: CertifiedDocument[]): Map<string, CertifiedDocument> {
  const byNumber = new Map(documents.map((d) => [d.documentNumber, d]));
  const missing = numbers.filter((n) => !byNumber.has(n));
  if (missing.length) {
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      `No existen en la cuenta las cartas de porte ${missing.join(', ')}: cargalas antes del certificado`,
      HttpStatus.BAD_REQUEST,
      { documentNumbers: missing },
    );
  }
  return byNumber;
}

/** The matched document of a row (matchDocuments already checked that every row has one). */
export function documentFor(byNumber: Map<string, CertifiedDocument>, documentNumber: string): CertifiedDocument {
  const found = byNumber.get(documentNumberOf(documentNumber));
  if (!found) throw new Error(`Transport document ${documentNumber} was not matched`);
  return found;
}

/**
 * The delivered grain of the rows: each row's kg go to its document's campaign + zafra + crop. Only
 * what its contract still had pending (`pendingByContract`: kg − already delivered) leaves the
 * committed amount, shared in row order among the rows of the same contract: grain delivered above
 * it, or by a document without a contract, does not release other contracts' commitment.
 */
export function deliveries(
  rows: { documentNumber: string; netKg: number }[],
  byNumber: Map<string, CertifiedDocument>,
  pendingByContract: Map<string, Prisma.Decimal>,
): CropDeliveryChange[] {
  const pending = new Map(pendingByContract);
  return rows.map((row) => {
    const { exitField, contractId } = documentFor(byNumber, row.documentNumber);
    const kg = new Prisma.Decimal(row.netKg);
    const left = (contractId && pending.get(contractId)) || new Prisma.Decimal(0);
    const releaseKg = Prisma.Decimal.max(0, Prisma.Decimal.min(kg, left));
    if (contractId) pending.set(contractId, left.minus(releaseKg));
    return { campaignId: exitField.campaignId, zafra: exitField.zafra, cropId: exitField.cropId, deltaKg: kg, releaseKg };
  });
}

/** The contracts of the certified documents, once each. */
export const contractIdsOf = (documents: CertifiedDocument[]): string[] =>
  [...new Set(documents.map((d) => d.contractId).filter((id): id is string => !!id))].sort();
