import { PartialType } from '@nestjs/mapped-types';
import { CreateSocialEntityDto } from './create-social-entity.dto';
export class UpdateSocialEntityDto extends PartialType(CreateSocialEntityDto) {}
