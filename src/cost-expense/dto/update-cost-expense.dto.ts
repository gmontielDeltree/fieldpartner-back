import { PartialType } from '@nestjs/mapped-types';
import { CreateCostExpenseDto } from './create-cost-expense.dto';
export class UpdateCostExpenseDto extends PartialType(CreateCostExpenseDto) {}
