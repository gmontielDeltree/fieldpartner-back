import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Caller, RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { AccountScopeQueryDto } from '../common/dto/account-scope-query.dto';
import { FieldNoteService } from './field-note.service';
import { CreateFieldNoteDto, FieldNoteQueryDto, UpdateFieldNoteDto } from './dto/field-note-input.dto';

type CallerRequest = Request & { caller: Caller };

// Per-account data: RolesGuard resolves req.caller; the service scopes every query to it.
@Controller('field-notes')
@UseGuards(RolesGuard)
@Roles(...ACCOUNT_DATA_ROLES)
export class FieldNoteController {
  constructor(private readonly service: FieldNoteService) {}

  /** Tour + its points in one write; closed campaign 409. */
  @Post()
  create(@Body() dto: CreateFieldNoteDto, @Query() query: AccountScopeQueryDto, @Req() req: CallerRequest) {
    return this.service.create(dto, req.caller, query.accountId);
  }

  @Get()
  findAll(@Query() query: FieldNoteQueryDto, @Req() req: CallerRequest) {
    return this.service.findAll(req.caller, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.findOne(id, req.caller);
  }

  /** `points` replaces the stored points whole. */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateFieldNoteDto, @Req() req: CallerRequest) {
    return this.service.update(id, dto, req.caller);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: CallerRequest) {
    return this.service.remove(id, req.caller);
  }
}
