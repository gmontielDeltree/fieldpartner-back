import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CONTRACT_SALE_CEREAL_SELECT, ContractSaleCerealRow } from './dto/contract-sale-cereal.dto';
import { ContractSaleCerealQueryDto } from './dto/contract-sale-cereal-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** The contract's committed part, read under lock before an edit. */
export interface LockedContract {
  id: string;
  campaignId: string;
  zafra: string;
  cropId: string;
  kg: Prisma.Decimal;
  quintalQuote: Prisma.Decimal | null;
  usdQuote: Prisma.Decimal | null;
  isActive: boolean;
}

@Injectable()
export class ContractSaleCerealRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ─────────────────────────────────────────────────────────────────

  findAll(accountId: string, filter: Omit<ContractSaleCerealQueryDto, 'accountId'>): Promise<ContractSaleCerealRow[]> {
    return this.prisma.contractSaleCereal.findMany({
      where: {
        accountId,
        ...(filter.contractNumber && { contractNumber: filter.contractNumber }),
        ...(filter.campaignId && { campaignId: filter.campaignId }),
      },
      select: CONTRACT_SALE_CEREAL_SELECT,
      orderBy: { contractNumber: 'desc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<ContractSaleCerealRow | null> {
    return db.contractSaleCereal.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: CONTRACT_SALE_CEREAL_SELECT,
    });
  }

  /** The contract under `FOR UPDATE`: two edits of the same contract go one after the other. */
  async lock(id: string, accountId: string | undefined, db: Db): Promise<(LockedContract & { accountId: string }) | null> {
    const rows = await db.$queryRaw<(LockedContract & { accountId: string })[]>`
      SELECT id, "accountId", "campaignId", zafra, "cropId", kg, "quintalQuote", "usdQuote", "isActive"
      FROM contract_sale_cereals
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  deliveryDatesOf(contractId: string, db: Db) {
    return db.contractDeliveryDate.findMany({ where: { contractId }, select: { id: true, kg: true } });
  }

  /** A delivery date of a contract of the account (`accountId` undefined = any account). */
  findDeliveryDate(contractId: string, dateId: string, accountId: string | undefined) {
    return this.prisma.contractDeliveryDate.findFirst({
      where: { id: dateId, contractId, ...(accountId && { contract: { accountId } }) },
      select: { id: true },
    });
  }

  /** Kg delivered per contract: certificate rows of its transport documents (contracts without any are left out). */
  async deliveredKgOf(contractIds: string[], db: Db = this.prisma): Promise<Map<string, number>> {
    if (!contractIds.length) return new Map();
    const rows = await db.$queryRaw<{ contractId: string; kg: Prisma.Decimal }[]>`
      SELECT td."contractId" AS "contractId", SUM(r."netKg") AS kg
      FROM certificate_deposit_transports r
      JOIN transport_documents td ON td.id = r."transportDocumentId"
      WHERE td."contractId" IN (${Prisma.join(contractIds)})
      GROUP BY td."contractId"`;
    return new Map(rows.map((r) => [r.contractId, new Prisma.Decimal(r.kg).toNumber()]));
  }

  // ── Writes (inside the business transaction) ──────────────────────────────

  create(data: Prisma.ContractSaleCerealUncheckedCreateInput, db: Db): Promise<ContractSaleCerealRow> {
    return db.contractSaleCereal.create({ data, select: CONTRACT_SALE_CEREAL_SELECT });
  }

  update(id: string, data: Prisma.ContractSaleCerealUncheckedUpdateInput, db: Db): Promise<ContractSaleCerealRow> {
    return db.contractSaleCereal.update({ where: { id }, data, select: CONTRACT_SALE_CEREAL_SELECT });
  }

  updateDeliveryDate(id: string, data: Prisma.ContractDeliveryDateUncheckedUpdateInput) {
    return this.prisma.contractDeliveryDate.update({
      where: { id },
      data,
      select: { id: true, deliveryDate: true, kg: true, deliveredKg: true, isCompleted: true },
    });
  }

  // ── References (validated against the account) ────────────────────────────

  accountCurrency(accountId: string, db: Db) {
    return db.account.findUnique({ where: { id: accountId }, select: { currency: true } });
  }

  campaignOf(accountId: string, id: string, db: Db) {
    return db.campaign.findFirst({ where: { id, accountId }, select: { id: true, zafras: true } });
  }

  async companyExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.company.count({ where: { id, accountId } })) > 0;
  }

  async cropExists(id: string, db: Db): Promise<boolean> {
    return (await db.crop.count({ where: { id } })) > 0;
  }

  async originDestinationExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.originDestination.count({ where: { id, accountId } })) > 0;
  }

  socialEntitiesOf(accountId: string, ids: string[], db: Db) {
    return db.socialEntity.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }
}
