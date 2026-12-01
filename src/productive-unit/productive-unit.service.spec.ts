import { NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { BusinessErrorCode } from '../common/exceptions/business.exception';
import { ProductiveUnitService } from './productive-unit.service';
import { ProductiveUnitRepository } from './productive-unit.repository';
import { ProductiveUnitBusiness } from './businessLogic/productive-unit.business';

const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

const row = {
  id: 'pu-1',
  accountId: 'acc-1',
  name: 'Norte',
  description: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  fields: [{ fieldId: 'f-1', field: { name: 'La Loma', hectares: 120.5 } }],
};

describe('ProductiveUnitService (KAN-73)', () => {
  let prisma: any;
  let service: ProductiveUnitService;

  beforeEach(() => {
    prisma = {
      productiveUnit: {
        create: jest.fn().mockResolvedValue(row),
        findMany: jest.fn().mockResolvedValue([row]),
        findFirst: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue(row),
        delete: jest.fn().mockResolvedValue(row),
      },
      field: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'f-1', archivedAt: null },
          { id: 'f-2', archivedAt: null },
        ]),
      },
    };
    const repository = new ProductiveUnitRepository(prisma);
    service = new ProductiveUnitService(repository, new ProductiveUnitBusiness(repository));
  });

  it('creates the unit with its fields (no repeats) and answers name and hectares of each field', async () => {
    const result = await service.create({ name: 'Norte', fieldIds: ['f-1', 'f-2', 'f-1'] }, admin);
    expect(prisma.productiveUnit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { name: 'Norte', accountId: 'acc-1', fields: { create: [{ fieldId: 'f-1' }, { fieldId: 'f-2' }] } },
      }),
    );
    expect(result.fields).toEqual([{ fieldId: 'f-1', fieldName: 'La Loma', hectares: 120.5 }]);
  });

  it('rejects fields of another account without writing', async () => {
    prisma.field.findMany.mockResolvedValue([{ id: 'f-1', archivedAt: null }]);
    await expect(service.create({ name: 'Norte', fieldIds: ['f-1', 'f-9'] }, admin)).rejects.toMatchObject({
      code: BusinessErrorCode.INVALID_REFERENCE,
      details: { fieldIds: ['f-9'] },
    });
    expect(prisma.field.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1', id: { in: ['f-1', 'f-9'] } } }),
    );
    expect(prisma.productiveUnit.create).not.toHaveBeenCalled();
  });

  it('an archived field cannot be added, but can stay in a unit that had it', async () => {
    prisma.field.findMany.mockResolvedValue([
      { id: 'f-1', archivedAt: new Date() },
      { id: 'f-2', archivedAt: new Date() },
    ]);
    await expect(service.update('pu-1', { fieldIds: ['f-1', 'f-2'] }, admin)).rejects.toMatchObject({
      code: BusinessErrorCode.RECORD_ARCHIVED,
      details: { fieldIds: ['f-2'] },
    });
    await service.update('pu-1', { fieldIds: ['f-1'] }, admin);
    expect(prisma.productiveUnit.update.mock.calls[0][0].data).toEqual({
      fields: { deleteMany: {}, create: [{ fieldId: 'f-1' }] },
    });
  });

  it('another account unit is 404', async () => {
    prisma.productiveUnit.findFirst.mockResolvedValue(null);
    await expect(service.remove('pu-9', admin)).rejects.toThrow(NotFoundException);
    expect(prisma.productiveUnit.delete).not.toHaveBeenCalled();
  });
});
