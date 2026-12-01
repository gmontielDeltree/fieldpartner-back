import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductiveUnitDto } from './dto/create-productive-unit.dto';
import { UpdateProductiveUnitDto } from './dto/update-productive-unit.dto';
import { PRODUCTIVE_UNIT_SELECT, ProductiveUnitRow } from './dto/productive-unit.dto';

const fieldRows = (fieldIds: string[]) => [...new Set(fieldIds)].map((fieldId) => ({ fieldId }));

@Injectable()
export class ProductiveUnitRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One nested write: the unit and its fields go in together. */
  create(accountId: string, dto: CreateProductiveUnitDto): Promise<ProductiveUnitRow> {
    const { fieldIds, ...columns } = dto;
    return this.prisma.productiveUnit.create({
      data: { ...columns, accountId, fields: { create: fieldRows(fieldIds) } },
      select: PRODUCTIVE_UNIT_SELECT,
    });
  }

  findAll(accountId: string): Promise<ProductiveUnitRow[]> {
    return this.prisma.productiveUnit.findMany({
      where: { accountId },
      select: PRODUCTIVE_UNIT_SELECT,
      orderBy: [{ name: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<ProductiveUnitRow | null> {
    return this.prisma.productiveUnit.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: PRODUCTIVE_UNIT_SELECT,
    });
  }

  /** `fieldIds`, when sent, replace the whole list in the same nested write. */
  update(id: string, dto: UpdateProductiveUnitDto): Promise<ProductiveUnitRow> {
    const { fieldIds, ...columns } = dto;
    return this.prisma.productiveUnit.update({
      where: { id },
      data: { ...columns, ...(fieldIds && { fields: { deleteMany: {}, create: fieldRows(fieldIds) } }) },
      select: PRODUCTIVE_UNIT_SELECT,
    });
  }

  /** Its field rows go with it (cascade). */
  remove(id: string): Promise<ProductiveUnitRow> {
    return this.prisma.productiveUnit.delete({ where: { id }, select: PRODUCTIVE_UNIT_SELECT });
  }

  /** The fields of the account among `ids`, with whether they are archived. */
  fieldsOf(accountId: string, ids: string[]): Promise<{ id: string; archivedAt: Date | null }[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.prisma.field.findMany({
      where: { accountId, id: { in: ids } },
      select: { id: true, archivedAt: true },
    });
  }
}
