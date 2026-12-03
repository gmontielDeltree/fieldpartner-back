import { Injectable } from '@nestjs/common';
import { CampaignState, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

/**
 * References shared by the records of a lot that are not labors (KAN-76 phase 4: field tours and soil
 * analyses): the lot and the campaign, both of the account.
 */
@Injectable()
export class LotRecordRepository {
  /** The lot, if it is of a field of the account. */
  lotOf(accountId: string, id: string, db: Db): Promise<{ id: string; fieldId: string } | null> {
    return db.lot.findFirst({ where: { id, field: { accountId } }, select: { id: true, fieldId: true } });
  }

  campaignOf(accountId: string, id: string, db: Db): Promise<{ id: string; name: string; state: CampaignState } | null> {
    return db.campaign.findFirst({ where: { id, accountId }, select: { id: true, name: true, state: true } });
  }

  /** A campaign by id (the stored one of a record), with its state. */
  campaignById(id: string, db: Db): Promise<{ id: string; name: string; state: CampaignState } | null> {
    return db.campaign.findUnique({ where: { id }, select: { id: true, name: true, state: true } });
  }

  socialEntityOf(accountId: string, id: string, db: Db): Promise<{ id: string } | null> {
    return db.socialEntity.findFirst({ where: { id, accountId }, select: { id: true } });
  }
}
