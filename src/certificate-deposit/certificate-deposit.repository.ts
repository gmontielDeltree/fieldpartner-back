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
        exitField: { select: { campaignId: true, zafra: true, cropId: true } },
      },
    });
  }

  async campaignExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.campaign.count({ where: { id, accountId } })) > 0;
  }
}
