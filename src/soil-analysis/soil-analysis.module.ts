import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LotRecordRepository } from '../common/lot-record/lot-record.repository';
import { SoilAnalysisController } from './soil-analysis.controller';
import { SoilAnalysisRepository } from './soil-analysis.repository';
import { SoilAnalysisService } from './soil-analysis.service';
import { SoilAnalysisBusiness } from './businessLogic/soil-analysis.business';

/** Soil analyses of the lots with their values and files (KAN-76 phase 4): route /soil-analyses. */
@Module({
  imports: [PrismaModule],
  controllers: [SoilAnalysisController],
  providers: [SoilAnalysisService, SoilAnalysisRepository, SoilAnalysisBusiness, LotRecordRepository],
})
export class SoilAnalysisModule {}
