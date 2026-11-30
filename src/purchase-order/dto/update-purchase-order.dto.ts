import { PartialType } from '@nestjs/mapped-types';
import { CreatePurchaseOrderDto } from './create-purchase-order.dto';

/** Sending `items` replaces every line of the order; leaving it out keeps them. */
export class UpdatePurchaseOrderDto extends PartialType(CreatePurchaseOrderDto) {}
