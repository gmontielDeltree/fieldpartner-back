import { HttpStatus } from '@nestjs/common';
import { ActivityStatus, ActivityType, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { round4 } from './activity.rules';

/** Execution of a labor (KAN-76 phase 3) as pure functions. */

type Decimal = Prisma.Decimal;
type Value = Prisma.Decimal.Value | null | undefined;
const D = (value: Value) => new Prisma.Decimal(value ?? 0);
const ZERO = new Prisma.Decimal(0);

/** A supply line where it comes from (input + deposit + location + lot number). */
export interface SupplyPlace {
  inputId: string;
  depositId: string;
  location: string | null;
  lotNumber: string | null;
}

const placeKey = (p: SupplyPlace) => [p.inputId, p.depositId, p.location ?? '', p.lotNumber ?? ''].join('\u0000');

/** Only a SCHEDULED labor is executed: an executed one is 409 ACTIVITY_EXECUTED, a planned one 409 ACTIVITY_NOT_SCHEDULED. */
export function assertExecutable(activity: { status: ActivityStatus }): void {
  if (activity.status === ActivityStatus.EXECUTED) {
    throw new BusinessException(BusinessErrorCode.ACTIVITY_EXECUTED, 'La labor ya está ejecutada', HttpStatus.CONFLICT);
  }
  if (activity.status !== ActivityStatus.SCHEDULED) {
    throw new BusinessException(
      BusinessErrorCode.ACTIVITY_NOT_SCHEDULED,
      'La labor está en la planificación: hay que programarla en la agenda del lote antes de ejecutarla',
      HttpStatus.CONFLICT,
    );
  }
}

/** Every supply used comes out of a deposit (the stock is taken from there): 400 SUPPLY_WITHOUT_DEPOSIT. */
export function assertSuppliesWithDeposit(lines: { inputId: string; depositId: string | null | undefined }[]): void {
  const missing = lines.filter((l) => !(l.depositId ?? '').trim()).map((l) => l.inputId);
  if (missing.length) {
    throw new BusinessException(
      BusinessErrorCode.SUPPLY_WITHOUT_DEPOSIT,
      'Cada insumo de la ejecución necesita el depósito del que sale',
      HttpStatus.BAD_REQUEST,
      { inputIds: [...new Set(missing)] },
    );
  }
}

/** A harvest brings the grain in: it needs the cycle's crop, hectares, the yield and the deposit (400 HARVEST_DATA_REQUIRED). */
export function assertHarvestData(data: {
  type: ActivityType;
  cropId: string | null;
  hectares: Value;
  harvestYield: Value;
  harvestDepositId: string | null | undefined;
}): void {
  if (data.type !== ActivityType.HARVEST) return;
  const missing = [
    !data.cropId && 'cropId',
    !D(data.hectares).gt(0) && 'hectares',
    !D(data.harvestYield).gt(0) && 'harvestYield',
    !(data.harvestDepositId ?? '').trim() && 'harvestDepositId',
  ].filter((m): m is string => !!m);
  if (missing.length) {
    throw new BusinessException(
      BusinessErrorCode.HARVEST_DATA_REQUIRED,
      'La cosecha necesita el cultivo del ciclo, las hectáreas, el rinde obtenido y el depósito del grano',
      HttpStatus.BAD_REQUEST,
      { missing },
    );
  }
}

/** Kg of grain of a harvest: yield (Tn/ha) × hectares × 1000. */
export const harvestKg = (yieldTnHa: Value, hectares: Value): Decimal => round4(D(yieldTnHa).times(D(hectares)).times(1000));

/**
 * What each supply line takes out of the stock: its total minus what the labor's withdrawal order already
 * withdrew from the same place (those withdrawals took the stock out already). The withdrawn amount of a
 * place is consumed by its lines in order; a withdrawal larger than what was used leaves nothing to take.
 */
export function stockAmounts(
  lines: (SupplyPlace & { totalQuantity: Value })[],
  withdrawn: { inputId: string; depositId: string; location: string; nroLot: string; withdrawnAmount: Value }[],
): Decimal[] {
  const left = new Map<string, Decimal>();
  for (const w of withdrawn) {
    const key = placeKey({ inputId: w.inputId, depositId: w.depositId, location: w.location, lotNumber: w.nroLot });
    left.set(key, (left.get(key) ?? ZERO).plus(D(w.withdrawnAmount)));
  }
  return lines.map((line) => {
    const key = placeKey(line);
    const total = D(line.totalQuantity);
    const already = Prisma.Decimal.min(total, left.get(key) ?? ZERO);
    left.set(key, (left.get(key) ?? ZERO).minus(already));
    return total.minus(already);
  });
}
