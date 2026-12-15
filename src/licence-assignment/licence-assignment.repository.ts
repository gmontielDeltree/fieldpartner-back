import { Injectable } from '@nestjs/common';
import { LicenceAssignmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  LICENCE_ASSIGNMENT_SELECT,
  LicenceAssignmentRow,
  LicenseeUsage,
} from './dto/licence-assignment.dto';
import { roundHectares } from './licence-assignment.rules';

type Db = PrismaService | Prisma.TransactionClient;

/** What the seats need from the cooperative: category, limits and its licences (newest first). */
export const LICENSOR_SELECT = {
  id: true,
  category: true,
  status: true,
  denomination: true,
  countryCode: true,
  currency: true,
  maxHectares: true,
  licences: {
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      activeUsersAllowed: true,
      amountLicencesAllowed: true,
      licenceTypeId: true,
      licenceType: { select: { label: true, allowedUsersCount: true } },
    },
    orderBy: { createdAt: 'desc' },
  },
} as const satisfies Prisma.AccountSelect;

export type Licensor = Prisma.AccountGetPayload<{ select: typeof LICENSOR_SELECT }>;

/** Reads of the cooperative's seats (KAN-60). Writes run in `LicenceAssignmentBusiness`. */
@Injectable()
export class LicenceAssignmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLicensor(accountId: string, db: Db = this.prisma): Promise<Licensor | null> {
    return db.account.findUnique({ where: { id: accountId }, select: LICENSOR_SELECT });
  }

  /** The ASSIGNED seats of a cooperative, by seat number. */
  findAssigned(licensorAccountId: string, db: Db = this.prisma): Promise<LicenceAssignmentRow[]> {
    return db.licenceAssignment.findMany({
      where: { licensorAccountId, status: LicenceAssignmentStatus.ASSIGNED },
      select: LICENCE_ASSIGNMENT_SELECT,
      orderBy: { seatNumber: 'asc' },
    });
  }

  findAssignedSeat(
    licensorAccountId: string,
    seatNumber: number,
    db: Db = this.prisma,
  ): Promise<LicenceAssignmentRow | null> {
    return db.licenceAssignment.findFirst({
      where: { licensorAccountId, seatNumber, status: LicenceAssignmentStatus.ASSIGNED },
      select: LICENCE_ASSIGNMENT_SELECT,
    });
  }

  findById(id: string, db: Db = this.prisma): Promise<LicenceAssignmentRow | null> {
    return db.licenceAssignment.findUnique({ where: { id }, select: LICENCE_ASSIGNMENT_SELECT });
  }

  /** Σ hectaresAllowed of the cooperative's ASSIGNED seats, optionally leaving one out (an edit). */
  async assignedHectares(licensorAccountId: string, db: Db = this.prisma, exceptId?: string): Promise<number> {
    const { _sum } = await db.licenceAssignment.aggregate({
      where: {
        licensorAccountId,
        status: LicenceAssignmentStatus.ASSIGNED,
        ...(exceptId && { id: { not: exceptId } }),
      },
      _sum: { hectaresAllowed: true },
    });
    return _sum.hectaresAllowed ?? 0;
  }

  /** Active (not archived) fields of each producer account and their geometric hectares. */
  async usageByAccount(accountIds: string[], db: Db = this.prisma): Promise<Map<string, LicenseeUsage>> {
    if (accountIds.length === 0) return new Map();
    const groups = await db.field.groupBy({
      by: ['accountId'],
      where: { accountId: { in: accountIds }, archivedAt: null },
      _count: { _all: true },
      _sum: { hectares: true },
    });
    return new Map(
      groups.map((group) => [
        group.accountId,
        { fieldsCount: group._count._all, hectaresUsed: roundHectares(group._sum.hectares ?? 0) },
      ]),
    );
  }

  /** Whether a zone / category belongs to the cooperative (KAN-74 catalogs). */
  async catalogBelongs(
    kind: 'zone' | 'category',
    id: string,
    accountId: string,
    db: Db = this.prisma,
  ): Promise<boolean> {
    const where = { id, accountId };
    const found =
      kind === 'zone'
        ? await db.cooperativeZone.findFirst({ where, select: { id: true } })
        : await db.cooperativeCategory.findFirst({ where, select: { id: true } });
    return !!found;
  }

  async userEmailExists(email: string): Promise<boolean> {
    return !!(await this.prisma.user.findUnique({ where: { email }, select: { id: true } }));
  }
}
