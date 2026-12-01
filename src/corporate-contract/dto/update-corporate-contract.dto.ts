import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateCorporateContractDto } from './create-corporate-contract.dto';

/** `code` is the business key the apps look the contract up by: it does not change. */
export class UpdateCorporateContractDto extends PartialType(OmitType(CreateCorporateContractDto, ['code'] as const)) {}
