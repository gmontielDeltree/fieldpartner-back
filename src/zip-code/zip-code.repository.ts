import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateZipCodeDto } from './dto/create-zip-code.dto';
import { UpdateZipCodeDto } from './dto/update-zip-code.dto';
import { ZIP_CODE_SEARCH_LIMIT, ZIP_CODE_SELECT } from './dto/zip-code.dto';
import { ZipCodeQueryDto } from './dto/zip-code-query.dto';

@Injectable()
export class ZipCodeRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateZipCodeDto) {
    return this.prisma.zipCode.create({ select: ZIP_CODE_SELECT, data: dto });
  }

  search(query: ZipCodeQueryDto) {
    return this.prisma.zipCode.findMany({
      select: ZIP_CODE_SELECT,
      where: { countryCode: query.countryCode, code: query.code },
      orderBy: [{ locality: 'asc' }, { state: 'asc' }],
      take: ZIP_CODE_SEARCH_LIMIT,
    });
  }

  findOne(id: number) {
    return this.prisma.zipCode.findUnique({ select: ZIP_CODE_SELECT, where: { id } });
  }

  update(id: number, dto: UpdateZipCodeDto) {
    return this.prisma.zipCode.update({ select: ZIP_CODE_SELECT, where: { id }, data: dto });
  }

  remove(id: number) {
    return this.prisma.zipCode.delete({ select: ZIP_CODE_SELECT, where: { id } });
  }
}
