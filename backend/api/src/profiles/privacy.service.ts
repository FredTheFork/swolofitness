import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { Errors } from '../common/app-error.js';

export interface ProfilePrivacyRow {
  user_id: string;
  profile_visibility: 'public' | 'followers' | 'connections' | 'private';
  discoverable: boolean;
  follower_approval_required: boolean;
  messaging_policy: string;
  availability_visibility: string;
  checkin_visibility: string;
  presence_visibility: string;
  matching_opt_out: boolean;
  routine_learning_enabled: boolean;
}

/**
 * The single profile visibility resolver. Later phases must call this rather
 * than inventing their own rules (ROADMAP §8). A block hides the pair in both
 * directions regardless of the setting.
 */
@Injectable()
export class PrivacyService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async isBlocked(viewerId: string, targetId: string): Promise<boolean> {
    if (viewerId === targetId) return false;
    const result = await this.database.query(
      `SELECT 1 FROM block
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1)
        LIMIT 1`,
      [viewerId, targetId],
    );
    return result.rows.length > 0;
  }

  async canViewProfile(
    viewerId: string | null,
    targetId: string,
    privacy: ProfilePrivacyRow,
  ): Promise<boolean> {
    if (viewerId === targetId) return true;
    if (!viewerId) return privacy.profile_visibility === 'public';
    if (await this.isBlocked(viewerId, targetId)) return false;
    if (privacy.profile_visibility === 'public') return true;

    if (privacy.profile_visibility === 'connections') {
      const connection = await this.database.query(
        `SELECT 1 FROM connection
          WHERE user_a_id = least($1::uuid, $2::uuid)
            AND user_b_id = greatest($1::uuid, $2::uuid)`,
        [viewerId, targetId],
      );
      return connection.rows.length > 0;
    }
    if (privacy.profile_visibility === 'followers') {
      const follow = await this.database.query(
        'SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2',
        [viewerId, targetId],
      );
      return follow.rows.length > 0;
    }
    return false;
  }

  async requireProfileAccess(
    viewerId: string | null,
    targetId: string,
    privacy: ProfilePrivacyRow,
  ): Promise<void> {
    if (await this.isBlockedIfPossible(viewerId, targetId)) {
      throw Errors.notFound();
    }
    if (!(await this.canViewProfile(viewerId, targetId, privacy))) {
      throw Errors.forbidden('This profile is restricted');
    }
  }

  private async isBlockedIfPossible(viewerId: string | null, targetId: string): Promise<boolean> {
    return viewerId ? this.isBlocked(viewerId, targetId) : false;
  }

  async privacyFor(userId: string): Promise<ProfilePrivacyRow> {
    const result = await this.database.query<ProfilePrivacyRow>(
      `SELECT user_id, profile_visibility, discoverable, follower_approval_required,
              messaging_policy, availability_visibility, checkin_visibility,
              presence_visibility, matching_opt_out, routine_learning_enabled
         FROM profile_privacy WHERE user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Profile not found');
    return row;
  }
}
