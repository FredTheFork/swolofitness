import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';

export interface ProfileSections {
  clubs: number;
  crews: number;
  connections: number;
  posts: number;
  upcoming_activities: number;
  completed_community_events: number;
  trainer_status: string | null;
}

/**
 * Aggregate read model for profile sections. It exposes only counts and never
 * serialises another module's rows or business rules. The owning modules remain
 * authoritative for section detail; this query is the documented exception to
 * the no-cross-module-SQL rule for public read-model counts.
 */
@Injectable()
export class ProfileSectionsService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async forUser(userId: string, viewerId: string | null): Promise<ProfileSections> {
    const owner = viewerId === userId;
    const result = await this.database.query<{
      clubs: number;
      crews: number;
      connections: number;
      posts: number;
      upcoming_activities: number;
      completed_community_events: number;
      trainer_status: string | null;
    }>(
      `SELECT
         (SELECT count(*)::int FROM club_member WHERE user_id = $1 AND status = 'active') AS clubs,
         (SELECT count(*)::int FROM crew_member WHERE user_id = $1 AND status = 'active') AS crews,
         (SELECT count(*)::int FROM connection WHERE user_a_id = $1 OR user_b_id = $1) AS connections,
         (SELECT count(*)::int FROM post
           WHERE author_id = $1 AND deleted_at IS NULL
             AND ($2::boolean OR (visibility = 'public' AND moderation_state IN ('approved', 'not_required')))) AS posts,
         (SELECT count(*)::int FROM event_attendance a JOIN event e ON e.id = a.event_id
           WHERE a.user_id = $1 AND e.starts_at > now() AND e.status = 'published'
             AND ($2::boolean OR e.visibility = 'public')) AS upcoming_activities,
         (SELECT count(*)::int FROM event_attendance a JOIN event e ON e.id = a.event_id
           WHERE a.user_id = $1 AND e.starts_at <= now()
             AND a.state IN ('confirmed', 'checked_in')
             AND ($2::boolean OR e.visibility = 'public')) AS completed_community_events,
         (SELECT status FROM professional_profile WHERE user_id = $1) AS trainer_status`,
      [userId, owner],
    );
    return (
      result.rows[0] ?? {
        clubs: 0,
        crews: 0,
        connections: 0,
        posts: 0,
        upcoming_activities: 0,
        completed_community_events: 0,
        trainer_status: null,
      }
    );
  }
}
