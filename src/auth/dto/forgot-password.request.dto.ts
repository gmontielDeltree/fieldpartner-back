import { NormalizeEmail } from '../../common/dto/normalize-email';
import { IsEmail, IsNotEmpty } from 'class-validator';

export class ForgotPasswordRequestDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;
}
