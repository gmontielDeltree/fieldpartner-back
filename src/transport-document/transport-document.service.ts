import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { TransportDocumentRepository } from './transport-document.repository';
import { TransportDocumentBusiness } from './businessLogic/transport-document.business';
import { CreateTransportDocumentDto } from './dto/create-transport-document.dto';
import { UpdateTransportDocumentDto } from './dto/update-transport-document.dto';
import { TransportDocumentQueryDto } from './dto/transport-document-query.dto';
import { TransportDocumentDto, toTransportDocumentDto } from './dto/transport-document.dto';

/**
 * Transport documents (KAN-73). Every operation is scoped to the caller (see account-scope);
 * the writes live in TransportDocumentBusiness.
 */
@Injectable()
export class TransportDocumentService {
  constructor(
    private readonly repository: TransportDocumentRepository,
    private readonly business: TransportDocumentBusiness,
  ) {}

  async create(dto: CreateTransportDocumentDto, caller: Caller, accountId?: string): Promise<TransportDocumentDto> {
    return toTransportDocumentDto(await this.business.create(resolveTargetAccount(caller, accountId), dto));
  }

  async findAll(caller: Caller, query: TransportDocumentQueryDto): Promise<TransportDocumentDto[]> {
    const { accountId, ...filter } = query;
    const rows = await this.repository.findAll(resolveTargetAccount(caller, accountId), filter);
    return rows.map(toTransportDocumentDto);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(id: string, caller: Caller): Promise<TransportDocumentDto> {
    const found = await this.repository.findOne(id, accountFilter(caller));
    if (!found) throw new NotFoundException(`Transport document ${id} not found`);
    return toTransportDocumentDto(found);
  }

  async update(id: string, dto: UpdateTransportDocumentDto, caller: Caller): Promise<TransportDocumentDto> {
    return toTransportDocumentDto(await this.business.update(id, accountFilter(caller), dto));
  }

  async deliver(ids: string[], caller: Caller, accountId?: string): Promise<TransportDocumentDto[]> {
    const rows = await this.business.deliver(resolveTargetAccount(caller, accountId), ids);
    return rows.map(toTransportDocumentDto);
  }
}
