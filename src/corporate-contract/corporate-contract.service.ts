import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CorporateContractRepository } from './corporate-contract.repository';
import { CorporateContractBusiness } from './businessLogic/corporate-contract.business';
import { CreateCorporateContractDto } from './dto/create-corporate-contract.dto';
import { UpdateCorporateContractDto } from './dto/update-corporate-contract.dto';
import { CorporateContractDto, toCorporateContractDto } from './dto/corporate-contract.dto';

/**
 * Corporate contracts (KAN-73). Every operation is scoped to the caller (see account-scope). The
 * code is unique per account (P2002 → 409) and immutable; the companies travel with the contract.
 */
@Injectable()
export class CorporateContractService {
  constructor(
    private readonly repository: CorporateContractRepository,
    private readonly business: CorporateContractBusiness,
  ) {}

  async create(dto: CreateCorporateContractDto, caller: Caller, accountId?: string): Promise<CorporateContractDto> {
    const target = resolveTargetAccount(caller, accountId);
    await this.business.assertReferences(target, dto.campaignId, dto.companies);
    return toCorporateContractDto(await this.repository.create(target, dto));
  }

  async findAll(caller: Caller, accountId?: string, code?: string): Promise<CorporateContractDto[]> {
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), code);
    return rows.map(toCorporateContractDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CorporateContractDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Corporate contract ${id} not found`);
    return toCorporateContractDto(found);
  }

  async update(id: string, dto: UpdateCorporateContractDto, caller: Caller): Promise<CorporateContractDto> {
    const current = await this.findOne(id, caller);
    await this.business.assertReferences(current.accountId, dto.campaignId, dto.companies);
    return toCorporateContractDto(await this.repository.update(id, dto));
  }

  async remove(id: string, caller: Caller): Promise<CorporateContractDto> {
    await this.findOne(id, caller);
    try {
      return toCorporateContractDto(await this.repository.remove(id));
    } catch (error) {
      // The global filter maps P2003 to 400 "missing reference"; here it means "still in use".
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException(`Corporate contract ${id} is used by other records`);
      }
      throw error;
    }
  }
}
