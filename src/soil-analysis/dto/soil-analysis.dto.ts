import { Prisma } from '@prisma/client';

/** Controlled response shape for soil analyses. */
export const SOIL_ANALYSIS_SELECT = {
  id: true,
  accountId: true,
  lotId: true,
  lot: { select: { fieldId: true } },
  campaignId: true,
  date: true,
  laboratoryId: true,
  labReference: true,
  technicalManager: true,
  registrationNumber: true,
  characterization1: true,
  characterization2: true,
  depth: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
  values: { select: { variable: true, value: true }, orderBy: { variable: 'asc' } },
  files: { select: { fileName: true, originalName: true }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.SoilAnalysisSelect;

export type SoilAnalysisRow = Prisma.SoilAnalysisGetPayload<{ select: typeof SOIL_ANALYSIS_SELECT }>;

export interface SoilAnalysisDto extends Omit<SoilAnalysisRow, 'lot' | 'date' | 'depth' | 'values'> {
  fieldId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  depth: number | null;
  values: { variable: string; value: number }[];
}

export const toSoilAnalysisDto = ({ lot, date, depth, values, ...row }: SoilAnalysisRow): SoilAnalysisDto => ({
  ...row,
  fieldId: lot.fieldId,
  date: date.toISOString().slice(0, 10),
  depth: depth === null ? null : depth.toNumber(),
  values: values.map((v) => ({ variable: v.variable, value: v.value.toNumber() })),
});
