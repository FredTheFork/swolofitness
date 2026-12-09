import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AppError, Errors } from '../common/app-error.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';

export type ClubRole =
  | 'owner'
  | 'administrator'
  | 'organiser'
  | 'head_coach'
  | 'moderator'
  | 'ambassador'
  | 'member';

export const CLUB_ROLE_RANK: Readonly<Record<ClubRole, number>> = {
  owner: 100,
  administrator: 80,
  organiser: 60,
  head_coach: 55,
  moderator: 50,
  ambassador: 30,
  member: 10,
};

export const DEFAULT_CLUB_PERMISSIONS: Readonly<Record<ClubRole, readonly string[]>> = {
  owner: [
    'club.manage',
    'club.members.manage',
    'club.roles.manage',
    'club.channels.manage',
    'club.channels.create',
    'club.content.publish',
    'club.content.moderate',
    'club.events.manage',
    'club.milestones.manage',
    'club.members.welcome',
  ],
  administrator: [
    'club.manage',
    'club.members.manage',
    'club.roles.manage',
    'club.channels.manage',
    'club.channels.create',
    'club.content.publish',
    'club.content.moderate',
    'club.events.manage',
    'club.milestones.manage',
    'club.members.welcome',
  ],
  organiser: ['club.channels.create', 'club.content.publish', 'club.events.manage'],
  head_coach: ['club.channels.create', 'club.content.publish', 'club.events.manage'],
  moderator: [
    'club.channels.manage',
    'club.channels.create',
    'club.content.publish',
    'club.content.moderate',
  ],
  ambassador: ['club.content.publish', 'club.members.welcome'],
  member: ['club.content.publish', 'club.channels.create'],
};

export interface ClubMembership {
  readonly club_id: string;
  readonly user_id: string;
  readonly role: ClubRole;
  readonly status: string;
}

export interface ChannelAccess {
  readonly id: string;
  readonly club_id: string | null;
  readonly crew_id: string | null;
  readonly conversation_id: string | null;
  readonly name: string;
  readonly kind: string;
  readonly visibility: string;
  readonly allowed_roles: string[];
  readonly is_archived: boolean;
  readonly description: string | null;
  readonly activity_node_id: string | null;
  readonly event_id: string | null;
}

type Queryable = Pick<PoolClient, 'query'>;

@Injectable()
export class CommunityAccessService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  async membership(clubId: string, userId: string, client?: Queryable): Promise<ClubMembership | null> {
    const db = (client ?? this.database) as unknown as {
      query<T>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
    };
    const result = await db.query<ClubMembership>(
      `SELECT m.club_id, m.user_id, m.role, m.status
         FROM club_member m
         JOIN club c ON c.id = m.club_id
        WHERE m.club_id = $1 AND m.user_id = $2
          AND c.is_active AND c.deleted_at IS NULL`,
      [clubId, userId],
    );
    return result.rows[0] ?? null;
  }

  async requireMembership(
    clubId: string,
    userId: string,
    allowedStatuses: readonly string[] = ['active'],
    client?: Queryable,
  ): Promise<ClubMembership> {
    const membership = await this.membership(clubId, userId, client);
    if (!membership || !allowedStatuses.includes(membership.status)) {
      throw Errors.forbidden('Active club membership is required');
    }
    return membership;
  }

  /**
   * Private and invite-only clubs never reveal their existence to a non-member.
   * Approval-required clubs are discoverable but their feed/channels are not.
   */
  async requireClubAccess(
    clubId: string,
    userId: string | null,
    options: { readonly allowPublicPreview?: boolean } = {},
  ): Promise<{ readonly privacyMode: string; readonly membership: ClubMembership | null }> {
    const result = await this.database.query<{
      privacy_mode: string;
      deleted_at: Date | null;
      is_active: boolean;
    }>('SELECT privacy_mode, deleted_at, is_active FROM club WHERE id = $1', [clubId]);
    const club = result.rows[0];
    if (!club || club.deleted_at || !club.is_active) throw Errors.notFound('Club not found');
    const membership = userId ? await this.membership(clubId, userId) : null;
    if (membership?.status === 'active') return { privacyMode: club.privacy_mode, membership };
    if (membership?.status === 'banned') throw Errors.forbidden('This community is private');
    // Public and approval-required clubs are discoverable. Their public profile
    // is visible, but feeds, channels, members and events remain membership-only.
    if (club.privacy_mode === 'public' || club.privacy_mode === 'approval_required') {
      if (options.allowPublicPreview !== false) {
        return { privacyMode: club.privacy_mode, membership };
      }
    }
    throw Errors.forbidden('This community is private');
  }

  async permissions(clubId: string, role: ClubRole): Promise<Set<string>> {
    if (role === 'owner') return new Set(DEFAULT_CLUB_PERMISSIONS.owner);
    const result = await this.database.query<{ permission_key: string; allowed: boolean }>(
      `SELECT permission_key, allowed FROM club_permission WHERE club_id = $1 AND role = $2`,
      [clubId, role],
    );
    if (result.rows.length === 0) return new Set(DEFAULT_CLUB_PERMISSIONS[role]);
    return new Set(result.rows.filter((row) => row.allowed).map((row) => row.permission_key));
  }

  async hasPermission(clubId: string, userId: string, permission: string): Promise<boolean> {
    const membership = await this.membership(clubId, userId);
    if (!membership || membership.status !== 'active') return false;
    return (await this.permissions(clubId, membership.role)).has(permission);
  }

  async requirePermission(clubId: string, userId: string, permission: string): Promise<ClubMembership> {
    const membership = await this.requireMembership(clubId, userId);
    if (!(await this.permissions(clubId, membership.role)).has(permission)) {
      throw Errors.forbidden(`Your club role does not include ${permission}`);
    }
    return membership;
  }

  async seedPermissions(client: PoolClient, clubId: string, actorId: string): Promise<void> {
    for (const [role, permissions] of Object.entries(DEFAULT_CLUB_PERMISSIONS) as [
      ClubRole,
      readonly string[],
    ][]) {
      for (const permission of permissions) {
        await client.query(
          `INSERT INTO club_permission (club_id, role, permission_key, allowed, updated_by)
           VALUES ($1, $2, $3, true, $4)
           ON CONFLICT (club_id, role, permission_key) DO UPDATE SET allowed = true`,
          [clubId, role, permission, actorId],
        );
      }
    }
  }

  async channel(channelId: string): Promise<ChannelAccess> {
    const result = await this.database.query<ChannelAccess>(
      `SELECT id, club_id, crew_id, conversation_id, name, kind, visibility,
              allowed_roles, is_archived, description, activity_node_id, event_id
         FROM community_channel WHERE id = $1`,
      [channelId],
    );
    const channel = result.rows[0];
    if (!channel) throw Errors.notFound('Channel not found');
    return channel;
  }

  async canAccessEventChannel(eventId: string, userId: string): Promise<boolean> {
    const event = await this.database.query<{ organiser_id: string; club_id: string | null }>(
      'SELECT organiser_id, club_id FROM event WHERE id = $1',
      [eventId],
    );
    const row = event.rows[0];
    if (!row) return false;
    if (row.organiser_id === userId) return true;
    if (row.club_id && (await this.hasPermission(row.club_id, userId, 'club.events.manage'))) {
      return true;
    }
    const participant = await this.database.query(
      `SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state IN ('going','maybe')
       UNION SELECT 1 FROM event_attendance WHERE event_id = $1 AND user_id = $2
          AND state IN ('confirmed','checked_in')
       UNION SELECT 1 FROM event_invitation WHERE event_id = $1 AND invitee_id = $2
          AND status = 'accepted'`,
      [eventId, userId],
    );
    return participant.rows.length > 0;
  }

  async requireChannelAccess(channelId: string, userId: string): Promise<ChannelAccess & { role: ClubRole | 'crew_leader' | 'crew_member' }> {
    const channel = await this.channel(channelId);
    if (channel.is_archived) throw Errors.notFound('Channel not found');
    if (channel.event_id && !(await this.canAccessEventChannel(channel.event_id, userId))) {
      throw Errors.notFound('Channel not found');
    }
    if (channel.club_id) {
      const membership = await this.requireMembership(channel.club_id, userId);
      if (channel.visibility === 'role_restricted') {
        const allowed =
          channel.allowed_roles.length > 0
            ? channel.allowed_roles
            : channel.kind === 'organisers'
              ? ['owner', 'administrator', 'organiser', 'head_coach']
              : ['owner', 'administrator'];
        if (!allowed.includes(membership.role)) throw Errors.forbidden('This channel is role restricted');
      }
      if (channel.kind === 'announcements' && channel.visibility === 'role_restricted') {
        if (!['owner', 'administrator', 'organiser', 'head_coach'].includes(membership.role)) {
          throw Errors.forbidden('Only organisers can post announcements');
        }
      }
      return { ...channel, role: membership.role };
    }
    if (channel.crew_id) {
      const member = await this.database.query<{ role: string; status: string }>(
        `SELECT role, status FROM crew_member WHERE crew_id = $1 AND user_id = $2`,
        [channel.crew_id, userId],
      );
      const row = member.rows[0];
      if (!row || row.status !== 'active') throw Errors.forbidden('Active crew membership is required');
      return { ...channel, role: row.role === 'leader' ? 'crew_leader' : 'crew_member' };
    }
    throw Errors.notFound('Channel not found');
  }

  async requireCrewAccess(crewId: string, userId: string): Promise<{ role: string; clubId: string | null }> {
    const result = await this.database.query<{ role: string; status: string; club_id: string | null; deleted_at: Date | null; is_active: boolean }>(
      `SELECT m.role, m.status, c.club_id, c.deleted_at, c.is_active
         FROM crew c
         LEFT JOIN crew_member m ON m.crew_id = c.id AND m.user_id = $2
        WHERE c.id = $1`,
      [crewId, userId],
    );
    const row = result.rows[0];
    if (!row || row.deleted_at || !row.is_active) throw Errors.notFound('Crew not found');
    if (!row.role || row.status !== 'active') throw Errors.forbidden('Active crew membership is required');
    return { role: row.role, clubId: row.club_id };
  }

  async notify(
    client: Queryable | Database,
    recipientId: string,
    type: string,
    subjectType: string,
    subjectId: string,
    payload: Record<string, unknown> = {},
    dedupeBucket = '',
  ): Promise<void> {
    await this.notifications.notify(
      {
        recipientIds: [recipientId],
        type,
        subjectType,
        subjectId,
        payload,
        ...(dedupeBucket ? { dedupeKey: dedupeBucket } : {}),
      },
      client as never,
    );
  }

  assertClubManager(membership: ClubMembership): void {
    if (CLUB_ROLE_RANK[membership.role] < CLUB_ROLE_RANK.moderator) {
      throw new AppError(403, 'forbidden', 'A club manager role is required');
    }
  }
}
