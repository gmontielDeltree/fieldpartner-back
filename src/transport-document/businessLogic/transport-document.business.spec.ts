import { NotFoundException } from '@nestjs/common';
import { Prisma, TransportDocumentStatus } from '@prisma/client';
import { TransportDocumentBusiness } from './transport-document.business';

const tx = { tx: true };
const D = (n: number) => new Prisma.Decimal(n);

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

describe('TransportDocumentBusiness (KAN-73)', () => {
  let documents: Record<string, jest.Mock>;
  let business: TransportDocumentBusiness;

  beforeEach(() => {
    documents = {
      companyExists: jest.fn().mockResolvedValue(true),
      exitFieldExists: jest.fn().mockResolvedValue(true),
      contractExists: jest.fn().mockResolvedValue(true),
      vehiclesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      entityCategoryExists: jest.fn().mockResolvedValue(true),
      create: jest.fn(async (data) => ({ id: 'td-1', ...data })),
      lock: jest.fn().mockResolvedValue({
        id: 'td-1',
        accountId: 'acc-1',
        documentNumber: 'CP-1',
        status: TransportDocumentStatus.GENERATED,
        grossKg: D(30000),
        tareKg: D(12000),
      }),
      update: jest.fn(async (id, data) => ({ id, ...data })),
      lockMany: jest.fn(async (_acc, ids: string[]) =>
        ids.map((id) => ({ id, documentNumber: `CP-${id}`, status: TransportDocumentStatus.GENERATED })),
      ),
      markDelivered: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new TransportDocumentBusiness(prisma as any, documents as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      documentNumber: ' CP-1 ',
      issueDate: '2026-12-02',
      companyId: 'co-1',
      exitFieldId: 'ef-1',
      contractId: 'csc-1',
      estimatedKg: 30000,
      grossKg: 30000,
      tareKg: 12000,
      cuit: undefined,
      buyerTaxCode: ' 30-1 ',
      transporterTaxCode: '',
      vehicleChassisId: 'v-1',
      vehicleTrailer1Id: '',
      entityCategoryCode: 'PRODUCER',
      ...over,
    }) as any;

  it('create: net computed by the back, texts trimmed (empty → null), account from the caller', async () => {
    await business.create('acc-1', dto());
    const data = documents.create.mock.calls[0][0];
    expect(data).toMatchObject({
      accountId: 'acc-1',
      documentNumber: 'CP-1',
      buyerTaxCode: '30-1',
      transporterTaxCode: null,
      vehicleChassisId: 'v-1',
      vehicleTrailer1Id: null,
      issueDate: new Date('2026-12-02T00:00:00.000Z'),
    });
    expect(data.netKg.toNumber()).toBe(18000);
    expect(documents.create.mock.calls[0][1]).toBe(tx);
  });

  it('create: references of another account are INVALID_REFERENCE and nothing is written', async () => {
    for (const [key, mock] of [
      ['companyId', 'companyExists'],
      ['exitFieldId', 'exitFieldExists'],
      ['contractId', 'contractExists'],
      ['entityCategoryCode', 'entityCategoryExists'],
    ]) {
      documents[mock].mockResolvedValueOnce(false);
      expect([key, await codeOf(business.create('acc-1', dto()))]).toEqual([key, 'INVALID_REFERENCE']);
    }
    documents.vehiclesOf.mockResolvedValueOnce([]);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expect(documents.vehiclesOf).toHaveBeenCalledWith('acc-1', ['v-1'], tx);
    expect(documents.create).not.toHaveBeenCalled();
  });

  it('create: tare above gross or a blank number are 400 before writing', async () => {
    expect(await codeOf(business.create('acc-1', dto({ tareKg: 40000 })))).toBe('INVALID_WEIGHT');
    expect(await codeOf(business.create('acc-1', dto({ documentNumber: '  ' })))).toBe('VALIDATION_ERROR');
    expect(documents.create).not.toHaveBeenCalled();
  });

  it('update: locks the document, recomputes the net with the stored weights that do not come', async () => {
    await business.update('td-1', 'acc-1', { grossKg: 31000 } as any);
    expect(documents.lock).toHaveBeenCalledWith('td-1', 'acc-1', tx);
    expect(documents.update.mock.calls[0][1].netKg.toNumber()).toBe(19000);

    await business.update('td-1', 'acc-1', { observations: 'ok' } as any);
    expect(documents.update.mock.calls[1][1]).toEqual({ observations: 'ok' });
  });

  it('update: a DELIVERED document is 409; another account is 404', async () => {
    documents.lock.mockResolvedValueOnce({
      id: 'td-1',
      accountId: 'acc-1',
      documentNumber: 'CP-1',
      status: TransportDocumentStatus.DELIVERED,
      grossKg: D(1),
      tareKg: D(0),
    });
    expect(await codeOf(business.update('td-1', 'acc-1', { observations: 'x' } as any))).toBe(
      'TRANSPORT_DOCUMENT_DELIVERED',
    );
    documents.lock.mockResolvedValueOnce(null);
    await expect(business.update('td-1', 'acc-2', {} as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(documents.update).not.toHaveBeenCalled();
  });

  it('update: references validated against the owner of the document (GENERAL_ADMIN edits any account)', async () => {
    await business.update('td-1', undefined, { companyId: 'co-9' } as any);
    expect(documents.companyExists).toHaveBeenCalledWith('acc-1', 'co-9', tx);
  });

  it('deliver: locks every document, all of them DELIVERED or none', async () => {
    await business.deliver('acc-1', ['b', 'a', 'b']);
    expect(documents.lockMany).toHaveBeenCalledWith('acc-1', ['b', 'a'], tx);
    expect(documents.markDelivered).toHaveBeenCalledWith(['b', 'a'], tx);

    documents.lockMany.mockResolvedValueOnce([
      { id: 'a', documentNumber: 'CP-a', status: TransportDocumentStatus.DELIVERED },
      { id: 'b', documentNumber: 'CP-b', status: TransportDocumentStatus.GENERATED },
    ]);
    expect(await codeOf(business.deliver('acc-1', ['a', 'b']))).toBe('TRANSPORT_DOCUMENT_DELIVERED');
    expect(documents.markDelivered).toHaveBeenCalledTimes(1);
  });
});
