import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TransportDocumentController } from './transport-document.controller';
import { TransportDocumentRepository } from './transport-document.repository';
import { TransportDocumentService } from './transport-document.service';
import { TransportDocumentBusiness } from './businessLogic/transport-document.business';

/** Transport documents (cartas de porte, KAN-73). The business is exported for the deposit certificates. */
@Module({
  imports: [PrismaModule],
  controllers: [TransportDocumentController],
  providers: [TransportDocumentService, TransportDocumentRepository, TransportDocumentBusiness],
  exports: [TransportDocumentBusiness],
})
export class TransportDocumentModule {}
