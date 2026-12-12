import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { FeatureFlagsService } from '../common/features/feature-flags.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
  page,
} from '../common/http/pagination.js';
import type {
  CaseAssignDto,
  CaseDecisionDto,
  CaseQueueQueryDto,
  CaseNoteDto,
  FeatureFlagUpdateDto,
  PrivacyQueueQueryDto,
  PrivacyUpdateDto,
  ReportQueueQueryDto,
  TriageReportDto,
} from './moderation-admin.dto.js';

type Queryable = Pick<PoolClient, 'query'>;
interface QueryRunner {
  query<T>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
}

interface TargetConfig {
  readonly table: string;
  readonly key: string;
  readonly author: string | null;
}

const TARGETS: Readonly<Record<string, TargetConfig>> = {
  user: { table: 'app_user', key: 'id', author: 'id' },
  profile: { table: 'profile', key: 'user_id', author: 'user_id' },
  post: { table: 'post', key: 'id', author: 'author_id' },
  comment: { table: 'comment', key: 'id', author: 'author_id' },
  message: { table: 'message', key: 'id', author: 'sender_id' },
  moment: { table: 'moment', key: 'id', author: 'author_id' },
  club: { table: 'club', key: 'id', author: 'created_by' },
  crew: { table: 'crew', key: 'id', author: 'created_by' },
  event: { table: 'event', key: 'id', author: 'organiser_id' },
  venue: { table: 'venue', key: 'id', author: 'created_by' },
  professional: { table: 'professional_profile', key: 'user_id', author: 'user_id' },
  booking_review: { table: 'booking_review', key: 'id', author: 'author_id' },
};

interface ReportRow {
  id: string;
  reporter_id: string;
  reporter_username: string;
  target_type: string;
  target_id: string;
  reason: string;
  detail: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
  case_id: string | null;
}

interface CaseRow {
  id: string;
  assigned_staff_id: string | null;
  state: string;
  priority: number;
  resolution: string | null;
  subject_user_id: string | null;
  summary: string | null;
  opened_at: Date;
  closed_at: Date | null;
  updated_at: Date;
  report_count: number;
  decision_count: number;
  appeal_count: number;
}

interface DecisionRow {
  id: string;
  case_id: string;
  deciding_staff_id: string;
  decision: string;
  reason: string;
  decided_at: Date;
}

interface EnforcementRow {
  id: string;
  target_user_id: string;
  kind: string;
  scope: string;
  starts_at: Date;
  ends_at: Date | null;
  reason: string;
  revoked_at: Date | null;
  decision_id: string | null;
  created_at: Date;
}

interface AppealRow {
  id: string;
  decision_id: string;
  appellant_id: string;
  body: string;
  state: string;
  resolver_id: string | null;
  resolved_at: Date | null;
  created_at: Date;
}

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}

@Injectable()
export class ModerationAdminService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FeatureFlagsService) private readonly flags: FeatureFlagsService,
  ) {}

  private async authorFor(
    targetType: string,
    targetId: string,
    client?: Queryable,
  ): Promise<string | null> {
    const target = TARGETS[targetType];
    if (!target?.author) return null;
    const db = (client ?? this.database) as unknown as {
      query<T>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
    };
    const result = await db.query<{ author: string | null }>(
      `SELECT ${target.author} AS author FROM ${target.table} WHERE ${target.key} = $1`,
      [targetId],
    );
    return result.rows[0]?.author ?? null;
  }

  async listReports(query: ReportQueueQueryDto) {
    const limit = clampLimit(query.limit, 100);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [limit + 1];
    const clauses: string[] = [];
    if (query.status) {
      values.push(query.status);
      clauses.push(`r.status = $${String(values.length)}`);
    }
    if (query.target_type) {
      values.push(query.target_type);
      clauses.push(`r.target_type = $${String(values.length)}`);
    }
    if (cursor) {
      values.push(String(cursor[0]), String(cursor[1]));
      clauses.push(
        `(r.created_at, r.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    const result = await this.database.query<ReportRow>(
      `SELECT r.id, r.reporter_id, reporter.username AS reporter_username,
              r.target_type, r.target_id, r.reason, r.detail, r.status,
              r.created_at, r.updated_at, cr.case_id
         FROM report r
         JOIN profile reporter ON reporter.user_id = r.reporter_id
         LEFT JOIN case_report cr ON cr.report_id = r.id
        ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
        ORDER BY r.created_at ASC, r.id ASC
        LIMIT $1`,
      values,
    );
    return page(result.rows, limit, (row) => encodeCursor([row.created_at.toISOString(), row.id]));
  }

  /** One report with its target snapshot, for the console detail page. */
  async reportDetail(reportId: string) {
    const result = await this.database.query<ReportRow>(
      `SELECT r.id, r.reporter_id, reporter.username AS reporter_username,
              r.target_type, r.target_id, r.reason, r.detail, r.status,
              r.created_at, r.updated_at, cr.case_id
         FROM report r
         JOIN profile reporter ON reporter.user_id = r.reporter_id
         LEFT JOIN case_report cr ON cr.report_id = r.id
        WHERE r.id = $1`,
      [reportId],
    );
    const report = result.rows[0];
    if (!report) throw Errors.notFound('Report not found');
    return {
      id: report.id,
      reporter_id: report.reporter_id,
      reporter_username: report.reporter_username,
      target_type: report.target_type,
      target_id: report.target_id,
      reason: report.reason,
      detail: report.detail,
      status: report.status,
      case_id: report.case_id,
      created_at: report.created_at.toISOString(),
      updated_at: report.updated_at.toISOString(),
      snapshot: await this.targetSnapshot(
        report.target_type,
        report.target_id,
        this.database as unknown as QueryRunner,
      ),
    };
  }

  async triage(staffId: string, reportId: string, dto: TriageReportDto) {
    return this.database.transaction(async (client) => {
      const reportResult = await client.query<ReportRow>(
        `SELECT r.id, r.reporter_id, reporter.username AS reporter_username,
                r.target_type, r.target_id, r.reason, r.detail, r.status,
                r.created_at, r.updated_at, cr.case_id
           FROM report r
           JOIN profile reporter ON reporter.user_id = r.reporter_id
           LEFT JOIN case_report cr ON cr.report_id = r.id
          WHERE r.id = $1
          FOR UPDATE OF r`,
        [reportId],
      );
      const report = reportResult.rows[0];
      if (!report) throw Errors.notFound('Report not found');
      if (report.case_id) {
        throw Errors.conflict('case_exists', 'This report is already attached to a case');
      }
      if (report.status === 'resolved' || report.status === 'dismissed') {
        throw Errors.conflict('report_closed', 'A closed report cannot be triaged');
      }
      const subjectUserId =
        dto.subject_user_id ?? (await this.authorFor(report.target_type, report.target_id, client));
      const caseId = uuidv7();
      await client.query(
        `INSERT INTO moderation_case
           (id, assigned_staff_id, state, priority, subject_user_id, summary)
         VALUES ($1, $2, 'open', $3, $4, $5)`,
        [
          caseId,
          staffId,
          dto.priority ?? 2,
          subjectUserId,
          dto.summary ?? report.detail ?? report.reason,
        ],
      );
      await client.query(
        `INSERT INTO case_report (case_id, report_id) VALUES ($1, $2)`,
        [caseId, reportId],
      );
      await client.query(
        `UPDATE report SET status = 'triaged', updated_at = now() WHERE id = $1`,
        [reportId],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.case_opened',
          targetType: 'moderation_case',
          targetId: caseId,
          before: { report_status: report.status },
          after: {
            report_id: reportId,
            priority: dto.priority ?? 2,
            subject_user_id: subjectUserId,
          },
        },
        client,
      );
      return this.caseDetail(caseId, client);
    });
  }

  async listCases(query: CaseQueueQueryDto) {
    const limit = clampLimit(query.limit, 100);
    const cursor = decodeCursor(query.cursor, 3);
    const values: unknown[] = [limit + 1];
    const clauses: string[] = [];
    if (query.state) {
      values.push(query.state);
      clauses.push(`c.state = $${String(values.length)}`);
    }
    if (query.priority) {
      values.push(query.priority);
      clauses.push(`c.priority = $${String(values.length)}`);
    }
    if (cursor) {
      values.push(Number(cursor[0]), String(cursor[1]), String(cursor[2]));
      clauses.push(
        `(c.priority, c.opened_at, c.id) > ($${String(values.length - 2)}::smallint, $${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    const result = await this.database.query<CaseRow>(
      `SELECT c.id, c.assigned_staff_id, c.state, c.priority, c.resolution,
              c.subject_user_id, c.summary, c.opened_at, c.closed_at, c.updated_at,
              (SELECT count(*)::int FROM case_report cr WHERE cr.case_id = c.id) AS report_count,
              (SELECT count(*)::int FROM moderation_decision d WHERE d.case_id = c.id) AS decision_count,
              (SELECT count(*)::int FROM appeal a
                 JOIN moderation_decision d ON d.id = a.decision_id
                WHERE d.case_id = c.id) AS appeal_count
         FROM moderation_case c
        ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
        ORDER BY c.priority ASC, c.opened_at ASC, c.id ASC
        LIMIT $1`,
      values,
    );
    return page(result.rows, limit, (row) =>
      encodeCursor([row.priority, row.opened_at.toISOString(), row.id]),
    );
  }

  async caseDetail(caseId: string, client?: QueryRunner) {
    const db = (client ?? this.database) as unknown as QueryRunner;
    const caseResult = await db.query<CaseRow>(
      `SELECT c.id, c.assigned_staff_id, c.state, c.priority, c.resolution,
              c.subject_user_id, c.summary, c.opened_at, c.closed_at, c.updated_at,
              (SELECT count(*)::int FROM case_report cr WHERE cr.case_id = c.id) AS report_count,
              (SELECT count(*)::int FROM moderation_decision d WHERE d.case_id = c.id) AS decision_count,
              (SELECT count(*)::int FROM appeal a
                 JOIN moderation_decision d ON d.id = a.decision_id
                WHERE d.case_id = c.id) AS appeal_count
         FROM moderation_case c WHERE c.id = $1`,
      [caseId],
    );
    const moderationCase = caseResult.rows[0];
    if (!moderationCase) throw Errors.notFound('Moderation case not found');
    const [reports, notes, decisions, enforcements, appeals] = await Promise.all([
      db.query<ReportRow>(
        `SELECT r.id, r.reporter_id, reporter.username AS reporter_username,
                r.target_type, r.target_id, r.reason, r.detail, r.status,
                r.created_at, r.updated_at, cr.case_id
           FROM case_report cr
           JOIN report r ON r.id = cr.report_id
           JOIN profile reporter ON reporter.user_id = r.reporter_id
          WHERE cr.case_id = $1
          ORDER BY r.created_at`,
        [caseId],
      ),
      db.query<{ id: string; staff_id: string; body: string; created_at: Date }>(
        `SELECT id, staff_id, body, created_at FROM moderation_note
          WHERE case_id = $1 ORDER BY created_at`,
        [caseId],
      ),
      db.query<DecisionRow>(
        `SELECT id, case_id, deciding_staff_id, decision, reason, decided_at
           FROM moderation_decision WHERE case_id = $1 ORDER BY decided_at`,
        [caseId],
      ),
      db.query<EnforcementRow>(
        `SELECT e.id, e.target_user_id, e.kind, e.scope, e.starts_at, e.ends_at,
                e.reason, e.revoked_at, e.decision_id, e.created_at
           FROM enforcement e
           JOIN moderation_decision d ON d.id = e.decision_id
          WHERE d.case_id = $1 ORDER BY e.created_at`,
        [caseId],
      ),
      db.query<AppealRow>(
        `SELECT a.id, a.decision_id, a.appellant_id, a.body, a.state,
                a.resolver_id, a.resolved_at, a.created_at
           FROM appeal a
           JOIN moderation_decision d ON d.id = a.decision_id
          WHERE d.case_id = $1 ORDER BY a.created_at`,
        [caseId],
      ),
    ]);
    const evidence = [];
    for (const report of reports.rows) {
      evidence.push({
        report_id: report.id,
        target_type: report.target_type,
        target_id: report.target_id,
        snapshot: await this.targetSnapshot(report.target_type, report.target_id, db),
      });
    }
    return {
      id: moderationCase.id,
      assigned_staff_id: moderationCase.assigned_staff_id,
      state: moderationCase.state,
      priority: moderationCase.priority,
      resolution: moderationCase.resolution,
      subject_user_id: moderationCase.subject_user_id,
      summary: moderationCase.summary,
      opened_at: moderationCase.opened_at.toISOString(),
      closed_at: iso(moderationCase.closed_at),
      updated_at: moderationCase.updated_at.toISOString(),
      report_count: moderationCase.report_count,
      decision_count: moderationCase.decision_count,
      appeal_count: moderationCase.appeal_count,
      reports: reports.rows.map((row) => ({
        id: row.id,
        reporter_id: row.reporter_id,
        reporter_username: row.reporter_username,
        target_type: row.target_type,
        target_id: row.target_id,
        reason: row.reason,
        detail: row.detail,
        status: row.status,
        created_at: row.created_at.toISOString(),
      })),
      evidence,
      notes: notes.rows.map((row) => ({
        id: row.id,
        staff_id: row.staff_id,
        body: row.body,
        created_at: row.created_at.toISOString(),
      })),
      decisions: decisions.rows.map((row) => ({
        id: row.id,
        deciding_staff_id: row.deciding_staff_id,
        decision: row.decision,
        reason: row.reason,
        decided_at: row.decided_at.toISOString(),
      })),
      enforcements: enforcements.rows.map((row) => this.enforcementResponse(row)),
      appeals: appeals.rows.map((row) => ({
        id: row.id,
        decision_id: row.decision_id,
        appellant_id: row.appellant_id,
        body: row.body,
        state: row.state,
        resolver_id: row.resolver_id,
        resolved_at: iso(row.resolved_at),
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async assign(staffId: string, caseId: string, dto: CaseAssignDto) {
    const assignee = dto.staff_id ?? staffId;
    if (dto.staff_id) {
      const staff = await this.database.query(
        'SELECT 1 FROM staff_user WHERE id = $1 AND is_active',
        [dto.staff_id],
      );
      if (staff.rows.length === 0) throw Errors.notFound('Staff member not found');
    }
    return this.database.transaction(async (client) => {
      const updated = await client.query(
        `UPDATE moderation_case
            SET assigned_staff_id = $2, state = CASE WHEN state = 'open' THEN 'investigating' ELSE state END,
                updated_at = now()
          WHERE id = $1 AND state IN ('open', 'investigating', 'awaiting_information')
          RETURNING id`,
        [caseId, assignee],
      );
      if (updated.rows.length === 0) throw Errors.conflict('case_closed', 'The case is closed');
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.case_assigned',
          targetType: 'moderation_case',
          targetId: caseId,
          after: { assigned_staff_id: assignee },
        },
        client,
      );
      return this.caseDetail(caseId, client);
    });
  }

  async addNote(staffId: string, caseId: string, dto: CaseNoteDto) {
    return this.database.transaction(async (client) => {
      const exists = await client.query('SELECT 1 FROM moderation_case WHERE id = $1', [caseId]);
      if (exists.rows.length === 0) throw Errors.notFound('Moderation case not found');
      const noteId = uuidv7();
      await client.query(
        `INSERT INTO moderation_note (id, case_id, staff_id, body) VALUES ($1, $2, $3, $4)`,
        [noteId, caseId, staffId, dto.body],
      );
      await client.query(
        `UPDATE moderation_case SET updated_at = now() WHERE id = $1`,
        [caseId],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.note_added',
          targetType: 'moderation_case',
          targetId: caseId,
          after: { note_id: noteId },
        },
        client,
      );
      return this.caseDetail(caseId, client);
    });
  }

  async decide(staffId: string, caseId: string, dto: CaseDecisionDto) {
    return this.database.transaction(async (client) => {
      const caseResult = await client.query<CaseRow>(
        `SELECT id, assigned_staff_id, state, priority, resolution, subject_user_id,
                summary, opened_at, closed_at, updated_at, 0 AS report_count,
                0 AS decision_count, 0 AS appeal_count
           FROM moderation_case WHERE id = $1 FOR UPDATE`,
        [caseId],
      );
      const moderationCase = caseResult.rows[0];
      if (!moderationCase) throw Errors.notFound('Moderation case not found');
      if (moderationCase.state === 'closed' || moderationCase.state === 'resolved') {
        throw Errors.conflict('case_closed', 'The case is already resolved');
      }
      const reports = await client.query<ReportRow>(
        `SELECT r.id, r.reporter_id, ''::text AS reporter_username, r.target_type,
                r.target_id, r.reason, r.detail, r.status, r.created_at, r.updated_at,
                cr.case_id
           FROM case_report cr JOIN report r ON r.id = cr.report_id
          WHERE cr.case_id = $1`,
        [caseId],
      );
      const targetUserId =
        dto.target_user_id ??
        moderationCase.subject_user_id ??
        (reports.rows[0]
          ? await this.authorFor(reports.rows[0].target_type, reports.rows[0].target_id, client)
          : null);
      const needsTarget = ['warn', 'restrict', 'suspend', 'ban', 'reinstate'].includes(
        dto.decision,
      );
      if (needsTarget && !targetUserId) {
        throw Errors.validation([
          {
            field: 'target_user_id',
            code: 'required',
            message: 'target_user_id is required for this decision',
          },
        ]);
      }
      if (targetUserId) {
        const target = await client.query<{ status: string }>(
          'SELECT status FROM app_user WHERE id = $1 FOR UPDATE',
          [targetUserId],
        );
        if (target.rows.length === 0) throw Errors.notFound('Target member not found');
      }

      const decisionId = uuidv7();
      await client.query(
        `INSERT INTO moderation_decision (id, case_id, deciding_staff_id, decision, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [decisionId, caseId, staffId, dto.decision, dto.reason],
      );

      const removed: Array<{ type: string; id: string }> = [];
      if (dto.decision === 'remove_content') {
        const targets =
          dto.content_target_type && dto.content_target_id
            ? [{ type: dto.content_target_type, id: dto.content_target_id }]
            : reports.rows.map((report) => ({
                type: report.target_type,
                id: report.target_id,
              }));
        for (const target of targets) {
          if (await this.removeContent(target.type, target.id, client)) {
            removed.push(target);
            await this.audit.record(
              {
                actorType: 'staff',
                actorId: staffId,
                action: 'moderation.content_removed',
                targetType: target.type,
                targetId: target.id,
                reason: dto.reason,
                after: { decision_id: decisionId },
              },
              client,
            );
          }
        }
      }

      let enforcementId: string | null = null;
      if (dto.decision === 'reinstate' && targetUserId) {
        await client.query(
          `UPDATE enforcement
              SET revoked_at = now(), revoked_by = $2
            WHERE target_user_id = $1 AND revoked_at IS NULL`,
          [targetUserId, staffId],
        );
        const remaining = await client.query(
          `SELECT 1 FROM enforcement
            WHERE target_user_id = $1 AND revoked_at IS NULL
              AND kind IN ('restriction', 'suspension', 'ban')
              AND (ends_at IS NULL OR ends_at > now())`,
          [targetUserId],
        );
        if (remaining.rows.length === 0) {
          await client.query(
            `UPDATE app_user SET status = 'active', updated_at = now()
              WHERE id = $1 AND status IN ('restricted', 'suspended', 'banned')`,
            [targetUserId],
          );
        }
      } else {
        const kind =
          dto.decision === 'warn'
            ? 'warning'
            : dto.decision === 'restrict'
              ? 'restriction'
              : dto.decision === 'suspend'
                ? 'suspension'
                : dto.decision === 'ban'
                  ? 'ban'
                  : dto.decision === 'remove_content'
                    ? 'content_removal'
                    : null;
        if (kind && targetUserId) {
          const defaultEnd =
            kind === 'restriction'
              ? "now() + interval '7 days'"
              : kind === 'suspension'
                ? "now() + interval '30 days'"
                : 'NULL::timestamptz';
          enforcementId = uuidv7();
          await client.query(
            `INSERT INTO enforcement
               (id, target_user_id, deciding_staff_id, decision_id, kind, scope,
                starts_at, ends_at, reason)
             VALUES ($1, $2, $3, $4, $5, $6, now(),
                     ${dto.ends_at ? '$7::timestamptz' : defaultEnd}, $${dto.ends_at ? '8' : '7'})`,
            [
              enforcementId,
              targetUserId,
              staffId,
              decisionId,
              kind,
              dto.scope ?? 'account',
              ...(dto.ends_at ? [dto.ends_at, dto.reason] : [dto.reason]),
            ],
          );
          if (kind === 'restriction' || kind === 'suspension' || kind === 'ban') {
            const status =
              kind === 'restriction'
                ? 'restricted'
                : kind === 'suspension'
                  ? 'suspended'
                  : 'banned';
            await client.query(
              `UPDATE app_user SET status = $2, updated_at = now() WHERE id = $1`,
              [targetUserId, status],
            );
          }
        }
      }

      await client.query(
        `UPDATE report r
            SET status = CASE WHEN $2 = 'no_action' THEN 'dismissed' ELSE 'resolved' END,
                updated_at = now()
           FROM case_report cr
          WHERE cr.case_id = $1 AND r.id = cr.report_id`,
        [caseId, dto.decision],
      );
      await client.query(
        `UPDATE moderation_case
            SET state = 'resolved', resolution = $2, closed_at = now(), updated_at = now()
          WHERE id = $1`,
        [caseId, dto.reason],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.decision',
          targetType: 'moderation_case',
          targetId: caseId,
          after: {
            decision_id: decisionId,
            decision: dto.decision,
            target_user_id: targetUserId,
            enforcement_id: enforcementId,
            removed,
          },
          reason: dto.reason,
        },
        client,
      );
      return {
        ...(await this.caseDetail(caseId, client)),
        decision_id: decisionId,
        enforcement_id: enforcementId,
        removed,
      };
    });
  }

  async revokeEnforcement(staffId: string, enforcementId: string, reason: string) {
    return this.database.transaction(async (client) => {
      const result = await client.query<EnforcementRow>(
        `SELECT id, target_user_id, kind, scope, starts_at, ends_at, reason,
                revoked_at, decision_id, created_at
           FROM enforcement WHERE id = $1 FOR UPDATE`,
        [enforcementId],
      );
      const enforcement = result.rows[0];
      if (!enforcement) throw Errors.notFound('Enforcement not found');
      if (enforcement.revoked_at) throw Errors.conflict('already_revoked', 'Enforcement already revoked');
      await client.query(
        `UPDATE enforcement SET revoked_at = now(), revoked_by = $2 WHERE id = $1`,
        [enforcementId, staffId],
      );
      const remaining = await client.query(
        `SELECT 1 FROM enforcement
          WHERE target_user_id = $1 AND revoked_at IS NULL
            AND kind IN ('restriction', 'suspension', 'ban')
            AND (ends_at IS NULL OR ends_at > now())`,
        [enforcement.target_user_id],
      );
      if (remaining.rows.length === 0) {
        await client.query(
          `UPDATE app_user SET status = 'active', updated_at = now()
            WHERE id = $1 AND status IN ('restricted', 'suspended', 'banned')`,
          [enforcement.target_user_id],
        );
      }
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.enforcement_revoked',
          targetType: 'enforcement',
          targetId: enforcementId,
          after: { target_user_id: enforcement.target_user_id },
          reason,
        },
        client,
      );
      return { id: enforcementId, revoked_at: new Date().toISOString() };
    });
  }

  async resolveAppeal(
    staffId: string,
    appealId: string,
    state: 'granted' | 'denied',
    note: string,
  ) {
    return this.database.transaction(async (client) => {
      const result = await client.query<AppealRow>(
        `SELECT id, decision_id, appellant_id, body, state, resolver_id,
                resolved_at, created_at
           FROM appeal WHERE id = $1 FOR UPDATE`,
        [appealId],
      );
      const appeal = result.rows[0];
      if (!appeal) throw Errors.notFound('Appeal not found');
      if (appeal.state === 'granted' || appeal.state === 'denied' || appeal.state === 'withdrawn') {
        throw Errors.conflict('appeal_closed', 'The appeal is already closed');
      }
      await client.query(
        `UPDATE appeal
            SET state = $2, resolver_id = $3, resolved_at = now(), updated_at = now()
          WHERE id = $1`,
        [appealId, state, staffId],
      );
      if (state === 'granted') {
        const enforcement = await client.query<EnforcementRow>(
          `SELECT id, target_user_id, kind, scope, starts_at, ends_at, reason,
                  revoked_at, decision_id, created_at
             FROM enforcement WHERE decision_id = $1 FOR UPDATE`,
          [appeal.decision_id],
        );
        const target = enforcement.rows[0];
        if (target && !target.revoked_at) {
          await client.query(
            `UPDATE enforcement SET revoked_at = now(), revoked_by = $2 WHERE id = $1`,
            [target.id, staffId],
          );
          const remaining = await client.query(
            `SELECT 1 FROM enforcement
              WHERE target_user_id = $1 AND revoked_at IS NULL
                AND kind IN ('restriction', 'suspension', 'ban')
                AND (ends_at IS NULL OR ends_at > now())`,
            [target.target_user_id],
          );
          if (remaining.rows.length === 0) {
            await client.query(
              `UPDATE app_user SET status = 'active', updated_at = now()
                WHERE id = $1 AND status IN ('restricted', 'suspended', 'banned')`,
              [target.target_user_id],
            );
          }
        }
      }
      await client.query(
        `INSERT INTO moderation_note (id, case_id, staff_id, body)
         SELECT $1, d.case_id, $2, $3
           FROM moderation_decision d WHERE d.id = $4`,
        [
          uuidv7(),
          staffId,
          `Appeal ${state}: ${note}`,
          appeal.decision_id,
        ],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'moderation.appeal_resolved',
          targetType: 'appeal',
          targetId: appealId,
          after: { state, appellant_id: appeal.appellant_id },
          reason: note,
        },
        client,
      );
      return { id: appealId, state, resolved_at: new Date().toISOString() };
    });
  }

  async listAppeals(state?: string) {
    const values: unknown[] = [];
    let filter = '';
    if (state) {
      values.push(state);
      filter = `WHERE a.state = $1`;
    }
    const result = await this.database.query<AppealRow>(
      `SELECT a.id, a.decision_id, a.appellant_id, a.body, a.state,
              a.resolver_id, a.resolved_at, a.created_at
         FROM appeal a ${filter}
        ORDER BY a.created_at ASC LIMIT 200`,
      values,
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        decision_id: row.decision_id,
        appellant_id: row.appellant_id,
        body: row.body,
        state: row.state,
        resolver_id: row.resolver_id,
        resolved_at: iso(row.resolved_at),
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async privacyQueue(query: PrivacyQueueQueryDto) {
    const limit = clampLimit(query.limit, 100);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [limit + 1];
    const clauses: string[] = [];
    if (query.status) {
      values.push(query.status);
      clauses.push(`p.status = $${String(values.length)}`);
    }
    if (cursor) {
      values.push(String(cursor[0]), String(cursor[1]));
      clauses.push(
        `(p.due_at, p.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    const result = await this.database.query<{
      id: string;
      requester_id: string | null;
      contact_email: string | null;
      kind: string;
      body: string;
      status: string;
      assigned_staff_id: string | null;
      resolution: string | null;
      due_at: Date;
      resolved_at: Date | null;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT p.id, p.requester_id, p.contact_email, p.kind, p.body, p.status,
              p.assigned_staff_id, p.resolution, p.due_at, p.resolved_at,
              p.created_at, p.updated_at
         FROM privacy_request p
        ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
        ORDER BY p.due_at ASC, p.id ASC
        LIMIT $1`,
      values,
    );
    return page(result.rows, limit, (row) => encodeCursor([row.due_at.toISOString(), row.id]));
  }

  async updatePrivacy(staffId: string, requestId: string, dto: PrivacyUpdateDto) {
    return this.database.transaction(async (client) => {
      const existing = await client.query<{ status: string }>(
        'SELECT status FROM privacy_request WHERE id = $1 FOR UPDATE',
        [requestId],
      );
      if (existing.rows.length === 0) throw Errors.notFound('Privacy request not found');
      const resolved = dto.status === 'resolved' || dto.status === 'rejected';
      await client.query(
        `UPDATE privacy_request
            SET status = $2,
                assigned_staff_id = COALESCE($3, assigned_staff_id),
                resolution = COALESCE($4, resolution),
                resolved_at = CASE WHEN $5::boolean THEN now() ELSE resolved_at END,
                updated_at = now()
          WHERE id = $1`,
        [
          requestId,
          dto.status,
          dto.assigned_staff_id ?? staffId,
          dto.resolution ?? null,
          resolved,
        ],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'privacy.request_updated',
          targetType: 'privacy_request',
          targetId: requestId,
          before: { status: existing.rows[0]!.status },
          after: { status: dto.status },
        },
        client,
      );
      return { id: requestId, status: dto.status, resolved };
    });
  }

  async listFeatureFlags() {
    const result = await this.database.query<{
      key: string;
      enabled: boolean;
      rollout_percent: number;
      owner: string;
      updated_at: Date;
    }>(
      `SELECT key, enabled, rollout_percent, owner, updated_at
         FROM feature_flag ORDER BY key`,
    );
    return { data: result.rows };
  }

  async updateFeatureFlag(staffId: string, key: string, dto: FeatureFlagUpdateDto) {
    return this.database.transaction(async (client) => {
      const existing = await client.query<{
        enabled: boolean;
        rollout_percent: number;
        owner: string;
      }>(
        'SELECT enabled, rollout_percent, owner FROM feature_flag WHERE key = $1 FOR UPDATE',
        [key],
      );
      if (existing.rows.length === 0) throw Errors.notFound('Feature flag not found');
      await client.query(
        `UPDATE feature_flag
            SET enabled = COALESCE($2, enabled),
                rollout_percent = COALESCE($3, rollout_percent),
                owner = COALESCE($4, owner),
                updated_by = $5,
                updated_at = now()
          WHERE key = $1`,
        [
          key,
          dto.enabled ?? null,
          dto.rollout_percent ?? null,
          dto.owner ?? null,
          staffId,
        ],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'feature_flag.updated',
          targetType: 'feature_flag',
          before: existing.rows[0],
          after: dto,
        },
        client,
      );
      const updated = await client.query<{
        key: string;
        enabled: boolean;
        rollout_percent: number;
        owner: string;
        updated_at: Date;
      }>(
        `SELECT key, enabled, rollout_percent, owner, updated_at
           FROM feature_flag WHERE key = $1`,
        [key],
      );
      await this.flags.invalidate(key);
      return updated.rows[0]!;
    });
  }

  private async targetSnapshot(
    targetType: string,
    targetId: string,
    db: QueryRunner,
  ): Promise<Record<string, unknown> | null> {
    const target = TARGETS[targetType];
    if (!target) return null;
    const result = await db.query<{ data: Record<string, unknown> | null }>(
      `SELECT to_jsonb(t) AS data FROM ${target.table} t WHERE ${target.key} = $1`,
      [targetId],
    );
    const data = result.rows[0]?.data;
    if (!data) return null;
    delete data.password_hash;
    delete data.refresh_token_hash;
    return data;
  }

  private async removeContent(
    targetType: string,
    targetId: string,
    client: PoolClient,
  ): Promise<boolean> {
    let result;
    switch (targetType) {
      case 'post':
        result = await client.query(
          `UPDATE post SET moderation_state = 'rejected', deleted_at = COALESCE(deleted_at, now()),
             updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'comment':
        result = await client.query(
          `UPDATE comment SET moderation_state = 'rejected', deleted_at = COALESCE(deleted_at, now()),
             updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'moment':
        result = await client.query(
          `UPDATE moment SET moderation_state = 'rejected', deleted_at = COALESCE(deleted_at, now()),
             updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'message':
        result = await client.query(
          `UPDATE message SET deleted_at = COALESCE(deleted_at, now()), updated_at = now()
            WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'club':
        result = await client.query(
          `UPDATE club SET is_active = false, updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'crew':
        result = await client.query(
          `UPDATE crew SET is_active = false, updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'event':
        result = await client.query(
          `UPDATE event SET status = 'cancelled', cancelled_at = now(), updated_at = now()
            WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'venue':
        result = await client.query(
          `UPDATE venue SET is_active = false, updated_at = now() WHERE id = $1 RETURNING id`,
          [targetId],
        );
        break;
      case 'professional':
        result = await client.query(
          `UPDATE professional_profile SET status = 'suspended', updated_at = now()
            WHERE user_id = $1 RETURNING user_id`,
          [targetId],
        );
        break;
      case 'booking_review':
        result = await client.query(
          'DELETE FROM booking_review WHERE id = $1 RETURNING id',
          [targetId],
        );
        break;
      default:
        return false;
    }
    return result.rows.length > 0;
  }

  private enforcementResponse(row: EnforcementRow) {
    return {
      id: row.id,
      target_user_id: row.target_user_id,
      kind: row.kind,
      scope: row.scope,
      starts_at: row.starts_at.toISOString(),
      ends_at: iso(row.ends_at),
      reason: row.reason,
      revoked_at: iso(row.revoked_at),
      decision_id: row.decision_id,
      created_at: row.created_at.toISOString(),
    };
  }
}
