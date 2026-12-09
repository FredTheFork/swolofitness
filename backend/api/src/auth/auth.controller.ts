import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentPrincipal } from '../common/http/decorators.js';
import { AllowUnverified, Public, RateLimit } from '../common/http/decorators.js';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { AuthService, type IssuedTokens } from './auth.service.js';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SocialAuthDto,
  VerifyEmailDto,
} from './dto.js';

const AUTH_LIMIT = { limit: 10, windowSeconds: 60 } as const;
const VERIFY_LIMIT = { limit: 30, windowSeconds: 60 } as const;

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('register')
  @HttpCode(201)
  register(@Body() dto: RegisterDto): Promise<IssuedTokens> {
    return this.auth.register(dto);
  }

  @Public()
  @RateLimit(VERIFY_LIMIT)
  @Post('verify-email')
  @HttpCode(200)
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<{ verified: boolean; email_changed: boolean }> {
    return this.auth.verifyEmail(dto);
  }

  @Public()
  @RateLimit({ limit: 5, windowSeconds: 900 })
  @Post('verify-email/resend')
  @HttpCode(202)
  resendVerification(@Body() dto: ResendVerificationDto): Promise<{ status: 'accepted' }> {
    return this.auth.resendVerification(dto);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto): Promise<IssuedTokens> {
    return this.auth.login(dto);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto): Promise<IssuedTokens> {
    return this.auth.refresh(dto);
  }

  @AllowUnverified()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.auth.logout(principal.userId, principal.sessionId);
  }

  @AllowUnverified()
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.auth.logoutAll(principal.userId);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('apple')
  @HttpCode(200)
  apple(@Body() dto: SocialAuthDto): Promise<IssuedTokens> {
    return this.auth.socialSignIn('apple', dto);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('google')
  @HttpCode(200)
  google(@Body() dto: SocialAuthDto): Promise<IssuedTokens> {
    return this.auth.socialSignIn('google', dto);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body() dto: ForgotPasswordDto): Promise<{ status: 'accepted' }> {
    return this.auth.forgotPassword(dto);
  }

  @Public()
  @RateLimit(AUTH_LIMIT)
  @Post('password/reset')
  @HttpCode(204)
  async reset(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.auth.resetPassword(dto);
  }
}
