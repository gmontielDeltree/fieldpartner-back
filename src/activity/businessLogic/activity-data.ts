import { Prisma } from '@prisma/client';
import { ActivitySowingDto, ActivitySupplyDto, ActivityServiceDto, ActivityVehicleDto, UpdateActivityDto } from '../dto/activity-input.dto';
import { ActivityDto } from '../dto/activity.dto';
import { ExecutionSupplyDto } from '../dto/execute-activity.dto';
import { activityTotal, serviceCost, supplyAmounts } from './activity.rules';

/** Builds the Prisma data of a labor (header, sowing and lines) from a body or a stored labor. */

const text = (value?: string | null) => (value ?? '').trim() || null;
export const day = (value?: string | null) => (value ? new Date(`${value}T00:00:00.000Z`) : null);

const HEADER_NUMBERS = [
  'hectares',
  'estimatedYield',
  'estimatedYieldTotal',
  'estimatedHarvestPrice',
  'temperatureMin',
  'temperatureMax',
  'humidityMin',
  'humidityMax',
  'windMin',
  'windMax',
] as const;

/** Header columns that come (lines and sowing apart). */
export function headerOf(dto: UpdateActivityDto): Prisma.ActivityUncheckedUpdateInput {
  const data: Prisma.ActivityUncheckedUpdateInput = {};
  if (dto.type !== undefined) data.type = dto.type;
  if (dto.date !== undefined) data.date = day(dto.date) as Date;
  for (const key of HEADER_NUMBERS) if (dto[key] !== undefined) data[key] = dto[key];
  for (const key of ['contractorId', 'engineerId', 'comment'] as const) if (dto[key] !== undefined) data[key] = text(dto[key]);
  for (const key of ['fertilization', 'phytosanitary'] as const) if (dto[key] !== undefined) data[key] = dto[key];
  return data;
}

export const sowingRow = (s: ActivitySowingDto) => ({
  seedWeight1000: s.seedWeight1000 ?? null,
  targetDensity: s.targetDensity ?? null,
  totalSeeds: s.totalSeeds ?? null,
  rowSpacing: s.rowSpacing ?? null,
  sowingType: text(s.sowingType),
  depth: s.depth ?? null,
  inoculantBrand: text(s.inoculantBrand),
  inoculantFormulation: text(s.inoculantFormulation),
});

export const supplyRow = (l: ActivitySupplyDto, position: number, activityHectares: Prisma.Decimal.Value | null | undefined) => ({
  position,
  inputId: l.inputId,
  dosePerHa: l.dosePerHa,
  hectares: l.hectares ?? null,
  unitPrice: l.unitPrice ?? null,
  depositId: text(l.depositId),
  location: text(l.location),
  lotNumber: text(l.lotNumber),
  ...supplyAmounts(l, activityHectares),
});

export const serviceRow = (l: ActivityServiceDto, position: number) => ({
  position,
  laborServiceId: text(l.laborServiceId),
  description: text(l.description),
  contractorId: text(l.contractorId),
  units: l.units,
  unitPrice: l.unitPrice,
  totalCost: serviceCost(l),
  comment: text(l.comment),
});

export const vehicleRow = (l: ActivityVehicleDto, position: number) => ({ position, vehicleId: l.vehicleId, hours: l.hours ?? null });

/** A supply of an execution (without `stockAmount`, which depends on the order's withdrawals). */
export const executionSupplyRow = (l: ExecutionSupplyDto, position: number, hectares: Prisma.Decimal.Value | null | undefined) => ({
  position,
  inputId: l.inputId,
  dosePerHa: l.dosePerHa,
  unitPrice: l.unitPrice ?? null,
  depositId: l.depositId.trim(),
  location: text(l.location),
  lotNumber: text(l.lotNumber),
  ...supplyAmounts(l, hectares),
});

/** Total of the lines that will be stored. */
export const totalOf = (rows: { totalCost: Prisma.Decimal }[]) => activityTotal(rows.map((r) => r.totalCost));

/**
 * A stored labor as a body, to copy it to another cycle (as PLANNED). `scale` multiplies hectares,
 * supply totals and service units (copying a lot's plan to a bigger or smaller lot).
 */
export function copyBody(a: ActivityDto, scale = 1, hectares?: number) {
  const times = (v: number | null) => (v === null ? null : v * scale);
  return {
    type: a.type,
    date: a.date,
    hectares: hectares ?? times(a.hectares),
    contractorId: a.contractorId,
    engineerId: a.engineerId,
    comment: a.comment,
    estimatedYield: a.estimatedYield,
    estimatedYieldTotal: times(a.estimatedYieldTotal),
    estimatedHarvestPrice: a.estimatedHarvestPrice,
    fertilization: a.fertilization,
    phytosanitary: a.phytosanitary,
    temperatureMin: a.temperatureMin,
    temperatureMax: a.temperatureMax,
    humidityMin: a.humidityMin,
    humidityMax: a.humidityMax,
    windMin: a.windMin,
    windMax: a.windMax,
    sowing: a.sowing,
    supplies: a.supplies.map((l) => ({ ...l, totalQuantity: l.totalQuantity * scale, hectares: times(l.hectares) })),
    services: a.services.map((l) => ({ ...l, units: l.units * scale })),
    vehicles: a.vehicles.map((l) => ({ vehicleId: l.vehicleId })),
  };
}

/** Nested create data of a labor (PLANNED) in a cycle. */
export function createData(accountId: string, cycleId: string, dto: ReturnType<typeof copyBody> | (UpdateActivityDto & { type: NonNullable<UpdateActivityDto['type']>; date: string })) {
  const supplies = (dto.supplies ?? []).map((l, i) => supplyRow(l as ActivitySupplyDto, i, dto.hectares));
  const services = (dto.services ?? []).map((l, i) => serviceRow(l as ActivityServiceDto, i));
  return {
    ...(headerOf(dto as UpdateActivityDto) as Prisma.ActivityUncheckedCreateInput),
    accountId,
    cycleId,
    type: dto.type,
    date: day(dto.date) as Date,
    totalCost: totalOf([...supplies, ...services]),
    ...(dto.type === 'SOWING' && dto.sowing && { sowing: { create: sowingRow(dto.sowing as ActivitySowingDto) } }),
    supplies: { create: supplies },
    services: { create: services },
    vehicles: { create: (dto.vehicles ?? []).map((l, i) => vehicleRow(l as ActivityVehicleDto, i)) },
  } satisfies Prisma.ActivityUncheckedCreateInput;
}
