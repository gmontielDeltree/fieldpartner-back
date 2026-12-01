import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/**
 * Field exit rules (KAN-72) as pure functions. Weights are `Prisma.Decimal` with 4 places, like
 * the stock they take out of.
 */

type Decimal = Prisma.Decimal;
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const round4 = (value: Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const HUNDRED = D(100);

export interface WeightInput {
  grossWeight: number;
  tareWeight?: number;
  humidityPercentage?: number;
  mermaPercentage?: number;
  volatilePercentage?: number;
  otherPercentage?: number;
}

export interface ExitWeights {
  grossWeight: Decimal;
  tareWeight: Decimal;
  netWeight: Decimal;
  humidityPercentage: Decimal;
  mermaPercentage: Decimal;
  volatilePercentage: Decimal;
  otherPercentage: Decimal;
  totalMerma: Decimal;
  kgNet: Decimal;
}

const invalidWeight = (message: string) =>
  new BusinessException(BusinessErrorCode.INVALID_WEIGHT, message, HttpStatus.BAD_REQUEST);

/**
 * The scale weights of an exit, with the formula the screen used:
 *   net = gross − tare (what leaves the deposit: the stock outflow);
 *   totalMerma = sum of the shrink percentages, at most 100;
 *   kgNet = net − net × totalMerma / 100 (the grain that counts after shrink).
 */
export function exitWeights(input: WeightInput): ExitWeights {
  const grossWeight = round4(D(input.grossWeight));
  const tareWeight = round4(D(input.tareWeight ?? 0));
  if (tareWeight.greaterThan(grossWeight)) throw invalidWeight('La tara no puede superar el peso bruto');
  const netWeight = grossWeight.minus(tareWeight);
  if (!netWeight.greaterThan(0)) throw invalidWeight('El peso neto tiene que ser mayor a cero');

  const humidityPercentage = round4(D(input.humidityPercentage ?? 0));
  const mermaPercentage = round4(D(input.mermaPercentage ?? 0));
  const volatilePercentage = round4(D(input.volatilePercentage ?? 0));
  const otherPercentage = round4(D(input.otherPercentage ?? 0));
  const totalMerma = Prisma.Decimal.min(
    HUNDRED,
    humidityPercentage.plus(mermaPercentage).plus(volatilePercentage).plus(otherPercentage),
  );
  const kgNet = round4(netWeight.minus(netWeight.times(totalMerma).dividedBy(HUNDRED)));

  return {
    grossWeight,
    tareWeight,
    netWeight,
    humidityPercentage,
    mermaPercentage,
    volatilePercentage,
    otherPercentage,
    totalMerma,
    kgNet,
  };
}

/**
 * The zafra of the exit, checked against its campaign. With zafras the exit must name one of
 * them: without it the stock would be looked up by campaign and crop only and could come out of
 * another zafra. Without zafras it must not bring one (it would point at a stock row that
 * cannot exist).
 */
export function exitZafra(campaignZafras: string[], zafra?: string | null): string {
  const wanted = (zafra ?? '').trim();
  const zafras = campaignZafras.map((z) => z.trim()).filter(Boolean);
  if (!zafras.length) {
    if (!wanted) return '';
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      'La campaña no tiene zafras',
      HttpStatus.BAD_REQUEST,
    );
  }
  if (!wanted) {
    throw new BusinessException(
      BusinessErrorCode.ZAFRA_REQUIRED,
      'La campaña tiene zafras: indicá de cuál es la salida',
      HttpStatus.BAD_REQUEST,
    );
  }
  if (!zafras.includes(wanted)) {
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      `La zafra ${wanted} no es de la campaña`,
      HttpStatus.BAD_REQUEST,
    );
  }
  return wanted;
}
