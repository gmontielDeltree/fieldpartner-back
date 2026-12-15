import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { deleteUnlessInUse } from '../common/exceptions/in-use';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CompanyRepository } from './company.repository';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { CompanyDto } from './dto/company.dto';

/**
 * Companies of the account (KAN-73). Every operation is scoped to the caller (see account-scope).
 * The CUIT is unique per account (P2002 → 409); deleting one that a contract still uses fails
 * with 409.
 */
@Injectable()
export class CompanyService {
  constructor(private readonly repository: CompanyRepository) {}

  create(dto: CreateCompanyDto, caller: Caller, accountId?: string): Promise<CompanyDto> {
    return this.repository.create(resolveTargetAccount(caller, accountId), dto);
  }

  findAll(caller: Caller, accountId?: string): Promise<CompanyDto[]> {
    return this.repository.findAll(resolveTargetAccount(caller, accountId));
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CompanyDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Company ${id} not found`);
    return found;
  }

  async update(id: string, dto: UpdateCompanyDto, caller: Caller): Promise<CompanyDto> {
    await this.findOne(id, caller);
    return this.repository.update(id, dto);
  }

  async remove(id: string, caller: Caller): Promise<CompanyDto> {
    await this.findOne(id, caller);
    // Still referenced (FK RESTRICT): 409 RECORD_IN_USE instead of the filter's generic answer.
    return deleteUnlessInUse(
      () => this.repository.remove(id),
      'No se puede borrar la sociedad: la usan contratos u otros registros de la cuenta',
    );
  }
}
