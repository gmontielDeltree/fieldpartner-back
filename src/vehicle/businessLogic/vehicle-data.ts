import { Prisma } from '@prisma/client';
import {
  CreateVehicleDto,
  VehicleFileDto,
  VehicleMaintenanceInputDto,
  VehicleSpecificationInputDto,
} from '../dto/create-vehicle.dto';
import { UpdateVehicleDto } from '../dto/update-vehicle.dto';

/** `YYYY-MM-DD` → Date for a DATE column; `null` clears it, `undefined` leaves it alone. */
export function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === null) return null;
  if (value === undefined) return undefined;
  return new Date(`${value}T00:00:00.000Z`);
}

/** A JSON column: `null` has to be the explicit DB null for Prisma. */
const toJson = (file: VehicleFileDto | null | undefined) =>
  file === null ? Prisma.DbNull : file === undefined ? undefined : { originalName: file.originalName, uniqueName: file.uniqueName };

/** The vehicle's own columns (no account, no child rows). */
export function vehicleColumns(dto: CreateVehicleDto | UpdateVehicleDto) {
  const plain = { ...dto };
  delete plain.maintenances;
  delete plain.specifications;
  const {
    lastMaintenance,
    insuranceStartDate,
    insuranceDueDate,
    insurancePolicyFile,
    photoFile,
    documentFile,
    ...columns
  } = plain;
  return {
    ...columns,
    lastMaintenance: toDate(lastMaintenance),
    insuranceStartDate: toDate(insuranceStartDate),
    insuranceDueDate: toDate(insuranceDueDate),
    insurancePolicyFile: toJson(insurancePolicyFile),
    photoFile: toJson(photoFile),
    documentFile: toJson(documentFile),
  };
}

export const maintenanceRows = (rows: VehicleMaintenanceInputDto[]) =>
  rows.map((row) => ({
    date: toDate(row.date) ?? null,
    km: row.km ?? null,
    description: row.description ?? null,
    observation: row.observation ?? null,
    nextMaintenanceDate: toDate(row.nextMaintenanceDate) ?? null,
    done: row.done ?? false,
  }));

export const specificationRows = (rows: VehicleSpecificationInputDto[]) =>
  rows.map((row) => ({ name: row.name, description: row.description ?? null }));
