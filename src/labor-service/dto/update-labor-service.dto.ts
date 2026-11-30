import { PartialType } from '@nestjs/mapped-types';
import { CreateLaborServiceDto } from './create-labor-service.dto';
export class UpdateLaborServiceDto extends PartialType(CreateLaborServiceDto) {}
