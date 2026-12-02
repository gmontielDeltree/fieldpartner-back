import { HttpStatus } from '@nestjs/common';
import { Prisma, TransportDocumentStatus } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/** Transport document rules (KAN-73) as pure functions. */

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const round4 = (value: Prisma.Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

export interface TransportWeights {
  grossKg: Prisma.Decimal;
  tareKg: Prisma.Decimal;
  netKg: Prisma.Decimal;
}

/** Net = gross − tare (the screen's formula); a tare above the gross is INVALID_WEIGHT. */
export function transportWeights(grossKg: Prisma.Decimal.Value, tareKg: Prisma.Decimal.Value = 0): TransportWeights {
  const gross = round4(D(grossKg));
  const tare = round4(D(tareKg));
  if (tare.greaterThan(gross)) {
    throw new BusinessException(
      BusinessErrorCode.INVALID_WEIGHT,
      'La tara no puede superar el peso bruto',
      HttpStatus.BAD_REQUEST,
    );
  }
  return { grossKg: gross, tareKg: tare, netKg: gross.minus(tare) };
}

const delivered = (numbers: string[]) =>
  new BusinessException(
    BusinessErrorCode.TRANSPORT_DOCUMENT_DELIVERED,
    numbers.length === 1
      ? `La carta de porte ${numbers[0]} ya está en un certificado de depósito`
      : `Las cartas de porte ${numbers.join(', ')} ya están en un certificado de depósito`,
    HttpStatus.CONFLICT,
    { documentNumbers: numbers },
  );

/** A DELIVERED document is in a deposit certificate: no more edits. */
export function assertEditable(row: { documentNumber: string; status: TransportDocumentStatus }): void {
  if (row.status === TransportDocumentStatus.DELIVERED) throw delivered([row.documentNumber]);
}

/**
 * The documents a certificate includes: all of them of the account (else INVALID_REFERENCE with
 * the missing ids) and none delivered yet (else 409 with their numbers). Nothing is written.
 */
export function assertDeliverable(
  ids: string[],
  rows: { id: string; documentNumber: string; status: TransportDocumentStatus }[],
): void {
  const found = new Set(rows.map((r) => r.id));
  const missing = [...new Set(ids)].filter((id) => !found.has(id));
  if (missing.length) {
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      'Alguna carta de porte no existe en la cuenta',
      HttpStatus.BAD_REQUEST,
      { ids: missing },
    );
  }
  const already = rows.filter((r) => r.status === TransportDocumentStatus.DELIVERED).map((r) => r.documentNumber);
  if (already.length) throw delivered(already);
}
