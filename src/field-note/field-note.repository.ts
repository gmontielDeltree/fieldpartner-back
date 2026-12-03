import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FieldNotePointDto, FieldNoteQueryDto } from './dto/field-note-input.dto';
import { FIELD_NOTE_SELECT, FieldNoteRow, PointLocations } from './dto/field-note.dto';

type Db = Prisma.TransactionClient | PrismaService;

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * Field tours (KAN-76 phase 4). The point's location is PostGIS (`geometry(Point,4326)`): Prisma cannot
 * read or write it, so the points are inserted and their coordinates read with raw SQL (parameters only).
 */
@Injectable()
export class FieldNoteRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<FieldNoteQueryDto, 'accountId'>): Promise<FieldNoteRow[]> {
    return this.prisma.fieldNote.findMany({
      where: {
        accountId,
        ...(filter.lotId && { lotId: filter.lotId }),
        ...(filter.fieldId && { lot: { fieldId: filter.fieldId } }),
        ...(filter.campaignId && { campaignId: filter.campaignId }),
        ...((filter.from || filter.to) && {
          date: { ...(filter.from && { gte: day(filter.from) }), ...(filter.to && { lte: day(filter.to) }) },
        }),
      },
      select: FIELD_NOTE_SELECT,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<FieldNoteRow | null> {
    return db.fieldNote.findFirst({ where: { id, ...(accountId && { accountId }) }, select: FIELD_NOTE_SELECT });
  }

  /** Longitude / latitude of the points. */
  async locationsOf(pointIds: string[], db: Db = this.prisma): Promise<PointLocations> {
    if (!pointIds.length) return new Map();
    const rows = await db.$queryRaw<{ id: string; longitude: number; latitude: number }[]>`
      SELECT id, ST_X(location) AS longitude, ST_Y(location) AS latitude
      FROM field_note_points
      WHERE id IN (${Prisma.join(pointIds)})`;
    return new Map(rows.map((r) => [r.id, { longitude: Number(r.longitude), latitude: Number(r.latitude) }]));
  }

  /** The tour under `FOR UPDATE` (two saves of the same tour go one after the other). */
  async lock(id: string, accountId: string | undefined, db: Db): Promise<{ id: string; accountId: string; campaignId: string | null } | null> {
    const rows = await db.$queryRaw<{ id: string; accountId: string; campaignId: string | null }[]>`
      SELECT id, "accountId", "campaignId" FROM field_notes
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  create(data: Prisma.FieldNoteUncheckedCreateInput, db: Db): Promise<{ id: string }> {
    return db.fieldNote.create({ data, select: { id: true } });
  }

  async update(id: string, data: Prisma.FieldNoteUncheckedUpdateInput, db: Db): Promise<void> {
    await db.fieldNote.update({ where: { id }, data, select: { id: true } });
  }

  /** Inserts the points in order (location as a PostGIS point), with their details and files. */
  async insertPoints(noteId: string, points: FieldNotePointDto[], db: Db): Promise<void> {
    for (const [position, p] of points.entries()) {
      const id = randomUUID();
      await db.$executeRaw`
        INSERT INTO field_note_points (id, "noteId", position, name, location, notes)
        VALUES (${id}, ${noteId}, ${position}, ${p.name?.trim() || null},
                ST_SetSRID(ST_MakePoint(${p.longitude}, ${p.latitude}), 4326), ${p.notes?.trim() || null})`;
      if (p.details?.length) {
        await db.fieldNotePointDetail.createMany({
          data: p.details.map((d, i) => ({ pointId: id, position: i, name: d.name.trim(), value: d.value?.trim() || null })),
        });
      }
      if (p.files?.length) {
        await db.fieldNotePointFile.createMany({
          data: p.files.map((f, i) => ({ pointId: id, position: i, kind: f.kind, fileName: f.fileName.trim(), originalName: f.originalName?.trim() || null })),
        });
      }
    }
  }

  /** Details and files go in cascade. */
  async deletePoints(noteId: string, db: Db): Promise<void> {
    await db.fieldNotePoint.deleteMany({ where: { noteId } });
  }

  async delete(id: string, db: Db): Promise<void> {
    await db.fieldNote.delete({ where: { id } });
  }
}
