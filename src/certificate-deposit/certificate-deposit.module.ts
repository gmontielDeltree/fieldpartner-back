import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StockModule } from '../stock/stock.module';
import { TransportDocumentModule } from '../transport-document/transport-document.module';
import { CertificateDepositController } from './certificate-deposit.controller';
import { CertificateDepositRepository } from './certificate-deposit.repository';
import { CertificateDepositService } from './certificate-deposit.service';
import { CertificateDepositBusiness } from './businessLogic/certificate-deposit.business';

/** Deposit certificates with their transport documents and delivered grain (KAN-73). */
@Module({
  imports: [PrismaModule, StockModule, TransportDocumentModule],
  controllers: [CertificateDepositController],
  providers: [CertificateDepositService, CertificateDepositRepository, CertificateDepositBusiness],
})
export class CertificateDepositModule {}
