import { TransportDocumentStatus } from '@prisma/client';
import { assertDeliverable, assertEditable, transportWeights } from './transport-document.rules';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e: any) {
    return e.getResponse?.().code ?? e.constructor.name;
  }
};

const doc = (id: string, status: TransportDocumentStatus = TransportDocumentStatus.GENERATED) => ({
  id,
  documentNumber: `CP-${id}`,
  status,
});

describe('transport document rules (KAN-73)', () => {
  it('net = gross − tare, rounded to 4 places; without tare the net is the gross', () => {
    const w = transportWeights(30000.12345, 12000);
    expect([w.grossKg.toNumber(), w.tareKg.toNumber(), w.netKg.toNumber()]).toEqual([30000.1235, 12000, 18000.1235]);
    expect(transportWeights(500).netKg.toNumber()).toBe(500);
  });

  it('a tare above the gross is INVALID_WEIGHT', () => {
    expect(codeOf(() => transportWeights(100, 101))).toBe('INVALID_WEIGHT');
    expect(codeOf(() => transportWeights(100, 100))).toBe('no error');
  });

  it('a DELIVERED document is not editable (409)', () => {
    expect(codeOf(() => assertEditable(doc('1')))).toBe('no error');
    expect(codeOf(() => assertEditable(doc('1', TransportDocumentStatus.ISSUED)))).toBe('no error');
    expect(codeOf(() => assertEditable(doc('1', TransportDocumentStatus.DELIVERED)))).toBe('TRANSPORT_DOCUMENT_DELIVERED');
  });

  it('delivering: every id of the account, none already delivered (with their numbers)', () => {
    expect(codeOf(() => assertDeliverable(['1', '2', '1'], [doc('1'), doc('2')]))).toBe('no error');
    expect(codeOf(() => assertDeliverable(['1', '9'], [doc('1')]))).toBe('INVALID_REFERENCE');
    try {
      assertDeliverable(['1', '2'], [doc('1', TransportDocumentStatus.DELIVERED), doc('2')]);
    } catch (e: any) {
      expect(e.getStatus()).toBe(409);
      expect(e.getResponse()).toMatchObject({ code: 'TRANSPORT_DOCUMENT_DELIVERED', details: { documentNumbers: ['CP-1'] } });
    }
  });
});
