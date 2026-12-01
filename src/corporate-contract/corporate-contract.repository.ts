import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CorporateContractCompanyInputDto, CreateCorporateContractDto } from './dto/create-corporate-contract.dto';
import { UpdateCorporateContractDto } from './dto/update-corporate-contract.dto';
import { CORPORATE_CONTRACT_SELECT, CorporateContractRow } from './dto/corporate-contract.dto';

const companyRows = (companies: CorporateContractCompanyInputDto[]) =>
  companies.map((line) => ({
    companyId: line.companyId,
    participationPercentage: line.participationPercentage,
    activity: line.activity ?? null,
  }));

@Injectable()
export class CorporateContractRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One nested write: the contract and its companies go in together. P2002 = code taken (409). */
  create(accountId: string, dto: CreateCorporateContractDto): Promise<CorporateContractRow> {
    const { companies, ...columns } = dto;
    return this.prisma.corporateContract.create({
      data: { ...columns, accountId, companies: { create: companyRows(companies) } },
      select: CORPORATE_CONTRACT_SELECT,
    });
  }

  findAll(accountId: string, code?: string): Promise<CorporateContractRow[]> {
    return this.prisma.corporateContract.findMany({
      where: { accountId, ...(code && { code }) },
      select: CORPORATE_CONTRACT_SELECT,
      orderBy: [{ code: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<CorporateContractRow | null> {
    return this.prisma.corporateContract.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: CORPORATE_CONTRACT_SELECT,
    });
  }

  /** `companies`, when sent, replace the whole list in the same nested write. */
  update(id: string, dto: UpdateCorporateContractDto): Promise<CorporateContractRow> {
    const { companies, ...columns } = dto;
    return this.prisma.corporateContract.update({
      where: { id },
      data: {
        ...columns,
        ...(companies && { companies: { deleteMany: {}, create: companyRows(companies) } }),
      },
      select: CORPORATE_CONTRACT_SELECT,
    });
  }

  /** The companies go with it (cascade). P2003 when an expense line still points at it. */
  remove(id: string): Promise<CorporateContractRow> {
    return this.prisma.corporateContract.delete({ where: { id }, select: CORPORATE_CONTRACT_SELECT });
  }

  async campaignExists(accountId: string, campaignId: string): Promise<boolean> {
    return (await this.prisma.campaign.count({ where: { id: campaignId, accountId } })) > 0;
  }

  /** The subset of `ids` that are companies of the account. */
  async companyIdsOf(accountId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.company.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } });
    return rows.map((row) => row.id);
  }
}
