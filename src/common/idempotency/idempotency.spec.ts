import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { Prisma } from '@prisma/client';
import { BusinessException } from '../exceptions/business.exception';
import {
  decodeResponse,
  encodeResponse,
  IdempotencyKey,
  idempotencyOf,
  requestHash,
  runIdempotent,
} from './idempotency';

/** A transaction mock: `claimed` = whether the INSERT … ON CONFLICT DO NOTHING inserted the key. */
const txMock = (claimed: boolean, stored?: { endpoint: string; requestHash: string; response: unknown }) => ({
  $queryRaw: jest.fn().mockResolvedValue(claimed ? [{ id: 'ik-1' }] : []),
  idempotencyKey: {
    findUnique: jest.fn().mockResolvedValue(stored ?? null),
    update: jest.fn(),
  },
});

const request = { key: 'abc-1', endpoint: 'POST /stock-movements', body: { amount: 5, info: { detail: 'x' } } };

describe('runIdempotent (Idempotency-Key)', () => {
  it('without a key: just the effect, no table access (everything as before)', async () => {
    const tx = txMock(true);
    const effect = jest.fn().mockResolvedValue('done');
    expect(await runIdempotent(tx as any, 'acc-1', undefined, effect)).toBe('done');
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('first use: claims the key in the same transaction, runs the effect and stores its response', async () => {
    const tx = txMock(true);
    const result = { id: 'mv-1', amount: new Prisma.Decimal('5.5'), at: new Date('2026-12-03T10:00:00.000Z') };
    expect(await runIdempotent(tx as any, 'acc-1', request, async () => result)).toBe(result);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.idempotencyKey.update).toHaveBeenCalledWith({
      where: { id: 'ik-1' },
      data: { response: { id: 'mv-1', amount: { $decimal: '5.5' }, at: { $date: '2026-12-03T10:00:00.000Z' } } },
      select: { id: true },
    });
  });

  it('repeat (same endpoint and body, keys in any order): the stored response, the effect does not run again', async () => {
    const stored = encodeResponse({ id: 'mv-1', amount: new Prisma.Decimal('5.5') });
    const tx = txMock(false, { endpoint: request.endpoint, requestHash: requestHash(request.endpoint, request.body), response: stored });
    const effect = jest.fn();
    const again = { ...request, body: { info: { detail: 'x' }, amount: 5 } };
    const result: any = await runIdempotent(tx as any, 'acc-1', again, effect);
    expect(effect).not.toHaveBeenCalled();
    expect(result.id).toBe('mv-1');
    expect(result.amount).toBeInstanceOf(Prisma.Decimal);
    expect(result.amount.toNumber()).toBe(5.5);
    expect(tx.idempotencyKey.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId_key: { accountId: 'acc-1', key: 'abc-1' } } }));
  });

  it.each([
    ['another body', { ...request, body: { amount: 6 } }],
    ['another endpoint', { ...request, endpoint: 'POST /exit-fields' }],
  ])('the same key with %s is 409 IDEMPOTENCY_KEY_REUSED and nothing runs', async (_, other) => {
    const tx = txMock(false, { endpoint: request.endpoint, requestHash: requestHash(request.endpoint, request.body), response: {} });
    const effect = jest.fn();
    const error: any = await runIdempotent(tx as any, 'acc-1', other, effect).catch((e) => e);
    expect(error).toBeInstanceOf(BusinessException);
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'IDEMPOTENCY_KEY_REUSED' }));
    expect(effect).not.toHaveBeenCalled();
  });

  it('a failing effect propagates (the caller transaction rolls the key back with it)', async () => {
    const tx = txMock(true);
    await expect(runIdempotent(tx as any, 'acc-1', request, async () => Promise.reject(new Error('INSUFFICIENT_STOCK')))).rejects.toThrow('INSUFFICIENT_STOCK');
    expect(tx.idempotencyKey.update).not.toHaveBeenCalled();
  });

  it('the response codec keeps Decimal, Date, Map, arrays and null', () => {
    const value = { a: [new Prisma.Decimal(1.25), null], d: new Date(0), m: new Map([['x', new Prisma.Decimal(2)]]), s: 'ok', n: 3 };
    const back: any = decodeResponse(JSON.parse(JSON.stringify(encodeResponse(value))));
    expect(back.a[0].toNumber()).toBe(1.25);
    expect(back.a[1]).toBeNull();
    expect(back.d).toEqual(new Date(0));
    expect(back.m.get('x').toNumber()).toBe(2);
    expect([back.s, back.n]).toEqual(['ok', 3]);
  });

  it('idempotencyOf: no key, no request', () => {
    expect(idempotencyOf(undefined, 'POST /x', {})).toBeUndefined();
    expect(idempotencyOf('k', 'POST /x', { a: 1 })).toEqual({ key: 'k', endpoint: 'POST /x', body: { a: 1 } });
  });
});

describe('@IdempotencyKey() header', () => {
  class Probe {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    handler(@IdempotencyKey() key?: string) {
      return key;
    }
  }
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'handler');
  const factory = args[Object.keys(args)[0]].factory;
  const ctx = (headers: Record<string, unknown>) => ({ switchToHttp: () => ({ getRequest: () => ({ headers }) }) });

  it('reads Idempotency-Key; without it (or empty) undefined', () => {
    expect(factory(undefined, ctx({ 'idempotency-key': '6f1c-2026_12:03.a' }))).toBe('6f1c-2026_12:03.a');
    expect(factory(undefined, ctx({}))).toBeUndefined();
    expect(factory(undefined, ctx({ 'idempotency-key': '' }))).toBeUndefined();
  });

  it('rejects a key with spaces, other characters or longer than 100 (400)', () => {
    expect(() => factory(undefined, ctx({ 'idempotency-key': 'con espacio' }))).toThrow();
    expect(() => factory(undefined, ctx({ 'idempotency-key': 'x'.repeat(101) }))).toThrow();
    expect(() => factory(undefined, ctx({ 'idempotency-key': ['a', 'b'] }))).toThrow();
  });
});
