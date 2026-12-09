import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import type { PoolClient } from 'pg';

export interface OutboxEvent {
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly eventType: string;
  readonly payload: Record<string, unknown>;
}

/**
 * Transactional outbox. An event is written in the same transaction as the
 * state change; a dispatcher may deliver it later without losing the event if
 * the process dies after commit.
 */
@Injectable()
export class OutboxService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async publish(event: OutboxEvent, client?: PoolClient): Promise<string> {
    const id = uuidv7();
    const sql = `INSERT INTO outbox_event
        (id, aggregate_type, aggregate_id, event_type, payload)
      VALUES ($1, $2, $3, $4, $5)`;
    const values = [
      id,
      event.aggregateType,
      event.aggregateId,
      event.eventType,
      JSON.stringify(event.payload),
    ];
    if (client) {
      await client.query(sql, values);
    } else {
      await this.database.query(sql, values);
    }
    return id;
  }
}
