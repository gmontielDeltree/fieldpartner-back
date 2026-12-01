import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { COMPANY_SELECT, CompanyDto } from './dto/company.dto';

@Injectable()
export class CompanyRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** P2002 when the CUIT is already used in the account (the global filter answers 409). */
  create(accountId: string, dto: CreateCompanyDto): Promise<CompanyDto> {
    return this.prisma.company.create({ data: { ...dto, accountId }, select: COMPANY_SELECT });
  }

  /** Oldest first: the first one is the company created with the account. */
  findAll(accountId: string): Promise<CompanyDto[]> {
    return this.prisma.company.findMany({
      where: { accountId },
      select: COMPANY_SELECT,
      orderBy: [{ createdAt: 'asc' }, { fantasyName: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<CompanyDto | null> {
    return this.prisma.company.findFirst({ where: { id, ...(accountId && { accountId }) }, select: COMPANY_SELECT });
  }

  update(id: string, dto: UpdateCompanyDto): Promise<CompanyDto> {
    return this.prisma.company.update({ where: { id }, data: dto, select: COMPANY_SELECT });
  }

  /** P2003 when a contract still points at it (the service turns it into 409). */
  remove(id: string): Promise<CompanyDto> {
    return this.prisma.company.delete({ where: { id }, select: COMPANY_SELECT });
  }
}
