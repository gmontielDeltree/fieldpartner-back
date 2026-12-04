import { Prisma } from '@prisma/client';
import { CertificateDepositBusiness } from './certificate-deposit.business';

const tx = { tx: true };

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

const doc = (id: string, documentNumber: string, campaignId = 'camp-1', zafra = '', cropId = 'soja', contractId: string | null = null) => ({
  id,
  documentNumber,
  contractId,
  exitField: { campaignId, zafra, cropId },
});

const D = (n: number) => new Prisma.Decimal(n);
/** The delivery changes as plain numbers, to compare. */
const plain = (changes: any[]) =>
  changes.map((c) => ({ ...c, deltaKg: Number(c.deltaKg), releaseKg: Number(c.releaseKg) }));

describe('CertificateDepositBusiness (KAN-73)', () => {
  let certificates: Record<string, jest.Mock>;
  let transportDocuments: { deliverWithin: jest.Mock };
  let stock: { deliverCropWithin: jest.Mock };
  let business: CertificateDepositBusiness;

  beforeEach(() => {
    certificates = {
      campaignExists: jest.fn().mockResolvedValue(true),
      documentsByNumber: jest.fn().mockResolvedValue([
        doc('td-1', 'CP-1'),
        doc('td-2', 'CP-2', 'camp-1', '2026'),
        doc('td-3', 'CP-3', 'camp-1', '', 'maiz'),
      ]),
      create: jest.fn(async (data) => ({ id: 'cd-1', ...data })),
      lockContractsPending: jest.fn().mockResolvedValue(new Map()),
    };
    transportDocuments = { deliverWithin: jest.fn() };
    stock = { deliverCropWithin: jest.fn() };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new CertificateDepositBusiness(prisma as any, certificates as any, transportDocuments as any, stock as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      coe: ' 3300-1 ',
      issueDate: '2026-12-02',
      campaignId: 'camp-1',
      depositaryBusinessName: ' Acopio SA ',
      depositorTaxCode: '',
      netWeight: 1500,
      transports: [
        { documentNumber: 'CP-1', documentDate: '2026-11-30', netKg: 700, dryingRate: 1.5 },
        { documentNumber: ' CP-2 ', netKg: 500 },
        { documentNumber: 'CP-3', netKg: 300 },
      ],
      ...over,
    }) as any;

  it('one transaction: documents DELIVERED, certificate with its rows, delivered grain by each field exit', async () => {
    await business.create('acc-1', dto());

    expect(certificates.documentsByNumber).toHaveBeenCalledWith('acc-1', ['CP-1', 'CP-2', 'CP-3'], tx);
    expect(transportDocuments.deliverWithin).toHaveBeenCalledWith(tx, 'acc-1', ['td-1', 'td-2', 'td-3']);
    const data = certificates.create.mock.calls[0][0];
    expect(data).toMatchObject({
      accountId: 'acc-1',
      coe: '3300-1',
      campaignId: 'camp-1',
      issueDate: new Date('2026-12-02T00:00:00.000Z'),
      depositaryBusinessName: 'Acopio SA',
      depositorTaxCode: null,
      netWeight: 1500,
    });
    expect(data.transports.create).toEqual([
      { transportDocumentId: 'td-1', documentDate: new Date('2026-11-30T00:00:00.000Z'), netKg: 700, dryingRate: 1.5 },
      { transportDocumentId: 'td-2', documentDate: null, netKg: 500 },
      { transportDocumentId: 'td-3', documentDate: null, netKg: 300 },
    ]);
    // Documents without a sale contract: delivered, but no commitment is released.
    expect(plain(stock.deliverCropWithin.mock.calls[0][2])).toEqual([
      { campaignId: 'camp-1', zafra: '', cropId: 'soja', deltaKg: 700, releaseKg: 0 },
      { campaignId: 'camp-1', zafra: '2026', cropId: 'soja', deltaKg: 500, releaseKg: 0 },
      { campaignId: 'camp-1', zafra: '', cropId: 'maiz', deltaKg: 300, releaseKg: 0 },
    ]);
  });

  it('e2e: over-delivery only releases what each contract had pending (14.000 pending, 20.000 certified)', async () => {
    certificates.documentsByNumber.mockResolvedValue([
      doc('td-1', 'CP-1', 'camp-1', '', 'soja', 'ctr-1'),
      doc('td-2', 'CP-2', 'camp-1', '', 'soja', 'ctr-1'),
      doc('td-3', 'CP-3', 'camp-1', '', 'soja', 'ctr-2'),
    ]);
    certificates.lockContractsPending.mockResolvedValue(new Map([['ctr-1', D(14_000)], ['ctr-2', D(1_000)]]));

    await business.create('acc-1', dto({
      transports: [
        { documentNumber: 'CP-1', netKg: 12_000 },
        { documentNumber: 'CP-2', netKg: 8_000 },
        { documentNumber: 'CP-3', netKg: 500 },
      ],
    }));

    expect(certificates.lockContractsPending).toHaveBeenCalledWith('acc-1', ['ctr-1', 'ctr-2'], tx);
    // Locked before the new rows are written (they would count as already delivered).
    expect(certificates.lockContractsPending.mock.invocationCallOrder[0]).toBeLessThan(
      certificates.create.mock.invocationCallOrder[0],
    );
    expect(plain(stock.deliverCropWithin.mock.calls[0][2]).map((c) => [c.deltaKg, c.releaseKg])).toEqual([
      [12_000, 12_000],
      [8_000, 2_000], // only the 2.000 the contract still had pending
      [500, 500],
    ]);
  });

  it('a row whose document is not in the account: 400 with the numbers, nothing written', async () => {
    certificates.documentsByNumber.mockResolvedValue([doc('td-1', 'CP-1')]);
    const err = await business.create('acc-1', dto()).catch((e) => e);
    expect(err.getResponse()).toMatchObject({ code: 'INVALID_REFERENCE', details: { documentNumbers: ['CP-2', 'CP-3'] } });
    expect(transportDocuments.deliverWithin).not.toHaveBeenCalled();
    expect(certificates.create).not.toHaveBeenCalled();
    expect(stock.deliverCropWithin).not.toHaveBeenCalled();
  });

  it('a document already certified (409 of deliverWithin) stops everything', async () => {
    transportDocuments.deliverWithin.mockRejectedValue(
      Object.assign(new Error('409'), { getResponse: () => ({ code: 'TRANSPORT_DOCUMENT_DELIVERED' }) }),
    );
    expect(await codeOf(business.create('acc-1', dto()))).toBe('TRANSPORT_DOCUMENT_DELIVERED');
    expect(certificates.create).not.toHaveBeenCalled();
    expect(stock.deliverCropWithin).not.toHaveBeenCalled();
  });

  it('the same document twice, a blank COE or a campaign of another account are 400', async () => {
    expect(await codeOf(business.create('acc-1', dto({ transports: [{ documentNumber: 'CP-1', netKg: 1 }, { documentNumber: 'CP-1 ', netKg: 1 }] })))).toBe(
      'VALIDATION_ERROR',
    );
    expect(await codeOf(business.create('acc-1', dto({ coe: '  ' })))).toBe('VALIDATION_ERROR');
    certificates.campaignExists.mockResolvedValueOnce(false);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expect(certificates.create).not.toHaveBeenCalled();
  });

  it('without a header campaign the certificate still delivers by each document', async () => {
    await business.create('acc-1', dto({ campaignId: '' }));
    expect(certificates.campaignExists).not.toHaveBeenCalled();
    expect(certificates.create.mock.calls[0][0].campaignId).toBeNull();
    expect(stock.deliverCropWithin).toHaveBeenCalled();
  });
});
