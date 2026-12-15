import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CERTIFICATE_DEPOSIT_SELECT, CertificateDepositRow } from './dto/certificate-deposit.dto';
import { CertificateDepositQueryDto } from './dto/certificate-deposit-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** A transport document of a certificate row, with the grain it carried (its field exit). */
export interface CertifiedDocument {
  id: string;
  documentNumber: string;
  contractId: string | null;
  exitField: { campaignId: string; zafra: string; cropId: string };
}

@Injectable()
export class CertificateDepositRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<CertificateDepositQueryDto, 'accountId'>): Promise<CertificateDepositRow[]> {
    return this.prisma.certificateDeposit.findMany({
      where: { accountId, ...(filter.coe && { coe: filter.coe }) },
      select: CERTIFICATE_DEPOSIT_SELECT,
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<CertificateDepositRow | null> {
    return this.prisma.certificateDeposit.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: CERTIFICATE_DEPOSIT_SELECT,
    });
  }

  create(data: Prisma.CertificateDepositUncheckedCreateInput, db: Db): Promise<CertificateDepositRow> {
    return db.certificateDeposit.create({ data, select: CERTIFICATE_DEPOSIT_SELECT });
  }

  /** The account's transport documents with those numbers. */
  documentsByNumber(accountId: string, numbers: string[], db: Db): Promise<CertifiedDocument[]> {
    return db.transportDocument.findMany({
      where: { accountId, documentNumber: { in: numbers } },
      select: {
        id: true,
        documentNumber: true,
        contractId: true,
        exitField: { select: { campaignId: true, zafra: true, cropId: true } },
      },
    });
  }

  /**
   * What each sale contract still has pending (kg − kg already delivered by certificates, ≥ 0),
   * with the contracts locked (`FOR UPDATE`, in id order) so two certificates of the same contract
   * do not both release its pending kg. Read before the new certificate rows are written. A withdrawn
   * contract (`isActive` false) already released what it had pending: 0.
   */
  async lockContractsPending(accountId: string, contractIds: string[], db: Db): Promise<Map<string, Prisma.Decimal>> {
    if (!contractIds.length) return new Map();
    const rows = await db.$queryRaw<{ id: string; kg: Prisma.Decimal; delivered: Prisma.Decimal }[]>`
      SELECT c.id, CASE WHEN c."isActive" THEN c.kg ELSE 0 END AS kg,
             COALESCE((SELECT SUM(r."netKg")
                         FROM certificate_deposit_transports r
                         JOIN transport_documents td ON td.id = r."transportDocumentId"
                        WHERE td."contractId" = c.id), 0) AS delivered
        FROM contract_sale_cereals c
       WHERE c."accountId" = ${accountId} AND c.id IN (${Prisma.join(contractIds)})
       ORDER BY c.id
         FOR UPDATE OF c`;
    return new Map(
      rows.map((r) => [r.id, Prisma.Decimal.max(0, new Prisma.Decimal(r.kg).minus(new Prisma.Decimal(r.delivered)))]),
    );
  }

  async campaignExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.campaign.count({ where: { id, accountId } })) > 0;
  }
}
