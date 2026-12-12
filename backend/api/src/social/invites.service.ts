import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { APP_CONFIG } from '../tokens.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;
const MAX_ACTIVE_INVITES = 20;

interface InviteRow {
  id: string;
  code: string;
  inviter_id: string;
  max_uses: number;
  uses: number;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
}

export interface InviteResponse {
  readonly id: string;
  readonly code: string;
  readonly share_url: string;
  readonly deep_link: string;
  readonly max_uses: number;
  readonly uses: number;
  readonly remaining_uses: number;
  readonly expires_at: string;
  readonly revoked_at: string | null;
  readonly created_at: string;
}

function generateCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  let code = '';
  for (const byte of bytes) {
    code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Invite links attribute a new member to the person who invited them. There is
 * deliberately no reward, credit or viral loop: the only effect is an
 * attribution record the invited member can see.
 */
@Injectable()
export class InvitesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private response(row: InviteRow): InviteResponse {
    return {
      id: row.id,
      code: row.code,
      share_url: `${this.config.appOrigin}/v1/invites/${row.code}`,
      deep_link: `swolo://invite/${row.code}`,
      max_uses: row.max_uses,
      uses: row.uses,
      remaining_uses: Math.max(0, row.max_uses - row.uses),
      expires_at: row.expires_at.toISOString(),
      revoked_at: row.revoked_at?.toISOString() ?? null,
      created_at: row.created_at.toISOString(),
    };
  }

  async create(
    userId: string,
    input: { max_uses: number; expires_in_days: number },
  ): Promise<InviteResponse> {
    const active = await this.database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM member_invite
        WHERE inviter_id = $1 AND revoked_at IS NULL AND expires_at > now()`,
      [userId],
    );
    if (Number(active.rows[0]?.count ?? 0) >= MAX_ACTIVE_INVITES) {
      throw Errors.conflict('invite_limit_reached', 'Revoke an older invite before creating another');
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateCode();
      const inserted = await this.database.query<InviteRow>(
        `INSERT INTO member_invite (id, code, inviter_id, max_uses, expires_at)
         VALUES ($1, $2, $3, $4, now() + ($5 || ' days')::interval)
         ON CONFLICT (code) DO NOTHING
         RETURNING id, code, inviter_id, max_uses, uses, expires_at, revoked_at, created_at`,
        [uuidv7(), code, userId, input.max_uses, String(input.expires_in_days)],
      );
      const row = inserted.rows[0];
      if (row) {
        await this.audit.record({
          actorType: 'member',
          actorId: userId,
          action: 'invite.created',
          targetType: 'member_invite',
          targetId: row.id,
          after: { max_uses: row.max_uses, expires_at: row.expires_at.toISOString() },
        });
        return this.response(row);
      }
    }
    throw Errors.dependency('Could not allocate an invite code; try again');
  }

  async list(userId: string): Promise<{ data: InviteResponse[] }> {
    const rows = await this.database.query<InviteRow>(
      `SELECT id, code, inviter_id, max_uses, uses, expires_at, revoked_at, created_at
         FROM member_invite WHERE inviter_id = $1
        ORDER BY created_at DESC LIMIT 100`,
      [userId],
    );
    return { data: rows.rows.map((row) => this.response(row)) };
  }

  /** Public preview used by the share link. It reveals no member identity. */
  async preview(code: string): Promise<{
    code: string;
    valid: boolean;
    expires_at: string | null;
  }> {
    const result = await this.database.query<InviteRow>(
      `SELECT id, code, inviter_id, max_uses, uses, expires_at, revoked_at, created_at
         FROM member_invite WHERE code = $1`,
      [code.toUpperCase()],
    );
    const row = result.rows[0];
    if (!row) return { code: code.toUpperCase(), valid: false, expires_at: null };
    const valid = row.revoked_at === null && row.expires_at > new Date() && row.uses < row.max_uses;
    return { code: row.code, valid, expires_at: row.expires_at.toISOString() };
  }

  async accept(
    userId: string,
    code: string,
  ): Promise<{ invite_id: string; inviter_id: string; accepted_at: string }> {
    return this.database.transaction(async (client) => {
      const result = await client.query<InviteRow>(
        `SELECT id, code, inviter_id, max_uses, uses, expires_at, revoked_at, created_at
           FROM member_invite WHERE code = $1 FOR UPDATE`,
        [code.toUpperCase()],
      );
      const invite = result.rows[0];
      if (!invite) throw Errors.notFound('Invite not found');
      if (invite.inviter_id === userId) {
        throw Errors.validation([
          { field: 'code', code: 'invalid_value', message: 'You cannot accept your own invite' },
        ]);
      }
      if (invite.revoked_at !== null || invite.expires_at <= new Date()) {
        throw Errors.conflict('invite_expired', 'This invite is no longer valid');
      }
      if (invite.uses >= invite.max_uses) {
        throw Errors.conflict('invite_exhausted', 'This invite has no uses left');
      }
      const existing = await client.query<{ invite_id: string }>(
        'SELECT invite_id FROM member_invite_acceptance WHERE user_id = $1',
        [userId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].invite_id === invite.id) {
          return {
            invite_id: invite.id,
            inviter_id: invite.inviter_id,
            accepted_at: new Date().toISOString(),
          };
        }
        throw Errors.conflict('invite_already_accepted', 'You have already accepted an invite');
      }
      const accepted = await client.query<{ accepted_at: Date }>(
        `INSERT INTO member_invite_acceptance (invite_id, user_id)
         VALUES ($1, $2) RETURNING accepted_at`,
        [invite.id, userId],
      );
      await client.query('UPDATE member_invite SET uses = uses + 1 WHERE id = $1', [invite.id]);
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'invite.accepted',
          targetType: 'member_invite',
          targetId: invite.id,
          after: { inviter_id: invite.inviter_id },
        },
        client,
      );
      return {
        invite_id: invite.id,
        inviter_id: invite.inviter_id,
        accepted_at: accepted.rows[0]!.accepted_at.toISOString(),
      };
    });
  }

  async revoke(userId: string, inviteId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE member_invite SET revoked_at = now()
        WHERE id = $1 AND inviter_id = $2 AND revoked_at IS NULL
        RETURNING id`,
      [inviteId, userId],
    );
    if (result.rows.length === 0) throw Errors.notFound('Invite not found');
  }
}
