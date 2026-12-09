import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { MediaService } from '../media/media.service.js';

interface SummaryRow {
  user_id: string;
  username: string;
  display_name: string;
  avatar_media_id: string | null;
  professional_status: string | null;
}

export interface ProfileSummary {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  verified_professional: boolean;
}

/**
 * The single mapping from a profile row to the public `ProfileSummary` used by
 * every Phase 5/6 surface. It never exposes coordinates, date of birth, email or
 * privacy settings; callers apply visibility rules before selecting a row.
 */
@Injectable()
export class ProfileSummaryService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  async summaries(
    userIds: readonly string[],
    requestOrigin: string,
  ): Promise<Map<string, ProfileSummary>> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return new Map();
    const result = await this.database.query<SummaryRow>(
      `SELECT p.user_id, p.username, p.display_name, p.avatar_media_id,
              prof.status AS professional_status
         FROM profile p
         LEFT JOIN professional_profile prof ON prof.user_id = p.user_id
        WHERE p.user_id = ANY($1::uuid[])`,
      [unique],
    );
    const summaries = new Map<string, ProfileSummary>();
    await Promise.all(
      result.rows.map(async (row) => {
        summaries.set(row.user_id, {
          user_id: row.user_id,
          username: row.username,
          display_name: row.display_name,
          avatar_url: await this.media.urlIfReady(row.avatar_media_id, requestOrigin),
          verified_professional: row.professional_status === 'verified',
        });
      }),
    );
    return summaries;
  }

  async summary(userId: string, requestOrigin: string): Promise<ProfileSummary | null> {
    const summaries = await this.summaries([userId], requestOrigin);
    return summaries.get(userId) ?? null;
  }

}
