import { bool, currency, dayOf, fileRef, num, refId, resolveCrop, stableId, text, toDate } from './couchdb-common.mapping';

describe('CouchDB import: common mapping', () => {
  it('num reads the numbers the legacy forms saved as text', () => {
    expect(num(12.5)).toBe(12.5);
    expect(num('12,5')).toBe(12.5);
    expect(num('1.234,5')).toBe(1234.5);
    expect(num(' 3 ')).toBe(3);
    expect(num('')).toBeNull();
    expect(num('abc')).toBeNull();
    expect(num(null)).toBeNull();
    expect(num(NaN)).toBeNull();
  });

  it('bool accepts the legacy flags and keeps the fallback for missing ones', () => {
    expect(bool('X')).toBe(true);
    expect(bool('true')).toBe(true);
    expect(bool(false)).toBe(false);
    expect(bool(undefined, true)).toBe(true);
  });

  it('dates: yyyy-MM-dd as a UTC day, YYYYMMDD, dd/mm/yyyy and ISO', () => {
    expect(dayOf('2026-03-15')?.toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(toDate('20231127')?.toISOString()).toBe('2023-11-27T00:00:00.000Z');
    expect(toDate('27/11/2023')?.toISOString()).toBe('2023-11-27T00:00:00.000Z');
    expect(dayOf('2026-03-15T23:10:00-03:00')?.toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(toDate('2026-02-30')).toBeNull();
    expect(toDate('')).toBeNull();
  });

  it('currency: ISO codes of the enum and the display symbols', () => {
    expect(currency('ars')).toBe('ARS');
    expect(currency('R$')).toBe('BRL');
    expect(currency('PYG')).toBeNull();
  });

  it('stableId is deterministic, a valid v5-shaped UUID and different per kind / account', () => {
    const a = stableId('deposit', 'acc-1', 'doc-1');
    expect(a).toBe(stableId('deposit', 'acc-1', 'doc-1'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(stableId('deposit', 'acc-2', 'doc-1'));
    expect(a).not.toBe(stableId('vehicle', 'acc-1', 'doc-1'));
  });

  it('refId takes the _id of an embedded object or the id string', () => {
    expect(refId({ _id: 'x', name: 'n' })).toBe('x');
    expect(refId('y')).toBe('y');
    expect(refId(null)).toBeNull();
    expect(text('N/A')).toBeNull();
  });

  it('fileRef: object, plain file name, nothing', () => {
    expect(fileRef({ originalName: 'a.png', uniqueName: 'logo_1.png' })).toEqual({ originalName: 'a.png', uniqueName: 'logo_1.png' });
    expect(fileRef('logo.png')).toEqual({ originalName: 'logo.png', uniqueName: 'logo.png' });
    expect(fileRef({})).toBeNull();
  });

  describe('resolveCrop', () => {
    const pg = [
      { id: 'crop-soy', descriptionES: 'Soja', descriptionPT: 'Soja', descriptionEN: 'Soybean' },
      { id: 'crop-corn', descriptionES: 'Maíz', descriptionPT: 'Milho', descriptionEN: 'Corn' },
    ];
    const couch = new Map([['c1', { _id: 'c1', descriptionES: 'Maiz', crop: 'maiz' }]]);
    it('by the CouchDB id through its name (accents ignored)', () => expect(resolveCrop('c1', couch, pg)?.id).toBe('crop-corn'));
    it('by an embedded crop object', () => expect(resolveCrop({ _id: 'zz', descriptionEN: 'Soybean' }, couch, pg)?.id).toBe('crop-soy'));
    it('by the PostgreSQL id', () => expect(resolveCrop('crop-soy', couch, pg)?.id).toBe('crop-soy'));
    it('unknown → null', () => expect(resolveCrop({ _id: 'q', descriptionES: 'Arroz' }, couch, pg)).toBeNull());
  });
});
