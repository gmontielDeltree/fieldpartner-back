import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOriginDestinationDto } from './dto/create-origin-destination.dto';
import { UpdateOriginDestinationDto } from './dto/update-origin-destination.dto';
import { ORIGIN_DESTINATION_SELECT, OriginDestinationDto } from './dto/origin-destination.dto';

@Injectable()
export class OriginDestinationRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(accountId: string, dto: CreateOriginDestinationDto): Promise<OriginDestinationDto> {
    return this.prisma.originDestination.create({ data: { ...dto, accountId }, select: ORIGIN_DESTINATION_SELECT });
  }

  findAll(accountId: string, q?: string): Promise<OriginDestinationDto[]> {
    return this.prisma.originDestination.findMany({
      where: { accountId, ...(q && { name: { startsWith: q, mode: 'insensitive' as const } }) },
      select: ORIGIN_DESTINATION_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<OriginDestinationDto | null> {
    return this.prisma.originDestination.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: ORIGIN_DESTINATION_SELECT,
    });
  }

  update(id: string, dto: UpdateOriginDestinationDto): Promise<OriginDestinationDto> {
    return this.prisma.originDestination.update({ where: { id }, data: dto, select: ORIGIN_DESTINATION_SELECT });
  }

  remove(id: string): Promise<OriginDestinationDto> {
    return this.prisma.originDestination.delete({ where: { id }, select: ORIGIN_DESTINATION_SELECT });
  }
}
