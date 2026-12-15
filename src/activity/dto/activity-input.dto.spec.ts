import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

// @nestjs/mapped-types is ESM only: Jest cannot load it (see CLAUDE.md § 3).
jest.mock('@nestjs/mapped-types', () => ({ PartialType: (base: new () => unknown) => class extends (base as any) {} }));
import { CreateActivityDto } from './activity-input.dto';

const statusErrors = async (status: unknown) =>
  (await validate(plainToInstance(CreateActivityDto, { status }))).filter((e) => e.property === 'status').length;

describe('CreateActivityDto status (KAN-76)', () => {
  it('PLANNED and SCHEDULED come from the body; EXECUTED only through POST /activities/:id/execute', async () => {
    expect(await statusErrors('PLANNED')).toBe(0);
    expect(await statusErrors('SCHEDULED')).toBe(0);
    expect(await statusErrors('EXECUTED')).toBe(1);
    expect(await statusErrors('DONE')).toBe(1);
  });
});
