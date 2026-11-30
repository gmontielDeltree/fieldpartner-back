import { Prisma } from '@prisma/client';
import { VehicleRepository } from '../vehicle.repository';
import { maintenanceRows, toDate, vehicleColumns } from './vehicle-data';

describe('vehicle data', () => {
  it('turns YYYY-MM-DD into a UTC date and keeps null and undefined apart', () => {
    expect(toDate('2026-03-10')).toEqual(new Date('2026-03-10T00:00:00.000Z'));
    expect(toDate(null)).toBeNull();
    expect(toDate(undefined)).toBeUndefined();
  });

  it('splits the columns from the child lists and maps dates and files', () => {
    const columns = vehicleColumns({
      patent: 'AB123CD',
      insuranceDueDate: '2027-01-31',
      photoFile: { originalName: 'foto.png', uniqueName: 'u-1.png' },
      documentFile: null,
      maintenances: [{ description: 'Aceite' }],
      specifications: [{ name: 'Motor' }],
    });
    expect(columns).toMatchObject({
      patent: 'AB123CD',
      insuranceDueDate: new Date('2027-01-31T00:00:00.000Z'),
      photoFile: { originalName: 'foto.png', uniqueName: 'u-1.png' },
      documentFile: Prisma.DbNull,
    });
    expect(columns).not.toHaveProperty('maintenances');
    expect(columns).not.toHaveProperty('specifications');
    // a field not sent stays undefined: a PATCH does not touch it
    expect(columns.insuranceStartDate).toBeUndefined();
  });

  it('fills the maintenance defaults', () => {
    expect(maintenanceRows([{ km: 1000, date: '2026-01-05' }])).toEqual([
      {
        date: new Date('2026-01-05T00:00:00.000Z'),
        km: 1000,
        description: null,
        observation: null,
        nextMaintenanceDate: null,
        done: false,
      },
    ]);
  });
});

describe('VehicleRepository', () => {
  const build = () => {
    const prisma = { vehicle: { create: jest.fn().mockResolvedValue({}), update: jest.fn().mockResolvedValue({}) } };
    return { prisma, repo: new VehicleRepository(prisma as any) };
  };

  it('creates the vehicle with its child rows in one nested write', async () => {
    const { prisma, repo } = build();
    await repo.create('acc-1', { patent: 'AB123CD', specifications: [{ name: 'Motor', description: 'V8' }] });
    const { data } = prisma.vehicle.create.mock.calls[0][0];
    expect(data).toMatchObject({
      accountId: 'acc-1',
      patent: 'AB123CD',
      maintenances: { create: [] },
      specifications: { create: [{ name: 'Motor', description: 'V8' }] },
    });
  });

  it('replaces a child list only when it is sent', async () => {
    const { prisma, repo } = build();
    await repo.update('v1', { owner: 'Juan', maintenances: [{ description: 'Filtros' }] });
    const { data } = prisma.vehicle.update.mock.calls[0][0];
    expect(data.maintenances).toEqual({
      deleteMany: {},
      create: [expect.objectContaining({ description: 'Filtros', done: false })],
    });
    expect(data).not.toHaveProperty('specifications');
    expect(data.owner).toBe('Juan');
  });
});
