import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { TransportDocumentService } from './transport-document.service';
import { CreateTransportDocumentDto } from './dto/create-transport-document.dto';
import { UpdateTransportDocumentDto } from './dto/update-transport-document.dto';
import { DeliverTransportDocumentsDto } from './dto/deliver-transport-documents.dto';
import { TransportDocumentQueryDto } from './dto/transport-document-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
// No DELETE (the screen never had one).
@Controller('transport-documents')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class TransportDocumentController {
  constructor(private readonly service: TransportDocumentService) {}

  @Post()
  create(
    @Body() dto: CreateTransportDocumentDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  /** The documents of a deposit certificate become DELIVERED, all or none. */
  @Post('deliver')
  @HttpCode(HttpStatus.OK)
  deliver(
    @Body() dto: DeliverTransportDocumentsDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.deliver(dto.ids, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: TransportDocumentQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }

  /** A DELIVERED document is locked (409). */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTransportDocumentDto, @Req() req: Request & { caller: Caller }) {
    return this.service.update(id, dto, req.caller);
  }
}
