import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { LaborServiceService } from '../labor-service/labor-service.service';
import { LaborServiceRepository } from '../labor-service/labor-service.repository';
import { OriginDestinationService } from '../origin-destination/origin-destination.service';
import { OriginDestinationRepository } from '../origin-destination/origin-destination.repository';
import { CostExpenseService } from '../cost-expense/cost-expense.service';
import { CostExpenseRepository } from '../cost-expense/cost-expense.repository';
import { VehicleTypeService } from '../vehicle-type/vehicle-type.service';
import { VehicleTypeRepository } from '../vehicle-type/vehicle-type.repository';
import { VehicleService } from './vehicle.service';
import { VehicleRepository } from './vehicle.repository';

const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

type Delegate = Record<'create' | 'findMany' | 'findFirst' | 'update' | 'delete', jest.Mock>;
const delegate = (): Delegate => ({
  create: jest.fn().mockResolvedValue({ id: 'x' }),
  findMany: jest.fn().mockResolvedValue([]),
  findFirst: jest.fn(),
  update: jest.fn().mockResolvedValue({ id: 'x' }),
  delete: jest.fn().mockResolvedValue({ id: 'x' }),
});

// The KAN-72 account resources share the zone/deposit scoping contract.
const CASES = [
  {
    name: 'LaborServiceService',
    model: 'laborService',
    build: (prisma: any) => new LaborServiceService(new LaborServiceRepository(prisma)),
    body: { service: 'Siembra' },
  },
  {
    name: 'OriginDestinationService',
    model: 'originDestination',
    build: (prisma: any) => new OriginDestinationService(new OriginDestinationRepository(prisma)),
    body: { name: 'Puerto Rosario' },
  },
  {
    name: 'CostExpenseService',
    model: 'costExpense',
    build: (prisma: any) => new CostExpenseService(new CostExpenseRepository(prisma)),
    body: { costCode: 'C01', costCenter: 'Campo', description: 'Gasoil' },
  },
  {
    name: 'VehicleTypeService',
    model: 'vehicleType',
    build: (prisma: any) => new VehicleTypeService(new VehicleTypeRepository(prisma)),
    body: { name: 'Acoplado' },
  },
  {
    name: 'VehicleService',
    model: 'vehicle',
    build: (prisma: any) => new VehicleService(new VehicleRepository(prisma)),
    body: { patent: 'AB123CD' },
  },
] as const;

describe.each(CASES)('$name (account scoping)', ({ model, build, body }) => {
  let prisma: Record<string, Delegate>;
  let service: any;

  beforeEach(() => {
    prisma = { [model]: delegate() };
    service = build(prisma);
  });

  it('creates in the caller account', async () => {
    await service.create(body, admin);
    expect(prisma[model].create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ...body, accountId: 'acc-1' }) }),
    );
  });

  it('GENERAL_ADMIN creates in the account named by the query param', async () => {
    await service.create(body, generalAdmin, 'acc-9');
    expect(prisma[model].create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: 'acc-9' }) }),
    );
  });

  it('rejects listing another account', async () => {
    expect(() => service.findAll(admin, 'acc-2')).toThrow(ForbiddenException);
    expect(prisma[model].findMany).not.toHaveBeenCalled();
  });

  it('lists only the caller account', async () => {
    await service.findAll(admin);
    expect(prisma[model].findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1' } }),
    );
  });

  it('looks up by id within the caller account', async () => {
    prisma[model].findFirst.mockResolvedValue({ id: 'r1', accountId: 'acc-1' });
    await service.findOne('r1', admin);
    expect(prisma[model].findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'r1', accountId: 'acc-1' } }),
    );
  });

  it('GENERAL_ADMIN looks up by id without an account filter', async () => {
    prisma[model].findFirst.mockResolvedValue({ id: 'r1', accountId: 'acc-2' });
    await service.findOne('r1', generalAdmin);
    expect(prisma[model].findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1' } }));
  });

  it.each(['update', 'remove'])('%s of another account record is a 404 and writes nothing', async (method) => {
    prisma[model].findFirst.mockResolvedValue(null);
    const args = method === 'update' ? ['r1', body, admin] : ['r1', admin];
    await expect(service[method](...args)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma[model].update).not.toHaveBeenCalled();
    expect(prisma[model].delete).not.toHaveBeenCalled();
  });
});

describe('OriginDestinationService search', () => {
  it('filters by name prefix, case-insensitive, inside the account', async () => {
    const prisma = { originDestination: delegate() };
    const service = new OriginDestinationService(new OriginDestinationRepository(prisma as any));
    await service.findAll(admin, undefined, 'puer');
    expect(prisma.originDestination.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountId: 'acc-1', name: { startsWith: 'puer', mode: 'insensitive' } },
      }),
    );
  });
});

describe('OriginDestinationService remove', () => {
  it('KAN-73: a destination used by a sale contract is a 409, not a 400', async () => {
    const prisma = { originDestination: delegate() };
    prisma.originDestination.findFirst.mockResolvedValue({ id: 'od-1', accountId: 'acc-1' });
    prisma.originDestination.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'x' }),
    );
    const service = new OriginDestinationService(new OriginDestinationRepository(prisma as any));
    await expect(service.remove('od-1', admin)).rejects.toMatchObject({ code: 'RECORD_IN_USE', status: 409 });
  });
});
