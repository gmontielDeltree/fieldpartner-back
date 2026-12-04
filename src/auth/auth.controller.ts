import {
  Body,
  Controller,
  Headers,
  Post,
  Request,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthPrincipal, AuthService } from './auth.service';
import { Public } from './public.decorator';
import { LoginRequestDto } from './dto/login.request.dto';
import { NewPasswordRequestDto } from './dto/new-password.request.dto';
import { RefreshTokenRequestDto } from './dto/refresh-token.request.dto';
import { ChangePasswordRequestDto } from './dto/change-password.request.dto';
import { ForgotPasswordRequestDto } from './dto/forgot-password.request.dto';
import { ConfirmForgotPasswordRequestDto } from './dto/confirm-forgot-password.request.dto';
import { ConfirmSignUpRequestDto } from './dto/confirm-sign-up.request.dto';
import { ResendVerificationCodeRequestDto } from './dto/resend-verification-code.request.dto';
import { CheckEmailDto } from './dto/check-email.dto';

/**
 * Public registration (`/auth/register` in fieldpartner-auth) is deprecated: accounts and
 * users are created from the backoffice, or by an account ADMIN through `POST /users`.
 */
/**
 * Rate limits per IP and per route (the throttler keys by controller + handler):
 * - strict (AUTH_STRICT_LIMIT) on everything that checks a password or a code, or sends an email:
 *   curbs credential stuffing / brute force on login, forgot/confirm, complete-new-password…;
 * - lenient (AUTH_SESSION_LIMIT) on `refresh` and `check-email`, which the fronts call on their own
 *   (every token renewal, every keystroke of a form): with 10/min a user with several tabs got 429.
 */
export const AUTH_STRICT_LIMIT = { default: { limit: 10, ttl: 60_000 } };
export const AUTH_SESSION_LIMIT = { default: { limit: 60, ttl: 60_000 } };

@Throttle(AUTH_STRICT_LIMIT)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  async login(@Headers('channel') channel: string, @Body() dto: LoginRequestDto) {
    return this.authService.login(dto, channel);
  }

  /** Step 2 of first login: set permanent password after FORCE_CHANGE_PASSWORD challenge. */
  @Public()
  @Post('complete-new-password')
  async completeNewPassword(@Headers('channel') channel: string, @Body() dto: NewPasswordRequestDto) {
    return this.authService.completeNewPassword(dto, channel);
  }

  @Public()
  @Throttle(AUTH_SESSION_LIMIT)
  @Post('refresh')
  async refresh(@Headers('channel') channel: string | undefined, @Body() dto: RefreshTokenRequestDto) {
    return this.authService.refresh(dto.refreshToken, channel);
  }

  // Protected by the global JwtAuthGuard (no @Public()). A body (the legacy front sends
  // `cognitoId`) is ignored: the user comes from the token.
  @Post('logout')
  async logout(@Request() req: { user: AuthPrincipal }) {
    await this.authService.logout(req.user);
    return { message: 'Logout exitoso' };
  }

  // Protected by the global JwtAuthGuard (no @Public()).
  @Post('change-password')
  async changePassword(@Request() req, @Body() dto: ChangePasswordRequestDto) {
    const accessToken = req.headers.authorization?.replace('Bearer ', '');
    if (!accessToken) throw new UnauthorizedException();
    await this.authService.changePassword(accessToken, dto);
    return { message: 'Contraseña actualizada exitosamente' };
  }

  @Public()
  @Post('forgot-password')
  async forgotPassword(@Headers('channel') channel: string | undefined, @Body() dto: ForgotPasswordRequestDto) {
    return this.authService.forgotPassword(dto.email, channel);
  }

  @Public()
  @Post('confirm-forgot-password')
  async confirmForgotPassword(
    @Headers('channel') channel: string | undefined,
    @Body() dto: ConfirmForgotPasswordRequestDto,
  ) {
    await this.authService.confirmForgotPassword(dto, channel);
    return { message: 'Contraseña actualizada exitosamente' };
  }

  /** Email confirmation of a user that login answered with USER_NOT_CONFIRMED. */
  @Public()
  @Post('confirm')
  async confirmSignUp(@Headers('channel') channel: string | undefined, @Body() dto: ConfirmSignUpRequestDto) {
    await this.authService.confirmSignUp(dto, channel);
    return { message: 'Email confirmado: ya podés iniciar sesión' };
  }

  @Public()
  @Post('resend-verification-code')
  async resendVerificationCode(
    @Headers('channel') channel: string | undefined,
    @Body() dto: ResendVerificationCodeRequestDto,
  ) {
    return this.authService.resendVerificationCode(dto.email, channel);
  }

  // Protected by the global JwtAuthGuard (no @Public()).
  @Throttle(AUTH_SESSION_LIMIT)
  @Post('check-email')
  async checkEmail(@Body() dto: CheckEmailDto) {
    const exists = await this.authService.checkEmailExists(dto.email);
    return { exists };
  }
}
