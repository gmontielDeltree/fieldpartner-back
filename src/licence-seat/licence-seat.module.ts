import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CognitoModule } from '../cognito/cognito.module';
import { LicenceSeatController } from './licence-seat.controller';
import { LicenceSeatRepository } from './licence-seat.repository';
import { LicenceSeatService } from './licence-seat.service';
import { LicenceSeatBusiness } from './businessLogic/licence-seat.business';

@Module({
  imports: [PrismaModule, CognitoModule],
  controllers: [LicenceSeatController],
  providers: [LicenceSeatService, LicenceSeatRepository, LicenceSeatBusiness],
})
export class LicenceSeatModule {}
