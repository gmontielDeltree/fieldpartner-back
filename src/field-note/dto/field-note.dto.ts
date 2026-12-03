import { FieldNoteFileKind, Prisma } from '@prisma/client';

const ORDER = { orderBy: { position: 'asc' } } as const;

/** Controlled response shape (the point's location is read apart, with raw SQL). */
export const FIELD_NOTE_SELECT = {
  id: true,
  accountId: true,
  lotId: true,
  lot: { select: { fieldId: true } },
  campaignId: true,
  date: true,
  name: true,
  nextVisit: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
  points: {
    select: {
      id: true,
      position: true,
      name: true,
      notes: true,
      details: { select: { name: true, value: true }, ...ORDER },
      files: { select: { kind: true, fileName: true, originalName: true }, ...ORDER },
    },
    ...ORDER,
  },
} as const satisfies Prisma.FieldNoteSelect;

export type FieldNoteRow = Prisma.FieldNoteGetPayload<{ select: typeof FIELD_NOTE_SELECT }>;

/** WGS84 position of each point, by point id. */
export type PointLocations = Map<string, { longitude: number; latitude: number }>;

export interface FieldNotePointView {
  id: string;
  position: number;
  name: string | null;
  longitude: number | null;
  latitude: number | null;
  notes: string | null;
  details: { name: string; value: string | null }[];
  files: { kind: FieldNoteFileKind; fileName: string; originalName: string | null }[];
}

export interface FieldNoteDto {
  id: string;
  accountId: string;
  lotId: string;
  fieldId: string;
  campaignId: string | null;
  /** `YYYY-MM-DD`. */
  date: string;
  name: string;
  nextVisit: string | null;
  userId: string | null;
  createdAt: Date;
  updatedAt: Date;
  points: FieldNotePointView[];
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const toFieldNoteDto = ({ lot, date, nextVisit, points, ...row }: FieldNoteRow, locations: PointLocations): FieldNoteDto => ({
  ...row,
  fieldId: lot.fieldId,
  date: day(date) as string,
  nextVisit: day(nextVisit),
  points: points.map((p) => ({
    ...p,
    longitude: locations.get(p.id)?.longitude ?? null,
    latitude: locations.get(p.id)?.latitude ?? null,
  })),
});
