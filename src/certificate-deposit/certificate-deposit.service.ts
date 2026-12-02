import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CertificateDepositRepository } from './certificate-deposit.repository';
import { CertificateDepositBusiness } from './businessLogic/certificate-deposit.business';
import { CreateCertificateDepositDto } from './dto/create-certificate-deposit.dto';
import { CertificateDepositQueryDto } from './dto/certificate-deposit-query.dto';
import { CertificateDepositDto, toCertificateDepositDto } from './dto/certificate-deposit.dto';

/**
 * Deposit certificates (KAN-73). Every operation is scoped to the caller (see account-scope);
 * the write lives in CertificateDepositBusiness.
 */
@Injectable()
export class CertificateDepositService {
  constructor(
    private readonly repository: CertificateDepositRepository,
    private readonly business: CertificateDepositBusiness,
  ) {}

  async create(dto: CreateCertificateDepositDto, caller: Caller, accountId?: string): Promise<CertificateDepositDto> {
    return toCertificateDepositDto(await this.business.create(resolveTargetAccount(caller, accountId), dto));
  }

  async findAll(caller: Caller, query: CertificateDepositQueryDto): Promise<CertificateDepositDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toCertificateDepositDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<CertificateDepositDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Deposit certificate ${id} not found`);
    return toCertificateDepositDto(found);
  }
}
