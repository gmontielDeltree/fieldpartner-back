import { PartialType } from '@nestjs/mapped-types';
import { CreateTransportDocumentDto } from './create-transport-document.dto';

/** Any field of the form; a DELIVERED document is not editable (409). */
export class UpdateTransportDocumentDto extends PartialType(CreateTransportDocumentDto) {}
