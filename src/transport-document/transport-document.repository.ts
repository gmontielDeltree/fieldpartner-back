import { Injectable } from '@nestjs/common';
import { Prisma, TransportDocumentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TRANSPORT_DOCUMENT_SELECT, TransportDocumentRow } from './dto/transport-document.dto';
import { TransportDocumentQueryDto } from './dto/transport-document-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** What an edit or a delivery needs, read under lock. */
export interface LockedTransportDocument {
  id: string;
  accountId: string;
  documentNumber: string;
  status: TransportDocumentStatus;
  grossKg: Prisma.Decimal;
  tareKg: Prisma.Decimal;
}

@Injectable()
export class TransportDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ─────────────────────────────────────────────────────────────────

  findAll(accountId: string, filter: Omit<TransportDocumentQueryDto, 'accountId'>): Promise<TransportDocumentRow[]> {
    return this.prisma.transportDocument.findMany({
      where: {
        accountId,
        ...(filter.documentNumber && { documentNumber: filter.documentNumber }),
        ...(filter.contractId && { contractId: filter.contractId }),
      },
      select: TRANSPORT_DOCUMENT_SELECT,
      orderBy: [{ issueDate: 'desc' }, { documentNumber: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<TransportDocumentRow | null> {
    return this.prisma.transportDocument.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: TRANSPORT_DOCUMENT_SELECT,
    });
  }

  /** The document under `FOR UPDATE`: an edit and a certificate of it go one after the other. */
  async lock(id: string, accountId: string | undefined, db: Db): Promise<LockedTransportDocument | null> {
    const rows = await db.$queryRaw<LockedTransportDocument[]>`
      SELECT id, "accountId", "documentNumber", status, "grossKg", "tareKg"
      FROM transport_documents
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  /** Several documents of the account under `FOR UPDATE`, always in id order (no deadlocks). */
  lockMany(accountId: string, ids: string[], db: Db): Promise<LockedTransportDocument[]> {
    return db.$queryRaw<LockedTransportDocument[]>`
      SELECT id, "accountId", "documentNumber", status, "grossKg", "tareKg"
      FROM transport_documents
      WHERE "accountId" = ${accountId} AND id IN (${Prisma.join(ids)})
      ORDER BY id
      FOR UPDATE`;
  }

  // ── Writes (inside the business transaction) ──────────────────────────────

  create(data: Prisma.TransportDocumentUncheckedCreateInput, db: Db): Promise<TransportDocumentRow> {
    return db.transportDocument.create({ data, select: TRANSPORT_DOCUMENT_SELECT });
  }

  update(id: string, data: Prisma.TransportDocumentUncheckedUpdateInput, db: Db): Promise<TransportDocumentRow> {
    return db.transportDocument.update({ where: { id }, data, select: TRANSPORT_DOCUMENT_SELECT });
  }

  async markDelivered(ids: string[], db: Db): Promise<void> {
    await db.transportDocument.updateMany({
      where: { id: { in: ids } },
      data: { status: TransportDocumentStatus.DELIVERED },
    });
  }

  findMany(ids: string[], db: Db): Promise<TransportDocumentRow[]> {
    return db.transportDocument.findMany({
      where: { id: { in: ids } },
      select: TRANSPORT_DOCUMENT_SELECT,
      orderBy: { documentNumber: 'asc' },
    });
  }

  // ── References (validated against the account) ────────────────────────────

  async companyExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.company.count({ where: { id, accountId } })) > 0;
  }

  async exitFieldExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.exitField.count({ where: { id, accountId } })) > 0;
  }

  async contractExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.contractSaleCereal.count({ where: { id, accountId } })) > 0;
  }

  vehiclesOf(accountId: string, ids: string[], db: Db) {
    return db.vehicle.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  async entityCategoryExists(code: string, db: Db): Promise<boolean> {
    return (await db.entityCategory.count({ where: { code } })) > 0;
  }
}
