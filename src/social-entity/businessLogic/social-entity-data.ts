import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateSocialEntityDto } from '../dto/create-social-entity.dto';
import { UpdateSocialEntityDto } from '../dto/update-social-entity.dto';

const blank = (value: string | null | undefined) => value === null || value === undefined || value.trim() === '';

/** A third party needs a name: the full name (person) or the business name (company). */
export function assertHasName(dto: { fullName?: string | null; businessName?: string | null }): void {
  if (blank(dto.fullName) && blank(dto.businessName)) {
    throw new BadRequestException('A third party needs fullName or businessName');
  }
}

/** Categories without repeats, in the order they came. */
export const uniqueCategories = (codes: string[] | undefined) => (codes ? [...new Set(codes)] : undefined);

/** The columns to write: the logo is a JSON column, where `null` must be the explicit DB null. */
export function socialEntityColumns(dto: CreateSocialEntityDto | UpdateSocialEntityDto) {
  const { logoFile, categories, ...columns } = dto;
  return {
    ...columns,
    categories: uniqueCategories(categories),
    logoFile:
      logoFile === null
        ? Prisma.DbNull
        : logoFile === undefined
          ? undefined
          : { originalName: logoFile.originalName, uniqueName: logoFile.uniqueName },
  };
}
