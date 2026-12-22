import { NormalizeEmail } from '../../common/dto/normalize-email';
import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ConfirmForgotPasswordRequestDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  code: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  newPassword: string;
}
