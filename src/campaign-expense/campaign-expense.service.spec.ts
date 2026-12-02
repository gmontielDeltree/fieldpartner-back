import { NotFoundException } from '@nestjs/common';
import { CampaignState, Prisma, UserRole } from '@prisma/client';
import { CampaignExpenseService } from './campaign-expense.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;
const D = (n: number) => new Prisma.Decimal(n);

const row = () => ({
  id: 'ce-1',
  accountId: 'acc-1',
  campaignId: 'c1',
  campaign: { name: '2026/27', state: CampaignState.CLOSED },
  zafra: '',
  fieldId: 'f1',
  field: { name: 'La Esperanza' },
  lotId: 'l1',
  lot: { name: 'Lote 1' },
  cropId: null,
  cropName: 'Soja',
  hectares: D(40),
  alternativeCurrency: 'USD',
  alternativeCurrencyRate: D(1000),
  createdAt: new Date('2026-12-02T12:00:00.000Z'),
  updatedAt: new Date('2026-12-02T12:00:00.000Z'),
  inputs: [{ id: 'i1', quantityPerHa: D(2), hectares: D(40), unitValue: D(10), totalValue: D(800) }],
  harvest: null,
  services: [{ id: 's1', date: new Date('2026-11-01T00:00:00.000Z'), units: D(40), unitValue: D(12.5), totalValue: D(500) }],
  machineries: [{ id: 'm1', date: null, hours: null, totalValue: D(200), concepts: [{ id: 'k1', quantity: D(100), unitValue: D(2), totalValue: D(200) }] }],
  additionals: [{ id: 'a1', date: new Date('2026-11-02T00:00:00.000Z'), amount: D(300) }],
});

describe('CampaignExpenseService (KAN-73)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: CampaignExpenseService;

  beforeEach(() => {
    repository = { findAll: jest.fn().mockResolvedValue([row()]), findOne: jest.fn().mockResolvedValue(null) };
    business = { create: jest.fn(), update: jest.fn(), remove: jest.fn() };
    service = new CampaignExpenseService(repository as any, business as any);
  });

  it('lists the caller account: names, closed flag, numbers, dates and alternative-currency totals', async () => {
    const [dto] = await service.findAll(admin, { campaignId: 'c1', zafra: '' });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { campaignId: 'c1', zafra: '' });
    expect(dto).toMatchObject({ campaignName: '2026/27', fieldName: 'La Esperanza', lotName: 'Lote 1', isClosed: true, hectares: 40, alternativeCurrencyRate: 1000 });
    expect(dto).not.toHaveProperty('campaign');
    expect(dto.inputs[0]).toMatchObject({ totalValue: 800, totalValueAlt: 0.8 });
    expect(dto.services[0]).toMatchObject({ date: '2026-11-01', totalValueAlt: 0.5 });
    expect(dto.machineries[0]).toMatchObject({ totalValue: 200, totalValueAlt: 0.2, date: null });
    expect(dto.machineries[0].concepts[0]).toMatchObject({ totalValue: 200, totalValueAlt: 0.2 });
    expect(dto.additionals[0]).toMatchObject({ amount: 300, totalValueAlt: 0.3, date: '2026-11-02' });
    expect(dto.createdAt).toBeInstanceOf(Date);
    await expect(service.findAll(admin, { accountId: 'acc-2' })).rejects.toThrow();
  });

  it('another account is a 404; writes are scoped to the caller', async () => {
    await expect(service.findOne('ce-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith('ce-1', 'acc-1');
    await service.remove('ce-1', admin);
    expect(business.remove).toHaveBeenCalledWith('ce-1', 'acc-1');
    business.update.mockResolvedValue(row());
    await service.update('ce-1', { hectares: 1 } as any, admin);
    expect(business.update).toHaveBeenCalledWith('ce-1', 'acc-1', { hectares: 1 });
  });
});
