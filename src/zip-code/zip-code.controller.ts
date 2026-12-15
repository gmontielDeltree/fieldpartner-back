import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Channels } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { CreateZipCodeDto } from './dto/create-zip-code.dto';
import { UpdateZipCodeDto } from './dto/update-zip-code.dto';
import { ZipCodeQueryDto } from './dto/zip-code-query.dto';
import { ZipCodeService } from './zip-code.service';

/** Global catalog (ex CouchDB zip-code-arg / zip-code-pry): read for anyone signed in. */
@UseGuards(RolesGuard)
@Controller('zip-codes')
export class ZipCodeController {
  constructor(private readonly zipCodeService: ZipCodeService) {}

  @Post()
  @Roles(UserRole.GENERAL_ADMIN)
  @Channels(Channel.Backoffice)
  create(@Body() dto: CreateZipCodeDto) {
    return this.zipCodeService.create(dto);
  }

  /** `?countryCode=AR&code=7000` → the localities of that code (both required). */
  @Get()
  findAll(@Query() query: ZipCodeQueryDto) {
    return this.zipCodeService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.zipCodeService.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.GENERAL_ADMIN)
  @Channels(Channel.Backoffice)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateZipCodeDto) {
    return this.zipCodeService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.GENERAL_ADMIN)
  @Channels(Channel.Backoffice)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.zipCodeService.remove(id);
  }
}
