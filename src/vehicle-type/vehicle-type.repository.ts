import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehicleTypeDto } from './dto/create-vehicle-type.dto';
import { UpdateVehicleTypeDto } from './dto/update-vehicle-type.dto';
import { VEHICLE_TYPE_SELECT, VehicleTypeDto } from './dto/vehicle-type.dto';

@Injectable()
export class VehicleTypeRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, dto: CreateVehicleTypeDto): Promise<VehicleTypeDto> {
    return this.prisma.vehicleType.create({ data: { ...dto, accountId }, select: VEHICLE_TYPE_SELECT });
  }

  findAll(accountId: string): Promise<VehicleTypeDto[]> {
    return this.prisma.vehicleType.findMany({
      where: { accountId },
      select: VEHICLE_TYPE_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<VehicleTypeDto | null> {
    return this.prisma.vehicleType.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: VEHICLE_TYPE_SELECT,
    });
  }

  update(id: string, dto: UpdateVehicleTypeDto): Promise<VehicleTypeDto> {
    return this.prisma.vehicleType.update({ where: { id }, data: dto, select: VEHICLE_TYPE_SELECT });
  }

  remove(id: string): Promise<VehicleTypeDto> {
    return this.prisma.vehicleType.delete({ where: { id }, select: VEHICLE_TYPE_SELECT });
  }
}
