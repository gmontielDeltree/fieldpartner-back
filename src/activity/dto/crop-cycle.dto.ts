import { CurrencyOperation, Prisma } from '@prisma/client';
import { plain } from './plain';

/** Controlled response shape for crop-cycles. */
export const CROP_CYCLE_SELECT = {
  id: true,
  accountId: true,
  campaignId: true,
  zafra: true,
  lotId: true,
  lot: { select: { fieldId: true, name: true } },
  cropId: true,
  startDate: true,
  endDate: true,
  historicalYield: true,
  alternativeCurrency: true,
  alternativeRate: true,
  alternativeOperation: true,
  futurePrice: true,
  isValued: true,
  createdAt: true,
  updatedAt: true,
  supplyPrices: { select: { inputId: true, unitPrice: true }, orderBy: { inputId: 'asc' } },
  servicePrices: { select: { laborServiceId: true, unitPrice: true }, orderBy: { laborServiceId: 'asc' } },
  /** The labors of the annual plan (those added in the lot agenda are not). */
  activities: { where: { inPlan: true }, select: { id: true }, orderBy: { date: 'asc' } },
} as const satisfies Prisma.CropCycleSelect;

export type CropCycleRow = Prisma.CropCycleGetPayload<{ select: typeof CROP_CYCLE_SELECT }>;

export interface CropCycleDto {
  id: string;
  accountId: string;
  campaignId: string;
  zafra: string;
  lotId: string;
  /** The lot's field (the screens group cycles by field). */
  fieldId: string;
  lotName: string;
  cropId: string | null;
  /** `YYYY-MM-DD`. */
  startDate: string | null;
  endDate: string | null;
  historicalYield: number | null;
  alternativeCurrency: string | null;
  alternativeRate: number | null;
  alternativeOperation: CurrencyOperation | null;
  futurePrice: number | null;
  isValued: boolean;
  supplyPrices: { inputId: string; unitPrice: number }[];
  servicePrices: { laborServiceId: string; unitPrice: number }[];
  /** Its labors, by date. */
  activityIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export const toCropCycleDto = ({ lot, activities, supplyPrices, servicePrices, ...row }: CropCycleRow): CropCycleDto => ({
  ...plain(row, ['createdAt', 'updatedAt']),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  fieldId: lot.fieldId,
  lotName: lot.name,
  supplyPrices: supplyPrices.map((p) => plain(p)),
  servicePrices: servicePrices.map((p) => plain(p)),
  activityIds: activities.map((a) => a.id),
});
