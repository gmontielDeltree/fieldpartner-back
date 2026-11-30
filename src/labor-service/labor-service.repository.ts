import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLaborServiceDto } from './dto/create-labor-service.dto';
import { UpdateLaborServiceDto } from './dto/update-labor-service.dto';
import { LABOR_SERVICE_SELECT, LaborServiceDto } from './dto/labor-service.dto';

@Injectable()
export class LaborServiceRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, dto: CreateLaborServiceDto): Promise<LaborServiceDto> {
    return this.prisma.laborService.create({ data: { ...dto, accountId }, select: LABOR_SERVICE_SELECT });
  }

  findAll(accountId: string): Promise<LaborServiceDto[]> {
    return this.prisma.laborService.findMany({
      where: { accountId },
      select: LABOR_SERVICE_SELECT,
      orderBy: { service: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<LaborServiceDto | null> {
    return this.prisma.laborService.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: LABOR_SERVICE_SELECT,
    });
  }

  update(id: string, dto: UpdateLaborServiceDto): Promise<LaborServiceDto> {
    return this.prisma.laborService.update({ where: { id }, data: dto, select: LABOR_SERVICE_SELECT });
  }

  remove(id: string): Promise<LaborServiceDto> {
    return this.prisma.laborService.delete({ where: { id }, select: LABOR_SERVICE_SELECT });
  }
}
