import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SocialEntityController } from './social-entity.controller';
import { SocialEntityRepository } from './social-entity.repository';
import { SocialEntityService } from './social-entity.service';

@Module({
  imports: [PrismaModule],
  controllers: [SocialEntityController],
  providers: [SocialEntityService, SocialEntityRepository],
})
export class SocialEntityModule {}
