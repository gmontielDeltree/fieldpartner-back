import { Prisma } from '@prisma/client';

/** Decimals → numbers and `DATE` columns → `YYYY-MM-DD`, keeping the timestamps listed in `keep`. */
export type Plain<T> = {
  [K in keyof T]: T[K] extends Prisma.Decimal
    ? number
    : T[K] extends Prisma.Decimal | null
      ? number | null
      : T[K] extends Date
        ? string
        : T[K] extends Date | null
          ? string | null
          : T[K];
};

const isDecimal = (value: unknown): value is Prisma.Decimal => Prisma.Decimal.isDecimal(value);

export const plain = <T extends object>(row: T, keep: string[] = []): Plain<T> =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      isDecimal(value)
        ? value.toNumber()
        : value instanceof Date && !keep.includes(key)
          ? value.toISOString().slice(0, 10)
          : value,
    ]),
  ) as Plain<T>;
