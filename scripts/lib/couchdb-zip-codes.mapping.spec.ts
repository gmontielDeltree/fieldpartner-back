import { dedupeZipCodes, toZipCodeRow, ZIP_CODE_SOURCES, zipCodeKey } from './couchdb-zip-codes.mapping';

describe('CouchDB zip codes mapping', () => {
  it('maps a legacy doc, trimming and upper-casing the code', () => {
    expect(toZipCodeRow({ _id: 'x', CP: ' b7000 ', locality: 'TANDIL ', state: ' BUENOS  AIRES' }, 'AR')).toEqual({
      row: { countryCode: 'AR', code: 'B7000', locality: 'TANDIL', state: 'BUENOS AIRES' },
      problem: null,
    });
  });

  it('accepts a numeric CP and the Spanish field names', () => {
    expect(toZipCodeRow({ _id: 'x', CP: 1001, localidad: 'Asunción', provincia: 'Capital' }, 'PY').row).toEqual({
      countryCode: 'PY',
      code: '1001',
      locality: 'Asunción',
      state: 'Capital',
    });
  });

  it.each([
    [{ _id: 'x', locality: 'A', state: 'B' }, 'sin código postal (CP)'],
    [{ _id: 'x', CP: '7000', state: 'B' }, 'sin localidad'],
    [{ _id: 'x', CP: '7000', locality: 'A', state: '  ' }, 'sin provincia/departamento'],
  ])('skips %j: %s', (doc, problem) => {
    expect(toZipCodeRow(doc, 'AR')).toEqual({ row: null, problem });
  });

  it('dedupes by country + code + locality + state, keeping localities that share a code', () => {
    const a = { countryCode: 'AR', code: '7000', locality: 'TANDIL', state: 'BUENOS AIRES' };
    const b = { ...a, locality: 'CERRO LEONES' };
    const out = dedupeZipCodes([a, b, { ...a }]);
    expect(out.rows).toEqual([a, b]);
    expect(out.duplicates).toBe(1);
    expect(zipCodeKey(a)).toBe('AR|7000|TANDIL|BUENOS AIRES');
  });

  it('reads the same databases the front read (arg without the env suffix, pry with it)', () => {
    expect(ZIP_CODE_SOURCES).toEqual([
      { db: 'zip-code-arg', countryCode: 'AR', usesEnvSuffix: false },
      { db: 'zip-code-pry', countryCode: 'PY', usesEnvSuffix: true },
    ]);
  });
});
