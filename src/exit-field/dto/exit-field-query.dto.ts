import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

/** List filters (all optional). */
export class ExitFieldQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaignId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cropId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  zafra?: string;
}
