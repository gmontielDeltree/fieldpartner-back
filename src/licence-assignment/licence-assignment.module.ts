import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CognitoModule } from '../cognito/cognito.module';
import { LicenceAssignmentController } from './licence-assignment.controller';
import { LicenceAssignmentService } from './licence-assignment.service';
import { LicenceAssignmentRepository } from './licence-assignment.repository';
import { LicenceAssignmentBusiness } from './businessLogic/licence-assignment.business';

/** Seats of a cooperative (Cat B/C) assigned to producers, each with its own Cat A account (KAN-60). */
@Module({
  imports: [PrismaModule, CognitoModule],
  controllers: [LicenceAssignmentController],
  providers: [LicenceAssignmentService, LicenceAssignmentRepository, LicenceAssignmentBusiness],
})
export class LicenceAssignmentModule {}
