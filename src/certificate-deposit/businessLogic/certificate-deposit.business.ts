import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { StockBusiness } from '../../stock/businessLogic/stock.business';
import { TransportDocumentBusiness } from '../../transport-document/businessLogic/transport-document.business';
import { CertificateDepositRepository } from '../certificate-deposit.repository';
import { CertificateDepositRowDto, CreateCertificateDepositDto } from '../dto/create-certificate-deposit.dto';
import { CertificateDepositRow } from '../dto/certificate-deposit.dto';
import {
  assertUniqueRows,
  contractIdsOf,
  deliveries,
  documentFor,
  documentNumberOf,
  matchDocuments,
} from './certificate-deposit.rules';

const text = (value?: string | null) => (value ?? '').trim();
const ref = (value?: string | null) => text(value) || null;
const day = (value?: string | null) => (value ? new Date(`${value}T00:00:00.000Z`) : null);

const DATE_KEYS = ['issueDate'] as const;
const ROW_NUMBER_KEYS = [
  'mermaScreeningKg',
  'screeningRate',
  'screeningAmount',
  'dryingHumidity',
  'mermaDryingKg',
  'dryingRate',
  'dryingAmount',
] as const;

/** Header columns as they come: texts trimmed (empty → null), amounts and the year as they are. */
const headerOf = (dto: CreateCertificateDepositDto): Omit<Prisma.CertificateDepositUncheckedCreateInput, 'accountId'> => {
  const data: Record<string, unknown> = { coe: text(dto.coe) };
  for (const [key, value] of Object.entries(dto)) {
    if (value === undefined || key === 'coe' || key === 'transports') continue;
    if ((DATE_KEYS as readonly string[]).includes(key)) data[key] = day(value as string | null);
    else if (typeof value === 'string' || value === null) data[key] = typeof value === 'string' ? ref(value) : null;
    else data[key] = value;
  }
  return data as Omit<Prisma.CertificateDepositUncheckedCreateInput, 'accountId'>;
};

const rowOf = (row: CertificateDepositRowDto, transportDocumentId: string) => ({
  transportDocumentId,
  documentDate: day(row.documentDate),
  netKg: row.netKg,
  ...Object.fromEntries(ROW_NUMBER_KEYS.filter((k) => row[k] !== undefined).map((k) => [k, row[k]])),
});

/**
 * Deposit certificates (KAN-73). Creating one is one transaction: the certificate and its rows,
 * the transport documents to DELIVERED (`TransportDocumentBusiness.deliverWithin`: locked, all or
 * none, 409 when one is already delivered) and the rows' kg to the delivered grain of each
 * document's field exit (`StockBusiness.deliverCropWithin`). Only what each document's sale contract
 * still had pending leaves the committed kg (contracts locked after the documents): grain delivered
 * above it, or without a contract, does not eat other contracts' commitment.
 */
@Injectable()
export class CertificateDepositBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly certificates: CertificateDepositRepository,
    private readonly transportDocuments: TransportDocumentBusiness,
    private readonly stock: StockBusiness,
  ) {}

  async create(accountId: string, dto: CreateCertificateDepositDto): Promise<CertificateDepositRow> {
    if (!text(dto.coe)) {
      throw new BusinessException(BusinessErrorCode.VALIDATION_ERROR, 'El COE es obligatorio', HttpStatus.BAD_REQUEST);
    }
    const numbers = dto.transports.map((r) => documentNumberOf(r.documentNumber));
    assertUniqueRows(numbers);

    return this.prisma.$transaction(async (tx) => {
      const campaignId = ref(dto.campaignId);
      if (campaignId && !(await this.certificates.campaignExists(accountId, campaignId, tx))) {
        throw new BusinessException(
          BusinessErrorCode.INVALID_REFERENCE,
          'La campaña indicada no existe en la cuenta',
          HttpStatus.BAD_REQUEST,
        );
      }
      const byNumber = matchDocuments(numbers, await this.certificates.documentsByNumber(accountId, numbers, tx));
      await this.transportDocuments.deliverWithin(
        tx,
        accountId,
        numbers.map((n) => documentFor(byNumber, n).id),
      );
      // Before the new rows exist: what each contract still had pending.
      const pending = await this.certificates.lockContractsPending(accountId, contractIdsOf([...byNumber.values()]), tx);
      const created = await this.certificates.create(
        {
          ...headerOf(dto),
          accountId,
          campaignId,
          transports: {
            create: dto.transports.map((row) => rowOf(row, documentFor(byNumber, row.documentNumber).id)),
          },
        },
        tx,
      );
      await this.stock.deliverCropWithin(tx, accountId, deliveries(dto.transports, byNumber, pending));
      return created;
    });
  }
}
