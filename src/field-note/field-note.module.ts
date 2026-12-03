import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LotRecordRepository } from '../common/lot-record/lot-record.repository';
import { FieldNoteController } from './field-note.controller';
import { FieldNoteRepository } from './field-note.repository';
import { FieldNoteService } from './field-note.service';
import { FieldNoteBusiness } from './businessLogic/field-note.business';

/** Field tours of the lots with their inspection points (KAN-76 phase 4): route /field-notes. */
@Module({
  imports: [PrismaModule],
  controllers: [FieldNoteController],
  providers: [FieldNoteService, FieldNoteRepository, FieldNoteBusiness, LotRecordRepository],
})
export class FieldNoteModule {}
