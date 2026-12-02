import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AccountScopeQueryDto } from '../../common/dto/account-scope-query.dto';

/** List filters: `coe` finds the certificate with that number. */
export class CertificateDepositQueryDto extends AccountScopeQueryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  coe?: string;
}
