import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { IsEmail, IsString, Length } from 'class-validator';
import { hmacHex, randomToken, type AppConfig } from '@swolo/platform';
import { AppError } from '../common/app-error.js';
import { Public, RateLimit } from '../common/http/decorators.js';
import { APP_CONFIG } from '../tokens.js';
import { EmailService } from '../auth/email.service.js';
import { DeletionService } from './deletion.service.js';

class ExternalDeletionRequestDto {
  @IsEmail()
  email!: string;
}

class ExternalDeletionConfirmDto {
  @IsString()
  @Length(16, 512)
  token!: string;
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Delete your SWOLO account</title>
<style>
 body{font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1.25rem;color:#111}
 h1{font-size:1.6rem} .muted{color:#555} button{font:inherit;padding:.6rem 1rem;margin-top:.5rem;cursor:pointer}
 input{font:inherit;padding:.55rem;width:100%;box-sizing:border-box;margin:.35rem 0}
 .box{border:1px solid #ddd;border-radius:.5rem;padding:1.25rem;margin-top:1.5rem}
</style></head><body>
<h1>Delete your SWOLO account</h1>
<p>Enter the email address on your account. We will send a one-time confirmation link.
Nothing is deleted until that link is confirmed, so a request alone cannot remove someone else's account.</p>
<div class="box" id="requestBox">
  <label for="email">Account email</label>
  <input id="email" type="email" autocomplete="email" required>
  <button id="send">Request deletion</button>
  <p id="status" class="muted" role="status"></p>
</div>
<div class="box" id="confirmBox" hidden>
  <p>Confirming permanently deletes your profile, content, media and account data. Financial and
  moderation records required by law may be retained without your profile data.</p>
  <button id="confirm">Permanently delete my account</button>
  <p id="confirmStatus" class="muted" role="status"></p>
</div>
<p class="muted">You can also delete your account in the app under Settings → Account.</p>
<script>
const params = new URLSearchParams(location.search);
const token = params.get('token');
const requestBox = document.getElementById('requestBox');
const confirmBox = document.getElementById('confirmBox');
const status = document.getElementById('status');
const confirmStatus = document.getElementById('confirmStatus');
if (token) { requestBox.hidden = true; confirmBox.hidden = false; }
document.getElementById('send').addEventListener('click', async () => {
  const email = document.getElementById('email').value.trim();
  if (!email) { status.textContent = 'Enter your email address.'; return; }
  const response = await fetch('/v1/account/deletion-requests', {
    method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({ email })
  });
  status.textContent = response.ok
    ? 'If that account exists, a confirmation email is on its way.'
    : 'The request could not be accepted. Check the address and try again.';
});
document.getElementById('confirm').addEventListener('click', async () => {
  const response = await fetch('/v1/account/deletion-requests/confirm', {
    method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({ token })
  });
  confirmStatus.textContent = response.ok
    ? 'Your account and associated data have been deleted.'
    : 'This confirmation link is invalid or has expired.';
});
</script>
</body></html>`;

@Controller()
export class ExternalDeletionController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly deletion: DeletionService,
    private readonly email: EmailService,
  ) {}

  private hash(token: string): string {
    return hmacHex(this.config.refreshTokenPepper, token);
  }

  @Public()
  @Get('account-deletion')
  @Header(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'",
  )
  @Header('Cache-Control', 'no-store')
  page(): string {
    return PAGE;
  }

  @Public()
  @RateLimit({ limit: 5, windowSeconds: 900 })
  @Post('v1/account/deletion-requests')
  @HttpCode(202)
  async request(@Body() dto: ExternalDeletionRequestDto): Promise<{ status: 'accepted' }> {
    const token = randomToken(32);
    const exists = await this.deletion.requestExternalDeletion(
      dto.email.trim().toLowerCase(),
      this.hash(token),
    );
    if (exists) {
      await this.email.sendDeletionConfirmation(dto.email.trim().toLowerCase(), token);
    }
    return { status: 'accepted' };
  }

  @Public()
  @RateLimit({ limit: 10, windowSeconds: 900 })
  @Post('v1/account/deletion-requests/confirm')
  @HttpCode(204)
  async confirm(@Body() dto: ExternalDeletionConfirmDto): Promise<void> {
    const confirmed = await this.deletion.confirmExternalDeletion(
      this.hash(dto.token),
      this.config.deletionRequestTtlHours,
    );
    if (!confirmed) {
      throw new AppError(400, 'invalid_token', 'This deletion confirmation link is invalid or expired');
    }
  }
}
