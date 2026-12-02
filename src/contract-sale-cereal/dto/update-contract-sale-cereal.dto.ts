import { PartialType } from '@nestjs/mapped-types';
import { CreateContractSaleCerealDto } from './create-contract-sale-cereal.dto';

/**
 * Edit a sale contract: the number never changes. `deliveryDates`, when it comes, is the full
 * list: the ones with `id` are kept (with what they delivered) and updated, the new ones are
 * added and the missing ones deleted.
 */
export class UpdateContractSaleCerealDto extends PartialType(CreateContractSaleCerealDto) {}
