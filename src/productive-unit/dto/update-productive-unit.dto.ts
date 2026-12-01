import { PartialType } from '@nestjs/mapped-types';
import { CreateProductiveUnitDto } from './create-productive-unit.dto';
export class UpdateProductiveUnitDto extends PartialType(CreateProductiveUnitDto) {}
