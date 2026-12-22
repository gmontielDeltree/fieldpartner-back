import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ZipCodeController } from './zip-code.controller';
import { ZipCodeRepository } from './zip-code.repository';
import { ZipCodeService } from './zip-code.service';

@Module({
  imports: [PrismaModule],
  controllers: [ZipCodeController],
  providers: [ZipCodeService, ZipCodeRepository],
})
export class ZipCodeModule {}
