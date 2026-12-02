import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

/** List filters: `documentNumber` finds the document with that number; `contractId` those of a contract. */
export class TransportDocumentQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  documentNumber?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contractId?: string;
}
