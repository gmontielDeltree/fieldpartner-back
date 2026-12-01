import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

export class CorporateContractQueryDto extends AccountScopeQueryDto {
  /** Exact contract code. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;
}
