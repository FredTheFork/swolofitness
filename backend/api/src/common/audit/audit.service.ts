import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import type { PoolClient } from 'pg';

export interface AuditEntry {
  readonly actorType: 'staff' | 'member' | 'system';
  readonly actorId?: string;
  readonly action: string;
  readonly targetType?: string;
  readonly targetId?: string;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly reason?: string;
  readonly traceId?: string;
}

type Queryable = Pick<PoolClient, 'query'>;

@Injectable()
export class AuditService {
  constructor(@Inject(Database) private readonly database: Database) {}

  /**
   * Writes an immutable audit row. Pass the transaction client whenever the
   * audited mutation is transactional so the record cannot survive a rollback.
   */
  async record(entry: AuditEntry, client?: Queryable): Promise<void> {
    const sql = `INSERT INTO audit_log
      (actor_type, actor_id, action, target_type, target_id, before_state, after_state, reason, trace_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;
    const values = [
      entry.actorType,
      entry.actorId ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId ?? null,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
      entry.reason ?? null,
      entry.traceId ?? null,
    ];
    if (client) {
      await client.query(sql, values);
      return;
    }
    await this.database.query(sql, values);
  }
}
