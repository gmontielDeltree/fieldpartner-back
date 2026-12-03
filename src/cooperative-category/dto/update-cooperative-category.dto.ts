import { PartialType } from '@nestjs/mapped-types';
import { CreateCooperativeCategoryDto } from './create-cooperative-category.dto';

export class UpdateCooperativeCategoryDto extends PartialType(CreateCooperativeCategoryDto) {}
