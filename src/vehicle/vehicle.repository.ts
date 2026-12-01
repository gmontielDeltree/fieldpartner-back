import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VEHICLE_SELECT, VehicleDto } from './dto/vehicle.dto';
import { maintenanceRows, specificationRows, vehicleColumns } from './businessLogic/vehicle-data';

@Injectable()
export class VehicleRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One nested write: the vehicle and its child rows go in together. */
  create(accountId: string, dto: CreateVehicleDto): Promise<VehicleDto> {
    return this.prisma.vehicle.create({
      data: {
        ...vehicleColumns(dto),
        accountId,
        maintenances: { create: maintenanceRows(dto.maintenances ?? []) },
        specifications: { create: specificationRows(dto.specifications ?? []) },
      },
      select: VEHICLE_SELECT,
    });
  }

  findAll(accountId: string): Promise<VehicleDto[]> {
    return this.prisma.vehicle.findMany({
      where: { accountId },
      select: VEHICLE_SELECT,
      orderBy: [{ vehicleType: 'asc' }, { patent: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<VehicleDto | null> {
    return this.prisma.vehicle.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: VEHICLE_SELECT,
    });
  }

  /**
   * `maintenances` / `specifications`, when sent, replace the whole list. It is one nested
   * write, so the columns and both lists change together or not at all.
   */
  update(id: string, dto: UpdateVehicleDto): Promise<VehicleDto> {
    return this.prisma.vehicle.update({
      where: { id },
      data: {
        ...vehicleColumns(dto),
        ...(dto.maintenances && {
          maintenances: { deleteMany: {}, create: maintenanceRows(dto.maintenances) },
        }),
        ...(dto.specifications && {
          specifications: { deleteMany: {}, create: specificationRows(dto.specifications) },
        }),
      },
      select: VEHICLE_SELECT,
    });
  }

  /** P2003 when a field exit still points at it (the service turns it into 409). */
  remove(id: string): Promise<VehicleDto> {
    return this.prisma.vehicle.delete({ where: { id }, select: VEHICLE_SELECT });
  }
}
