import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { EmailService } from './email.service.js';
import { SocialTokenVerifier } from './social-verifier.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, EmailService, SocialTokenVerifier],
  exports: [AuthService, SocialTokenVerifier, EmailService],
})
export class AuthModule {}
