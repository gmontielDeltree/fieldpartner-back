import { HttpStatus, Injectable } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { CorporateContractRepository } from '../corporate-contract.repository';
import { CorporateContractCompanyInputDto } from '../dto/create-corporate-contract.dto';
import { assertParticipations } from './corporate-contract.rules';

const invalidReference = (message: string, details?: unknown) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, message, HttpStatus.BAD_REQUEST, details);

/**
 * The references of a corporate contract: its campaign and its companies must be of the same
 * account, and the percentages follow `assertParticipations`.
 */
@Injectable()
export class CorporateContractBusiness {
  constructor(private readonly repository: CorporateContractRepository) {}

  async assertReferences(
    accountId: string,
    campaignId: string | null | undefined,
    companies: CorporateContractCompanyInputDto[] | undefined,
  ): Promise<void> {
    if (companies) assertParticipations(companies);
    if (campaignId && !(await this.repository.campaignExists(accountId, campaignId))) {
      throw invalidReference('La campaña indicada no existe en la cuenta');
    }
    if (!companies?.length) return;
    const wanted = companies.map((line) => line.companyId);
    const found = new Set(await this.repository.companyIdsOf(accountId, wanted));
    const unknown = wanted.filter((id) => !found.has(id));
    if (unknown.length) throw invalidReference('Hay sociedades que no existen en la cuenta', { companyIds: unknown });
  }
}
