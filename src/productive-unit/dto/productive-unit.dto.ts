import { Prisma } from '@prisma/client';

/** Controlled response shape: each field comes with its current name and hectares. */
export const PRODUCTIVE_UNIT_SELECT = {
  id: true,
  accountId: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  fields: {
    select: { fieldId: true, field: { select: { name: true, hectares: true } } },
    orderBy: { field: { name: 'asc' } },
  },
} as const;

export type ProductiveUnitRow = Prisma.ProductiveUnitGetPayload<{ select: typeof PRODUCTIVE_UNIT_SELECT }>;

export interface ProductiveUnitFieldDto {
  fieldId: string;
  fieldName: string;
  hectares: number | null;
}

export interface ProductiveUnitDto {
  id: string;
  accountId: string;
  name: string;
  description: string | null;
  fields: ProductiveUnitFieldDto[];
  createdAt: Date;
  updatedAt: Date;
}

export function toProductiveUnitDto(row: ProductiveUnitRow): ProductiveUnitDto {
  const { fields, ...rest } = row;
  return {
    ...rest,
    fields: fields.map((line) => ({ fieldId: line.fieldId, fieldName: line.field.name, hectares: line.field.hectares })),
  };
}
