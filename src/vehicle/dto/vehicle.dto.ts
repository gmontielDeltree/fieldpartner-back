import { Prisma } from '@prisma/client';

/** Controlled response shape for vehicles (with maintenances and specifications). */
export const VEHICLE_SELECT = {
  id: true,
  accountId: true,
  vehicleType: true,
  make: true,
  model: true,
  modelYear: true,
  patent: true,
  tara: true,
  net: true,
  gross: true,
  chassisNumber: true,
  fuelType: true,
  fuelCapacity: true,
  connectivity: true,
  owner: true,
  lastMaintenance: true,
  insurer: true,
  coverageType: true,
  policyNumber: true,
  insuranceStartDate: true,
  insuranceDueDate: true,
  location: true,
  insurancePolicyFile: true,
  photoFile: true,
  documentFile: true,
  createdAt: true,
  updatedAt: true,
  maintenances: {
    select: {
      id: true,
      date: true,
      km: true,
      description: true,
      observation: true,
      nextMaintenanceDate: true,
      done: true,
    },
    orderBy: { date: 'asc' },
  },
  specifications: {
    select: { id: true, name: true, description: true },
    orderBy: { name: 'asc' },
  },
} as const;

export type VehicleDto = Prisma.VehicleGetPayload<{ select: typeof VEHICLE_SELECT }>;
