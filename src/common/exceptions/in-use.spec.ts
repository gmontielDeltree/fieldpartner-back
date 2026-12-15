import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from './business.exception';
import { deleteUnlessInUse } from './in-use';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('db error', { code, clientVersion: 'test' });

describe('deleteUnlessInUse', () => {
  it('answers what the delete returns', async () => {
    expect(await deleteUnlessInUse(async () => 'deleted', 'en uso')).toBe('deleted');
  });

  it('P2003 (still referenced) is a 409 RECORD_IN_USE with the given message, without ids', async () => {
    const error = await deleteUnlessInUse(() => Promise.reject(prismaError('P2003')), 'No se puede borrar el vehículo').catch((e) => e);
    expect(error).toBeInstanceOf(BusinessException);
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({ code: 'RECORD_IN_USE', message: 'No se puede borrar el vehículo' });
  });

  it('takes another code (catalogs: CATALOG_IN_USE)', async () => {
    const error = await deleteUnlessInUse(
      () => Promise.reject(prismaError('P2003')),
      'No se puede borrar el país',
      BusinessErrorCode.CATALOG_IN_USE,
    ).catch((e) => e);
    expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'CATALOG_IN_USE' }));
  });

  it('any other error goes through as is', async () => {
    const original = prismaError('P2025');
    await expect(deleteUnlessInUse(() => Promise.reject(original), 'x')).rejects.toBe(original);
  });
});
