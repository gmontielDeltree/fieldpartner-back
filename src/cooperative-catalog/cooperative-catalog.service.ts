import { Injectable, NotFoundException } from '@nestjs/common';
import { Caller } from '../auth/roles.guard';
import { accountFilter, resolveTargetAccount } from '../auth/account-scope';
import { CooperativeCatalogRepository } from './cooperative-catalog.repository';
import { CooperativeCatalogBusiness } from './businessLogic/cooperative-catalog.business';
import { CooperativeCatalogDto, CooperativeCatalogKind } from './dto/cooperative-catalog.dto';
import {
  CreateCooperativeCatalogDto,
  UpdateCooperativeCatalogDto,
} from './dto/create-cooperative-catalog.dto';

/** Zones and categories of a cooperative: every operation is scoped to the caller's account. */
@Injectable()
export class CooperativeCatalogService {
  constructor(
    private readonly repository: CooperativeCatalogRepository,
    private readonly business: CooperativeCatalogBusiness,
  ) {}

  create(
    kind: CooperativeCatalogKind,
    dto: CreateCooperativeCatalogDto,
    caller: Caller,
    accountId?: string,
  ): Promise<CooperativeCatalogDto> {
    return this.business.create(kind, resolveTargetAccount(caller, accountId), dto);
  }

  async findAll(
    kind: CooperativeCatalogKind,
    caller: Caller,
    accountId?: string,
  ): Promise<CooperativeCatalogDto[]> {
    const target = resolveTargetAccount(caller, accountId);
    await this.business.assertCooperative(target);
    return this.repository.findAll(kind, target);
  }

  /** 404 both when it does not exist and when it belongs to another account. */
  async findOne(kind: CooperativeCatalogKind, id: string, caller: Caller): Promise<CooperativeCatalogDto> {
    const item = await this.repository.findOne(kind, id, accountFilter(caller));
    if (!item) throw new NotFoundException(`Cooperative ${kind} ${id} not found`);
    return item;
  }

  async update(
    kind: CooperativeCatalogKind,
    id: string,
    dto: UpdateCooperativeCatalogDto,
    caller: Caller,
  ): Promise<CooperativeCatalogDto> {
    await this.findOne(kind, id, caller);
    return this.business.update(kind, id, dto);
  }

  async remove(kind: CooperativeCatalogKind, id: string, caller: Caller): Promise<CooperativeCatalogDto> {
    await this.findOne(kind, id, caller);
    return this.business.remove(kind, id);
  }
}
