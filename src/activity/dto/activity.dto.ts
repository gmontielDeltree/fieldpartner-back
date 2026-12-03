import { Prisma } from '@prisma/client';
import { Plain, plain } from './plain';

const ORDER = { orderBy: { position: 'asc' } } as const;

/** The execution of a labor (KAN-76 phase 3): what was actually done. */
export const EXECUTION_SELECT = {
  id: true,
  date: true,
  startTime: true,
  endTime: true,
  hectares: true,
  contractorId: true,
  engineerId: true,
  comment: true,
  temperatureMin: true,
  temperatureMax: true,
  humidityMin: true,
  humidityMax: true,
  windMin: true,
  windMax: true,
  harvestYield: true,
  harvestMoisture: true,
  harvestKg: true,
  harvestDepositId: true,
  totalCost: true,
  quick: true,
  createdAt: true,
  supplies: {
    select: {
      id: true,
      inputId: true,
      dosePerHa: true,
      totalQuantity: true,
      unitPrice: true,
      totalCost: true,
      depositId: true,
      location: true,
      lotNumber: true,
      stockAmount: true,
    },
    ...ORDER,
  },
  services: {
    select: {
      id: true,
      laborServiceId: true,
      description: true,
      contractorId: true,
      units: true,
      unitPrice: true,
      totalCost: true,
      comment: true,
    },
    ...ORDER,
  },
  vehicles: { select: { id: true, vehicleId: true, hours: true }, ...ORDER },
} as const satisfies Prisma.ActivityExecutionSelect;

/** Controlled response shape for activities. */
export const ACTIVITY_SELECT = {
  id: true,
  accountId: true,
  cycleId: true,
  cycle: { select: { campaignId: true, zafra: true, lotId: true, cropId: true, lot: { select: { fieldId: true } } } },
  type: true,
  status: true,
  inPlan: true,
  date: true,
  hectares: true,
  contractorId: true,
  engineerId: true,
  comment: true,
  estimatedYield: true,
  estimatedYieldTotal: true,
  estimatedHarvestPrice: true,
  fertilization: true,
  phytosanitary: true,
  temperatureMin: true,
  temperatureMax: true,
  humidityMin: true,
  humidityMax: true,
  windMin: true,
  windMax: true,
  totalCost: true,
  /** SCHEDULED: the withdrawal order that reserves the supplies. */
  withdrawalOrder: { select: { id: true, orderNumber: true, state: true } },
  /** Its printed work order (once numbered, reprints keep the number). */
  workOrderNumber: true,
  workOrderIssuedAt: true,
  createdAt: true,
  updatedAt: true,
  sowing: {
    select: {
      seedWeight1000: true,
      targetDensity: true,
      totalSeeds: true,
      rowSpacing: true,
      sowingType: true,
      depth: true,
      inoculantBrand: true,
      inoculantFormulation: true,
    },
  },
  supplies: {
    select: {
      id: true,
      inputId: true,
      dosePerHa: true,
      totalQuantity: true,
      hectares: true,
      unitPrice: true,
      totalCost: true,
      depositId: true,
      location: true,
      lotNumber: true,
    },
    ...ORDER,
  },
  services: {
    select: {
      id: true,
      laborServiceId: true,
      description: true,
      contractorId: true,
      units: true,
      unitPrice: true,
      totalCost: true,
      comment: true,
    },
    ...ORDER,
  },
  vehicles: { select: { id: true, vehicleId: true, hours: true }, ...ORDER },
  /** EXECUTED: its execution. */
  execution: { select: EXECUTION_SELECT },
} as const satisfies Prisma.ActivitySelect;

export type ActivityRow = Prisma.ActivityGetPayload<{ select: typeof ACTIVITY_SELECT }>;

type Lines = 'cycle' | 'sowing' | 'supplies' | 'services' | 'vehicles' | 'withdrawalOrder' | 'execution' | 'createdAt' | 'updatedAt';

type ExecutionRow = NonNullable<ActivityRow['execution']>;

/** `date` as `YYYY-MM-DD`; start, end and creation as timestamps. */
export type ExecutionDto = Plain<Omit<ExecutionRow, 'supplies' | 'services' | 'vehicles' | 'startTime' | 'endTime' | 'createdAt'>> & {
  startTime: Date | null;
  endTime: Date | null;
  createdAt: Date;
  supplies: Plain<ExecutionRow['supplies'][number]>[];
  services: Plain<ExecutionRow['services'][number]>[];
  vehicles: Plain<ExecutionRow['vehicles'][number]>[];
};

export const toExecutionDto = ({ supplies, services, vehicles, startTime, endTime, createdAt, ...row }: ExecutionRow): ExecutionDto => ({
  ...plain(row),
  startTime,
  endTime,
  createdAt,
  supplies: supplies.map((l) => plain(l)),
  services: services.map((l) => plain(l)),
  vehicles: vehicles.map((l) => plain(l)),
});

export type ActivityDto = Plain<Omit<ActivityRow, Lines>> & {
  /** The cycle's keys (the screens filter by them). */
  campaignId: string;
  zafra: string;
  lotId: string;
  fieldId: string;
  cropId: string | null;
  withdrawalOrder: ActivityRow['withdrawalOrder'];
  createdAt: Date;
  updatedAt: Date;
  sowing: Plain<NonNullable<ActivityRow['sowing']>> | null;
  supplies: Plain<ActivityRow['supplies'][number]>[];
  services: Plain<ActivityRow['services'][number]>[];
  vehicles: Plain<ActivityRow['vehicles'][number]>[];
  execution: ExecutionDto | null;
};

export const toActivityDto = ({ cycle, sowing, supplies, services, vehicles, withdrawalOrder, execution, createdAt, updatedAt, ...row }: ActivityRow): ActivityDto => ({
  ...plain(row, ['workOrderIssuedAt']),
  campaignId: cycle.campaignId,
  zafra: cycle.zafra,
  lotId: cycle.lotId,
  fieldId: cycle.lot.fieldId,
  cropId: cycle.cropId,
  withdrawalOrder,
  createdAt,
  updatedAt,
  sowing: sowing ? plain(sowing) : null,
  supplies: supplies.map((l) => plain(l)),
  services: services.map((l) => plain(l)),
  vehicles: vehicles.map((l) => plain(l)),
  execution: execution ? toExecutionDto(execution) : null,
});
