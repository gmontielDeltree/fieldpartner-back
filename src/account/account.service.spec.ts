import { NotFoundException } from '@nestjs/common';
import { AccountStatus } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AccountService } from './account.service';
import { UpdateAccountDto } from './dto/update-account.dto';

/**
 * Account status (backoffice, GENERAL_ADMIN): PATCH /accounts/:id sets it with no transition rule.
 * Its effect is in AuthBusiness (only ACTIVE logs in; any other state cuts the next request).
 */
describe('AccountService — status', () => {
  let repository: { findOne: jest.Mock; update: jest.Mock; remove: jest.Mock };
  let service: AccountService;

  beforeEach(() => {
    repository = {
      findOne: jest.fn().mockResolvedValue({ id: 'acc-1', status: AccountStatus.ACTIVE }),
      update: jest.fn(async (id, dto) => ({ id, ...dto })),
      remove: jest.fn(),
    };
    service = new AccountService(repository as any, {} as any);
  });

  it.each([
    [AccountStatus.ACTIVE, AccountStatus.SUSPENDED],
    [AccountStatus.SUSPENDED, AccountStatus.ACTIVE],
    [AccountStatus.ACTIVE, AccountStatus.CANCELLED],
    [AccountStatus.PENDING, AccountStatus.ACTIVE],
  ])('%s → %s goes straight to the repository (no transition rule today)', async (from, to) => {
    repository.findOne.mockResolvedValue({ id: 'acc-1', status: from });
    expect(await service.update('acc-1', { status: to })).toEqual({ id: 'acc-1', status: to });
    expect(repository.update).toHaveBeenCalledWith('acc-1', { status: to });
  });

  it('a missing account is a 404 and nothing is written', async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.update('acc-x', { status: AccountStatus.INACTIVE })).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('the body only takes a known status', async () => {
    const errors = await validate(plainToInstance(UpdateAccountDto, { status: 'BLOCKED' }));
    expect(errors.map((e) => e.property)).toEqual(['status']);
  });
});
