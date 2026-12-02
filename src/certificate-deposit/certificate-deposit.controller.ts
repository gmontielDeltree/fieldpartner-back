import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { CertificateDepositService } from './certificate-deposit.service';
import { CreateCertificateDepositDto } from './dto/create-certificate-deposit.dto';
import { CertificateDepositQueryDto } from './dto/certificate-deposit-query.dto';

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
// No PATCH or DELETE (the screens never had them): a certificate already delivered the grain.
@Controller('certificate-deposits')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class CertificateDepositController {
  constructor(private readonly service: CertificateDepositService) {}

  /** Certificate + rows + documents DELIVERED + delivered grain, all or nothing. */
  @Post()
  create(
    @Body() dto: CreateCertificateDepositDto,
    @Query() query: AccountScopeQueryDto,
    @Req() req: Request & { caller: Caller },
  ) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: CertificateDepositQueryDto, @Req() req: Request & { caller: Caller }) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: Request & { caller: Caller }) {
    return this.service.findOne(id, req.caller);
  }
}
