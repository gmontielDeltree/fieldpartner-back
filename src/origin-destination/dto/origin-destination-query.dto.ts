import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

/** List filters: `q` keeps the names that start with it (case-insensitive). */
export class OriginDestinationQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q?: string;
}
