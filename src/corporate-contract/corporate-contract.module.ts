import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CorporateContractController } from './corporate-contract.controller';
import { CorporateContractRepository } from './corporate-contract.repository';
import { CorporateContractService } from './corporate-contract.service';
import { CorporateContractBusiness } from './businessLogic/corporate-contract.business';

@Module({
  imports: [PrismaModule],
  controllers: [CorporateContractController],
  providers: [CorporateContractService, CorporateContractRepository, CorporateContractBusiness],
})
export class CorporateContractModule {}
