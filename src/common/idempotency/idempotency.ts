import { BadRequestException, createParamDecorator, ExecutionContext, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { BusinessErrorCode, BusinessException } from '../exceptions/business.exception';

/**
 * Optional `Idempotency-Key` header of the POSTs with stock effect or a number (decided 03-12-2026).
 * The key row is written in the SAME transaction as the effect (`runIdempotent`), so two requests at
 * once cannot both pass: the second waits on the unique index and then reads the first's answer.
 *   - same account + key, same endpoint and body → the stored response, the effect is not repeated;
 *   - same key with another endpoint or body → 409 IDEMPOTENCY_KEY_REUSED;
 *   - without the header nothing changes.
 */
export interface IdempotencyRequest {
  key: string;
  /** Method + path with its ids, e.g. `POST /withdrawal-orders/<id>/withdrawals`. */
  endpoint: string;
  body: unknown;
}

const KEY_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;

/** The header, validated (1-100 of `A-Z a-z 0-9 . _ : -`); undefined when it does not come. */
export const IdempotencyKey = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const raw = ctx.switchToHttp().getRequest().headers?.['idempotency-key'];
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string' || !KEY_PATTERN.test(raw)) {
    throw new BadRequestException('Idempotency-Key: de 1 a 100 caracteres (letras, números, . _ : -)');
  }
  return raw;
});

/** The request to pass down to the business, or undefined without a key. */
export const idempotencyOf = (key: string | undefined, endpoint: string, body: unknown): IdempotencyRequest | undefined =>
  key ? { key, endpoint, body } : undefined;

/** JSON with sorted keys: the same body always hashes the same. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
        .map((k) => [k, canonical((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

export const requestHash = (endpoint: string, body: unknown): string =>
  createHash('sha256').update(JSON.stringify([endpoint, canonical(body)])).digest('hex');

/** Decimal and Date survive the JSON column tagged, so the replay maps to the same DTO. */
export function encodeResponse(value: unknown): unknown {
  if (value instanceof Prisma.Decimal) return { $decimal: value.toString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Array.isArray(value)) return value.map(encodeResponse);
  if (value instanceof Map) return { $map: [...value.entries()].map(([k, v]) => [k, encodeResponse(v)]) };
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeResponse(v)]));
  }
  return value;
}

export function decodeResponse(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeResponse);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.$decimal === 'string') return new Prisma.Decimal(obj.$decimal);
    if (typeof obj.$date === 'string') return new Date(obj.$date);
    if (Array.isArray(obj.$map)) return new Map((obj.$map as [unknown, unknown][]).map(([k, v]) => [k, decodeResponse(v)]));
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, decodeResponse(v)]));
  }
  return value;
}

type Tx = Prisma.TransactionClient;

/**
 * Runs `effect` once per account + key, inside the caller's transaction `tx`. Without a request it
 * just runs it. The claim is an `INSERT … ON CONFLICT DO NOTHING`: a concurrent request with the same
 * key blocks on the unique index until this transaction ends; if it committed, the repeat reads its
 * response; if it rolled back, the repeat runs the effect itself.
 */
export async function runIdempotent<T>(
  tx: Tx,
  accountId: string,
  request: IdempotencyRequest | undefined,
  effect: () => Promise<T>,
): Promise<T> {
  if (!request) return effect();
  const hash = requestHash(request.endpoint, request.body);
  const claimed = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO idempotency_keys (id, "accountId", key, endpoint, "requestHash")
    VALUES (gen_random_uuid()::text, ${accountId}, ${request.key}, ${request.endpoint}, ${hash})
    ON CONFLICT ("accountId", key) DO NOTHING
    RETURNING id`;

  if (!claimed.length) {
    const stored = await tx.idempotencyKey.findUnique({
      where: { accountId_key: { accountId, key: request.key } },
      select: { endpoint: true, requestHash: true, response: true },
    });
    if (!stored || stored.endpoint !== request.endpoint || stored.requestHash !== hash) {
      throw new BusinessException(
        BusinessErrorCode.IDEMPOTENCY_KEY_REUSED,
        'La clave de idempotencia ya se usó con otro pedido',
        HttpStatus.CONFLICT,
        { key: request.key, endpoint: stored?.endpoint ?? null },
      );
    }
    return decodeResponse(stored.response) as T;
  }

  const result = await effect();
  await tx.idempotencyKey.update({
    where: { id: claimed[0].id },
    data: { response: (encodeResponse(result) ?? Prisma.JsonNull) as Prisma.InputJsonValue },
    select: { id: true },
  });
  return result;
}
