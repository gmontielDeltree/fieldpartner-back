import { NormalizeEmail } from '../../common/dto/normalize-email';
import { IsEmail, IsNotEmpty } from 'class-validator';

export class ResendVerificationCodeRequestDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;
}
