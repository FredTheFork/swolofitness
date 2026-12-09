import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  Cache,
  Database,
  constantTimeEqual,
  hmacHex,
  isAdult,
  randomToken,
  signAccessToken,
  uuidv7,
  type AppConfig,
} from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AuditService } from '../common/audit/audit.service.js';
import { AppError, Errors, type FieldIssue } from '../common/app-error.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import { APP_CONFIG } from '../tokens.js';
import { EmailService } from './email.service.js';
import { dummyPasswordHash, hashPassword, verifyPassword } from './password.js';
import { SocialTokenVerifier, type SocialProvider } from './social-verifier.js';
import type {
  ConsentDto,
  DeviceInfoDto,
  EmailChangeDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SocialAuthDto,
  UpdateMeDto,
  VerifyEmailDto,
} from './dto.js';

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;

export interface IssuedTokens {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly token_type: 'Bearer';
  readonly expires_in: number;
  readonly session_id: string;
  readonly device_id: string;
  readonly email_verified: boolean;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  status: 'active' | 'restricted' | 'suspended' | 'banned' | 'deactivated' | 'deleted';
  email_verified_at: Date | null;
  date_of_birth: string | null;
  locale: string;
  timezone: string;
}

interface SessionRow {
  id: string;
  user_id: string;
  device_id: string;
  family_id: string;
  refresh_token_hash: string;
  refresh_token_expires_at: Date;
  revoked_at: Date | null;
  status: UserRow['status'];
  email_verified_at: Date | null;
}

function ensureTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw Errors.validation([
      { field: 'timezone', code: 'invalid_value', message: 'must be an IANA time zone' },
    ]);
  }
}

function ensureLocale(locale: string): void {
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(locale)) {
    throw Errors.validation([
      { field: 'locale', code: 'invalid_value', message: 'must be a BCP-47 language tag' },
    ]);
  }
}

function ensureAdult(dateOfBirth: string, field = 'date_of_birth'): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !isAdult(dateOfBirth)) {
    throw new AppError(403, 'age_restricted', 'You must be 18 or older to use SWOLO', [
      { field, code: 'age_restricted', message: 'must be a date of birth at least 18 years ago' },
    ]);
  }
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(Cache) private readonly cache: Cache,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(SocialTokenVerifier) private readonly social: SocialTokenVerifier,
  ) {}

  private tokenHash(token: string): string {
    return hmacHex(this.config.refreshTokenPepper, token);
  }

  private accessToken(userId: string, sessionId: string): string {
    return signAccessToken(userId, sessionId, this.config.jwtSigningKey, {
      issuer: this.config.jwtIssuer,
      audience: this.config.jwtAudience,
      ttlSeconds: this.config.accessTokenTtlSeconds,
    });
  }

  private async uniqueUsername(client: PoolClient, email: string): Promise<string> {
    const local = email.split('@', 1)[0]?.toLowerCase().replace(/[^a-z0-9_]/g, '') ?? '';
    const base = (local.length >= 3 ? local : `member${local}`).slice(0, 22);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const suffix = randomToken(4).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 5);
      const candidate = `${base}_${suffix}`.slice(0, 30);
      const existing = await client.query('SELECT 1 FROM profile WHERE username = $1', [candidate]);
      if (existing.rows.length === 0) return candidate;
    }
    throw new Error('Could not allocate a unique username');
  }

  private async upsertDevice(
    client: PoolClient,
    userId: string,
    device: DeviceInfoDto,
  ): Promise<string> {
    ensureLocale(device.locale);
    ensureTimezone(device.timezone);
    const result = await client.query<{ id: string }>(
      `INSERT INTO device
         (user_id, installation_id, platform, app_version, locale, timezone, push_enabled)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       ON CONFLICT (user_id, installation_id) DO UPDATE
         SET platform = EXCLUDED.platform,
             app_version = EXCLUDED.app_version,
             locale = EXCLUDED.locale,
             timezone = EXCLUDED.timezone,
             last_seen_at = now(),
             updated_at = now()
       RETURNING id`,
      [userId, device.installation_id, device.platform, device.app_version, device.locale, device.timezone],
    );
    const deviceId = result.rows[0]?.id;
    if (!deviceId) throw new Error('Device upsert returned no row');

    if (device.push_token) {
      await client.query(
        `INSERT INTO push_token (user_id, device_id, platform, token)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (token) DO UPDATE
           SET user_id = EXCLUDED.user_id,
               device_id = EXCLUDED.device_id,
               is_valid = true,
               last_seen_at = now()`,
        [userId, deviceId, device.platform, device.push_token],
      );
    }
    return deviceId;
  }

  private async issueSession(
    client: PoolClient,
    userId: string,
    deviceId: string,
    emailVerified: boolean,
  ): Promise<IssuedTokens> {
    const sessionId = uuidv7();
    const familyId = uuidv7();
    const rawRefresh = `${sessionId}.${randomToken(32)}`;
    const refreshHash = this.tokenHash(rawRefresh);
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlDays * 86_400_000);
    await client.query(
      `INSERT INTO session
         (id, user_id, device_id, family_id, refresh_token_hash, refresh_token_expires_at, last_used_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())`,
      [sessionId, userId, deviceId, familyId, refreshHash, expiresAt],
    );
    return {
      access_token: this.accessToken(userId, sessionId),
      refresh_token: rawRefresh,
      token_type: 'Bearer',
      expires_in: this.config.accessTokenTtlSeconds,
      session_id: sessionId,
      device_id: deviceId,
      email_verified: emailVerified,
    };
  }

  async register(dto: RegisterDto): Promise<IssuedTokens> {
    ensureAdult(dto.date_of_birth);
    ensureLocale(dto.locale);
    ensureTimezone(dto.timezone);
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await hashPassword(dto.password);
    const verificationToken = randomToken(32);
    const verificationHash = this.tokenHash(verificationToken);
    const userId = uuidv7();

    let tokens: IssuedTokens | undefined;
    try {
      tokens = await this.database.transaction(async (client) => {
        const existing = await client.query('SELECT 1 FROM app_user WHERE email = $1', [email]);
        if (existing.rows.length > 0) {
          throw Errors.conflict('email_taken', 'An account already uses this email address');
        }

        await client.query(
          `INSERT INTO app_user
             (id, email, password_hash, status, date_of_birth, locale, timezone)
           VALUES ($1, $2, $3, 'active', $4, $5, $6)`,
          [userId, email, passwordHash, dto.date_of_birth, dto.locale, dto.timezone],
        );

        const username = await this.uniqueUsername(client, email);
        const displayName = email.split('@', 1)[0]?.slice(0, 60) || 'SWOLO member';
        await client.query(
          `INSERT INTO profile (user_id, username, display_name, timezone)
           VALUES ($1, $2, $3, $4)`,
          [userId, username, displayName, dto.timezone],
        );
        await client.query('INSERT INTO profile_privacy (user_id) VALUES ($1)', [userId]);
        await client.query(
          `INSERT INTO notification_preference (user_id, category, timezone)
           SELECT $1::uuid, c, $2::text
             FROM unnest(ARRAY['social','communities','events','messages','trainers','marketing','safety','matching']::text[]) AS c`,
          [userId, dto.timezone],
        );
        await client.query(
          `INSERT INTO consent_record (user_id, consent_type, version, granted, source)
           VALUES ($1, 'terms', $2, true, 'app'), ($1, 'privacy', $3, true, 'app')`,
          [userId, dto.accepted_terms_version, dto.accepted_privacy_version],
        );
        await client.query(
          `INSERT INTO user_identity_provider (user_id, provider, provider_subject, email_at_provider)
           VALUES ($1, 'password', $3, $2)`,
          [userId, email, userId],
        );
        await client.query(
          `INSERT INTO email_verification (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [userId, verificationHash, new Date(Date.now() + VERIFICATION_TTL_MS)],
        );

        const newDeviceId = await this.upsertDevice(client, userId, dto.device);
        const issued = await this.issueSession(client, userId, newDeviceId, false);
        await this.outbox.publish(
          {
            aggregateType: 'user',
            aggregateId: userId,
            eventType: 'user.registered',
            payload: { user_id: userId, locale: dto.locale },
          },
          client,
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: userId,
            action: 'account.registered',
            targetType: 'user',
            targetId: userId,
            after: { status: 'active' },
          },
          client,
        );
        return issued;
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === '23505'
      ) {
        throw Errors.conflict('email_taken', 'An account already uses this email address');
      }
      throw error;
    }

    await this.email.sendVerification(email, verificationToken);
    this.logger.log({ userId }, 'account registered');
    return tokens;
  }

  async login(dto: LoginDto): Promise<IssuedTokens> {
    const email = dto.email.trim().toLowerCase();
    const result = await this.database.query<UserRow>(
      `SELECT id, email, password_hash, status, email_verified_at, date_of_birth, locale, timezone
         FROM app_user WHERE email = $1`,
      [email],
    );
    const user = result.rows[0];
    if (!user || !user.password_hash) {
      await verifyPassword(await dummyPasswordHash(), dto.password);
      throw Errors.invalidCredentials();
    }
    if (!(await verifyPassword(user.password_hash, dto.password))) {
      throw Errors.invalidCredentials();
    }
    if (user.status === 'banned' || user.status === 'suspended' || user.status === 'deleted') {
      throw Errors.accountRestricted();
    }

    const tokens = await this.database.transaction(async (client) => {
      if (user.status === 'deactivated') {
        if (!user.email_verified_at) {
          throw Errors.accountDeactivated();
        }
        await client.query(
          `UPDATE app_user SET status = 'active', deleted_at = NULL, last_active_at = now()
            WHERE id = $1`,
          [user.id],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: user.id,
            action: 'account.reactivated',
            targetType: 'user',
            targetId: user.id,
            before: { status: 'deactivated' },
            after: { status: 'active' },
          },
          client,
        );
      } else {
        await client.query('UPDATE app_user SET last_active_at = now() WHERE id = $1', [user.id]);
      }
      // Signing in during the grace period is an unambiguous recovery action.
      await client.query(
        `UPDATE account_deletion_request
            SET cancelled_at = now(), updated_at = now()
          WHERE user_id = $1 AND completed_at IS NULL AND cancelled_at IS NULL`,
        [user.id],
      );

      const deviceId = await this.upsertDevice(client, user.id, dto.device);
      return this.issueSession(client, user.id, deviceId, user.email_verified_at !== null);
    });

    return tokens;
  }

  async refresh(dto: RefreshDto): Promise<IssuedTokens> {
    const [sessionId] = dto.refresh_token.split('.', 1);
    if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw Errors.unauthenticated('Refresh token is invalid');
    }
    const result = await this.database.query<SessionRow>(
      `SELECT s.id, s.user_id, s.device_id, s.family_id, s.refresh_token_hash,
              s.refresh_token_expires_at, s.revoked_at, u.status, u.email_verified_at
         FROM session s
         JOIN app_user u ON u.id = s.user_id
        WHERE s.id = $1`,
      [sessionId],
    );
    const session = result.rows[0];
    if (!session) throw Errors.unauthenticated('Refresh token is invalid');

    const providedHash = this.tokenHash(dto.refresh_token);
    if (!constantTimeEqual(providedHash, session.refresh_token_hash)) {
      const reused = await this.cacheReuse(providedHash);
      if (reused) {
        await this.revokeFamily(session.family_id, 'token_reuse');
        throw Errors.tokenReused();
      }
      throw Errors.unauthenticated('Refresh token is invalid');
    }
    if (session.revoked_at) throw Errors.tokenReused();
    if (session.refresh_token_expires_at <= new Date()) {
      throw Errors.unauthenticated('Refresh token has expired');
    }
    if (session.device_id !== dto.device_id) {
      throw Errors.unauthenticated('Refresh token is bound to another device');
    }
    if (session.status === 'banned' || session.status === 'suspended' || session.status === 'deleted') {
      throw Errors.accountRestricted();
    }
    if (session.status === 'deactivated') throw Errors.accountDeactivated();

    const nextRefresh = `${session.id}.${randomToken(32)}`;
    const nextHash = this.tokenHash(nextRefresh);
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlDays * 86_400_000);

    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE session
            SET refresh_token_hash = $2,
                refresh_token_expires_at = $3,
                last_used_at = now(),
                updated_at = now()
          WHERE id = $1`,
        [session.id, nextHash, expiresAt],
      );
      await this.rememberReuse(providedHash, session.family_id);
    });

    return {
      access_token: this.accessToken(session.user_id, session.id),
      refresh_token: nextRefresh,
      token_type: 'Bearer',
      expires_in: this.config.accessTokenTtlSeconds,
      session_id: session.id,
      device_id: session.device_id,
      email_verified: session.email_verified_at !== null,
    };
  }

  private reuseKey(hash: string): string {
    return `swolo:${this.config.appEnv}:refresh:used:${hash}`;
  }

  private async cacheReuse(hash: string): Promise<string | null> {
    return this.cache.get(this.reuseKey(hash));
  }

  private async rememberReuse(hash: string, familyId: string): Promise<void> {
    // A rotated token stays in Redis for the same lifetime as the session so a
    // second use is recognised as reuse, not merely an invalid token.
    await this.cache.set(
      this.reuseKey(hash),
      familyId,
      this.config.refreshTokenTtlDays * 86_400,
    );
  }

  private async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.database.query(
      `UPDATE session
          SET revoked_at = now(), revoked_reason = $2, updated_at = now()
        WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId, reason],
    );
  }

  async logout(userId: string, sessionId: string): Promise<void> {
    await this.database.query(
      `UPDATE session
          SET revoked_at = now(), revoked_reason = 'logout', updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [sessionId, userId],
    );
  }

  async logoutAll(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE session
          SET revoked_at = now(), revoked_reason = 'logout_all', updated_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId],
    );
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'session.logout_all',
      targetType: 'user',
      targetId: userId,
    });
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<{ verified: boolean; email_changed: boolean }> {
    const hash = this.tokenHash(dto.token);
    return this.database.transaction(async (client) => {
      const verification = await client.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM email_verification
          WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now()
          FOR UPDATE`,
        [hash],
      );
      const record = verification.rows[0];
      if (record) {
        await client.query('UPDATE email_verification SET consumed_at = now() WHERE id = $1', [
          record.id,
        ]);
        await client.query(
          'UPDATE app_user SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1',
          [record.user_id],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: record.user_id,
            action: 'account.email_verified',
            targetType: 'user',
            targetId: record.user_id,
          },
          client,
        );
        return { verified: true, email_changed: false };
      }

      const change = await client.query<{
        id: string;
        user_id: string;
        new_email: string;
        old_email: string;
      }>(
        `SELECT c.id, c.user_id, c.new_email::text AS new_email, u.email::text AS old_email
           FROM email_change_request c
           JOIN app_user u ON u.id = c.user_id
          WHERE c.token_hash = $1 AND c.consumed_at IS NULL AND c.expires_at > now()
          FOR UPDATE`,
        [hash],
      );
      const pending = change.rows[0];
      if (!pending) {
        throw new AppError(400, 'invalid_token', 'This verification link is invalid or has expired');
      }
      const duplicate = await client.query('SELECT 1 FROM app_user WHERE email = $1 AND id <> $2', [
        pending.new_email,
        pending.user_id,
      ]);
      if (duplicate.rows.length > 0) {
        throw Errors.conflict('email_taken', 'That email address is already in use');
      }
      await client.query(
        `UPDATE app_user SET email = $2, email_verified_at = now(), updated_at = now() WHERE id = $1`,
        [pending.user_id, pending.new_email],
      );
      await client.query(
        'UPDATE email_change_request SET consumed_at = now() WHERE id = $1',
        [pending.id],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: pending.user_id,
          action: 'account.email_changed',
          targetType: 'user',
          targetId: pending.user_id,
          before: { email: pending.old_email },
          after: { email: pending.new_email },
        },
        client,
      );
      return { verified: true, email_changed: true };
    });
  }

  async requestEmailChange(userId: string, dto: EmailChangeDto): Promise<{ state: 'pending' }> {
    await this.reauthenticate(userId, dto.password);
    const newEmail = dto.email.trim().toLowerCase();
    const existing = await this.database.query('SELECT 1 FROM app_user WHERE email = $1', [newEmail]);
    if (existing.rows.length > 0) {
      throw Errors.conflict('email_taken', 'That email address is already in use');
    }
    const old = await this.database.query<{ email: string }>(
      'SELECT email::text AS email FROM app_user WHERE id = $1',
      [userId],
    );
    const token = randomToken(32);
    await this.database.query(
      `INSERT INTO email_change_request (user_id, new_email, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, newEmail, this.tokenHash(token), new Date(Date.now() + EMAIL_CHANGE_TTL_MS)],
    );
    await this.email.sendEmailChange(newEmail, token);
    const oldEmail = old.rows[0]?.email;
    if (oldEmail) await this.email.sendEmailChangedNotice(oldEmail);
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'account.email_change_requested',
      targetType: 'user',
      targetId: userId,
      after: { email: newEmail },
    });
    return { state: 'pending' };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ status: 'accepted' }> {
    const email = dto.email.trim().toLowerCase();
    const result = await this.database.query<UserRow>(
      'SELECT id, email, password_hash, status, email_verified_at, date_of_birth, locale, timezone FROM app_user WHERE email = $1',
      [email],
    );
    const user = result.rows[0];
    // Identical response for unknown, social-only and active accounts: the
    // endpoint must not reveal which addresses exist.
    if (user && user.password_hash && user.status === 'active') {
      const token = randomToken(32);
      await this.database.query(
        `INSERT INTO password_reset (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, this.tokenHash(token), new Date(Date.now() + RESET_TTL_MS)],
      );
      await this.email.sendPasswordReset(email, token);
    }
    return { status: 'accepted' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const hash = this.tokenHash(dto.token);
    const passwordHash = await hashPassword(dto.new_password);
    await this.database.transaction(async (client) => {
      const result = await client.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM password_reset
          WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now()
          FOR UPDATE`,
        [hash],
      );
      const reset = result.rows[0];
      if (!reset) {
        throw new AppError(400, 'invalid_token', 'This reset link is invalid or has expired');
      }
      await client.query('UPDATE password_reset SET consumed_at = now() WHERE id = $1', [reset.id]);
      await client.query(
        `UPDATE app_user SET password_hash = $2, updated_at = now() WHERE id = $1`,
        [reset.user_id, passwordHash],
      );
      await client.query(
        `UPDATE session SET revoked_at = now(), revoked_reason = 'password_reset', updated_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [reset.user_id],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: reset.user_id,
          action: 'account.password_reset',
          targetType: 'user',
          targetId: reset.user_id,
        },
        client,
      );
    });
  }

  async socialSignIn(
    provider: SocialProvider,
    dto: SocialAuthDto,
  ): Promise<IssuedTokens> {
    const identity = await this.social.verify(
      provider,
      dto.identity_token,
      dto.nonce ?? undefined,
    );
    if (!dto.date_of_birth) {
      throw new AppError(403, 'age_gate_required', 'A date of birth is required before sign-in', [
        { field: 'date_of_birth', code: 'required', message: 'is required for the 18+ gate' },
      ]);
    }
    ensureAdult(dto.date_of_birth);
    if (!dto.accepted_terms_version || !dto.accepted_privacy_version) {
      const issues: FieldIssue[] = [];
      if (!dto.accepted_terms_version) {
        issues.push({ field: 'accepted_terms_version', code: 'required', message: 'is required' });
      }
      if (!dto.accepted_privacy_version) {
        issues.push({ field: 'accepted_privacy_version', code: 'required', message: 'is required' });
      }
      throw Errors.validation(issues);
    }

    const linked = await this.database.query<{ user_id: string }>(
      'SELECT user_id FROM user_identity_provider WHERE provider = $1 AND provider_subject = $2',
      [provider, identity.subject],
    );
    let userId = linked.rows[0]?.user_id;
    let emailVerified = false;
    let socialVerificationToken: string | null = null;

    if (!userId) {
      const email = identity.email;
      if (!email) {
        throw new AppError(422, 'email_required', 'The provider did not return an email address');
      }
      const existing = await this.database.query<UserRow>(
        'SELECT id, email, password_hash, status, email_verified_at, date_of_birth, locale, timezone FROM app_user WHERE email = $1',
        [email],
      );
      const existingUser = existing.rows[0];
      if (existingUser) {
        // Linking by email requires both the provider assertion and the local
        // account to be verified. Linking an unverified local account would let
        // an attacker pre-register a victim's address and later inherit the
        // victim's provider login (pre-hijacking).
        if (!identity.emailVerified || existingUser.email_verified_at === null) {
          throw Errors.conflict(
            'account_exists',
            'Verify the existing account by email before linking this sign-in method',
          );
        }
        userId = existingUser.id;
        await this.database.query(
          `INSERT INTO user_identity_provider (user_id, provider, provider_subject, email_at_provider, last_used_at)
           VALUES ($1, $2, $3, $4, now())`,
          [userId, provider, identity.subject, email],
        );
        emailVerified = existingUser.email_verified_at !== null;
      } else {
        const created = await this.database.transaction(async (client) => {
          const newUserId = uuidv7();
          await client.query(
            `INSERT INTO app_user
               (id, email, password_hash, status, date_of_birth, locale, timezone, email_verified_at)
             VALUES ($1, $2, NULL, 'active', $3, $4, $5,
                     CASE WHEN $6::boolean THEN now() ELSE NULL END)`,
            [
              newUserId,
              email,
              dto.date_of_birth,
              dto.device.locale,
              dto.device.timezone,
              identity.emailVerified,
            ],
          );
          const username = await this.uniqueUsername(client, email);
          const displayName = email.split('@', 1)[0]?.slice(0, 60) || 'SWOLO member';
          await client.query(
            `INSERT INTO profile (user_id, username, display_name, timezone) VALUES ($1, $2, $3, $4)`,
            [newUserId, username, displayName, dto.device.timezone],
          );
          await client.query('INSERT INTO profile_privacy (user_id) VALUES ($1)', [newUserId]);
          await client.query(
            `INSERT INTO notification_preference (user_id, category, timezone)
             SELECT $1::uuid, c, $2::text
               FROM unnest(ARRAY['social','communities','events','messages','trainers','marketing','safety','matching']::text[]) AS c`,
            [newUserId, dto.device.timezone],
          );
          await client.query(
            `INSERT INTO consent_record (user_id, consent_type, version, granted, source)
             VALUES ($1, 'terms', $2, true, 'app'), ($1, 'privacy', $3, true, 'app')`,
            [newUserId, dto.accepted_terms_version, dto.accepted_privacy_version],
          );
          await client.query(
            `INSERT INTO user_identity_provider (user_id, provider, provider_subject, email_at_provider, last_used_at)
             VALUES ($1, $2, $3, $4, now())`,
            [newUserId, provider, identity.subject, email],
          );
          if (!identity.emailVerified) {
            socialVerificationToken = randomToken(32);
            await client.query(
              `INSERT INTO email_verification (user_id, token_hash, expires_at)
               VALUES ($1, $2, $3)`,
              [
                newUserId,
                this.tokenHash(socialVerificationToken),
                new Date(Date.now() + VERIFICATION_TTL_MS),
              ],
            );
          }
          await this.outbox.publish(
            {
              aggregateType: 'user',
              aggregateId: newUserId,
              eventType: 'user.registered',
              payload: { user_id: newUserId, provider },
            },
            client,
          );
          return newUserId;
        });
        userId = created;
        emailVerified = identity.emailVerified;
        if (socialVerificationToken && identity.email) {
          await this.email.sendVerification(identity.email, socialVerificationToken);
        }
      }
    }

    const userResult = await this.database.query<UserRow>(
      'SELECT id, email, password_hash, status, email_verified_at, date_of_birth, locale, timezone FROM app_user WHERE id = $1',
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) throw Errors.unauthenticated();
    if (user.status === 'banned' || user.status === 'suspended' || user.status === 'deleted') {
      throw Errors.accountRestricted();
    }
    if (user.status === 'deactivated') {
      await this.database.query("UPDATE app_user SET status = 'active', deleted_at = NULL WHERE id = $1", [userId]);
    }

    await this.database.query(
      `UPDATE user_identity_provider SET last_used_at = now()
        WHERE provider = $1 AND provider_subject = $2`,
      [provider, identity.subject],
    );

    return this.database.transaction(async (client) => {
      await client.query('UPDATE app_user SET last_active_at = now() WHERE id = $1', [userId]);
      // Signing in during a deletion grace period is an unambiguous recovery,
      // whichever sign-in method was used.
      await client.query(
        `UPDATE account_deletion_request
            SET cancelled_at = now(), updated_at = now()
          WHERE user_id = $1 AND completed_at IS NULL AND cancelled_at IS NULL`,
        [userId],
      );
      const deviceId = await this.upsertDevice(client, userId, dto.device);
      return this.issueSession(client, userId, deviceId, emailVerified || user.email_verified_at !== null);
    });
  }

  async reauthenticate(userId: string, passwordOrToken: string): Promise<void> {
    const result = await this.database.query<UserRow>(
      'SELECT id, email, password_hash, status, email_verified_at, date_of_birth, locale, timezone FROM app_user WHERE id = $1',
      [userId],
    );
    const user = result.rows[0];
    if (!user) throw Errors.unauthenticated();
    if (user.password_hash) {
      if (!(await verifyPassword(user.password_hash, passwordOrToken))) {
        throw new AppError(401, 'reauthentication_failed', 'The password is incorrect');
      }
      return;
    }
    // Social-only account: accept a fresh provider identity token.
    const configured: SocialProvider[] = [];
    if (this.config.appleClientId) configured.push('apple');
    if (this.config.googleClientId) configured.push('google');
    if (configured.length === 0) {
      throw Errors.providerNotConfigured('Social sign-in');
    }
    for (const provider of configured) {
      try {
        const identity = await this.social.verify(provider, passwordOrToken);
        const linked = await this.database.query(
          'SELECT 1 FROM user_identity_provider WHERE user_id = $1 AND provider = $2 AND provider_subject = $3',
          [userId, provider, identity.subject],
        );
        if (linked.rows.length > 0) return;
      } catch {
        // Try the next configured provider before failing.
      }
    }
    throw new AppError(401, 'reauthentication_failed', 'The identity token is invalid');
  }

  async registerDevice(userId: string, device: DeviceInfoDto): Promise<string> {
    return this.database.transaction((client) => this.upsertDevice(client, userId, device));
  }

  async resendVerification(dto: ResendVerificationDto): Promise<{ status: 'accepted' }> {
    const email = dto.email.trim().toLowerCase();
    const result = await this.database.query<{ id: string }>(
      `SELECT id FROM app_user
        WHERE email = $1 AND email_verified_at IS NULL AND status <> 'deleted'`,
      [email],
    );
    const user = result.rows[0];
    if (user) {
      const token = randomToken(32);
      await this.database.query('DELETE FROM email_verification WHERE user_id = $1', [user.id]);
      await this.database.query(
        `INSERT INTO email_verification (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, this.tokenHash(token), new Date(Date.now() + VERIFICATION_TTL_MS)],
      );
      await this.email.sendVerification(email, token);
    }
    return { status: 'accepted' };
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<void> {
    if (dto.timezone) ensureTimezone(dto.timezone);
    if (dto.locale) ensureLocale(dto.locale);
    await this.database.query(
      `UPDATE app_user
          SET locale = COALESCE($2, locale),
              timezone = COALESCE($3, timezone),
              updated_at = now()
        WHERE id = $1`,
      [userId, dto.locale ?? null, dto.timezone ?? null],
    );
  }

  async setConsent(userId: string, dto: ConsentDto): Promise<ConsentRow[]> {
    const type = dto.consent_type;
    if (!['terms', 'privacy', 'marketing', 'analytics', 'location', 'routine_learning', 'health_data'].includes(type)) {
      throw Errors.validation([
        { field: 'consent_type', code: 'invalid_value', message: 'is not a known consent type' },
      ]);
    }
    if (!dto.granted && (type === 'terms' || type === 'privacy')) {
      throw Errors.conflict(
        'required_consent',
        'Terms and privacy consent cannot be withdrawn while the account exists; delete the account instead',
      );
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO consent_record (user_id, consent_type, version, granted, source)
         VALUES ($1, $2, $3, $4, 'app')`,
        [userId, type, dto.version, dto.granted],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: dto.granted ? 'consent.granted' : 'consent.withdrawn',
          targetType: 'user',
          targetId: userId,
          after: { consent_type: type, version: dto.version },
        },
        client,
      );
    });
    return this.consents(userId);
  }

  async consents(userId: string): Promise<ConsentRow[]> {
    const result = await this.database.query<ConsentRow>(
      `SELECT DISTINCT ON (consent_type) consent_type, version, granted, recorded_at
         FROM consent_record
        WHERE user_id = $1
        ORDER BY consent_type, recorded_at DESC`,
      [userId],
    );
    return result.rows;
  }
}

export interface ConsentRow {
  consent_type: string;
  version: string;
  granted: boolean;
  recorded_at: Date;
}
