import { corsOrigins, DEFAULT_CORS_ORIGINS } from './cors-origins';

describe('corsOrigins', () => {
  it.each([undefined, '', '  ', ' , '])('CORS_ORIGINS=%p falls back to the default (not needed to start)', (value) => {
    expect(corsOrigins(value)).toEqual([...DEFAULT_CORS_ORIGINS]);
  });

  it('the default covers the local dev servers (KAN-58) and the three QTS domains', () => {
    expect(DEFAULT_CORS_ORIGINS).toEqual(
      expect.arrayContaining([
        'http://localhost:5173',
        'http://localhost:5174',
        'http://localhost:5175',
        'http://localhost:8081',
        'https://developbr.qtsagro.net',
        'https://testbr.qtsagro.net',
        'https://fieldpartner.qtsagro.net',
      ]),
    );
    expect(DEFAULT_CORS_ORIGINS).not.toContain('*');
  });

  it('CORS_ORIGINS replaces the default: comma-separated, trimmed, no empty entries', () => {
    expect(corsOrigins(' https://a.example.com , https://b.example.com,, ')).toEqual([
      'https://a.example.com',
      'https://b.example.com',
    ]);
  });
});
