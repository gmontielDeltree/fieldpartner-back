import { NormalizeEmail } from '../../common/dto/normalize-email';
import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class NewPasswordRequestDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  session: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  newPassword: string;
}
