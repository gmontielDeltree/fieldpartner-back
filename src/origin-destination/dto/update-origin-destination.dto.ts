import { PartialType } from '@nestjs/mapped-types';
import { CreateOriginDestinationDto } from './create-origin-destination.dto';
export class UpdateOriginDestinationDto extends PartialType(CreateOriginDestinationDto) {}
