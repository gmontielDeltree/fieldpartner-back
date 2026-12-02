import { PartialType } from '@nestjs/mapped-types';
import { CreateCampaignExpenseDto } from './create-campaign-expense.dto';

/** Any field; the line arrays that come replace the stored ones whole. Closed campaign → 409. */
export class UpdateCampaignExpenseDto extends PartialType(CreateCampaignExpenseDto) {}
