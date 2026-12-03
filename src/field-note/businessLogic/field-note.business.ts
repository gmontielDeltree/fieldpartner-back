import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LotRecordRepository } from '../../common/lot-record/lot-record.repository';
import { assertCampaignOpen, assertLotAndCampaign } from '../../common/lot-record/lot-record.rules';
import { FieldNoteRepository } from '../field-note.repository';
import { CreateFieldNoteDto, UpdateFieldNoteDto } from '../dto/field-note-input.dto';
import { FieldNoteRow, PointLocations } from '../dto/field-note.dto';

const WHAT = 'sus recorridas';
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * Field tours of a lot (KAN-76 phase 4). Each write is one transaction: the tour locked (`FOR UPDATE`),
 * lot and campaign of the account, the campaign open (also the one it had), and the points replaced
 * whole when they come (PostGIS points with raw SQL, details and files).
 */
@Injectable()
export class FieldNoteBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notes: FieldNoteRepository,
    private readonly refs: LotRecordRepository,
  ) {}

  create(accountId: string, userId: string | null, dto: CreateFieldNoteDto): Promise<[FieldNoteRow, PointLocations]> {
    return this.prisma.$transaction(async (tx) => {
      await assertLotAndCampaign(this.refs, tx, accountId, dto, WHAT);
      const { id } = await this.notes.create(
        {
          accountId,
          lotId: dto.lotId,
          campaignId: dto.campaignId || null,
          date: day(dto.date),
          name: dto.name.trim(),
          nextVisit: dto.nextVisit ? day(dto.nextVisit) : null,
          userId,
        },
        tx,
      );
      if (dto.points?.length) await this.notes.insertPoints(id, dto.points, tx);
      return this.read(id, tx);
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's tour is a 404. */
  update(id: string, accountId: string | undefined, dto: UpdateFieldNoteDto): Promise<[FieldNoteRow, PointLocations]> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.notes.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Field note ${id} not found`);
      if (before.campaignId) assertCampaignOpen(await this.refs.campaignById(before.campaignId, tx), WHAT);
      await assertLotAndCampaign(this.refs, tx, before.accountId, dto, WHAT);
      await this.notes.update(
        id,
        {
          ...(dto.lotId !== undefined && { lotId: dto.lotId }),
          ...(dto.campaignId !== undefined && { campaignId: dto.campaignId || null }),
          ...(dto.date !== undefined && { date: day(dto.date) }),
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.nextVisit !== undefined && { nextVisit: dto.nextVisit ? day(dto.nextVisit) : null }),
        },
        tx,
      );
      if (dto.points) {
        await this.notes.deletePoints(id, tx);
        await this.notes.insertPoints(id, dto.points, tx);
      }
      return this.read(id, tx);
    });
  }

  /** Deletes the tour with its points, details and files (the files stay in the images API). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.notes.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Field note ${id} not found`);
      if (before.campaignId) assertCampaignOpen(await this.refs.campaignById(before.campaignId, tx), WHAT);
      await this.notes.delete(id, tx);
    });
  }

  private async read(id: string, tx: Prisma.TransactionClient): Promise<[FieldNoteRow, PointLocations]> {
    const row = (await this.notes.findOne(id, undefined, tx)) as FieldNoteRow;
    return [row, await this.notes.locationsOf(row.points.map((p) => p.id), tx)];
  }
}
