import { HttpStatus } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/** Soil analysis rules (KAN-76 phase 4) as pure functions. */

/** Each variable once per analysis: 400 VALIDATION_ERROR with the repeated ones. */
export function assertUniqueVariables(values: { variable: string }[]): void {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { variable } of values) (seen.has(variable) ? repeated : seen).add(variable);
  if (repeated.size) {
    throw new BusinessException(
      BusinessErrorCode.VALIDATION_ERROR,
      'Cada variable del análisis va una sola vez',
      HttpStatus.BAD_REQUEST,
      { variables: [...repeated] },
    );
  }
}

const text = (value?: string | null) => value?.trim() || null;

/** Header columns that come (lines apart). */
export function headerOf(dto: {
  laboratoryId?: string | null;
  labReference?: string | null;
  technicalManager?: string | null;
  registrationNumber?: string | null;
  characterization1?: string | null;
  characterization2?: string | null;
  depth?: number | null;
}) {
  const data: Record<string, string | number | null> = {};
  for (const key of ['laboratoryId', 'labReference', 'technicalManager', 'registrationNumber', 'characterization1', 'characterization2'] as const) {
    if (dto[key] !== undefined) data[key] = text(dto[key]);
  }
  if (dto.depth !== undefined) data.depth = dto.depth;
  return data;
}
