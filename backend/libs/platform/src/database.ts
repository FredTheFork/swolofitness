import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export interface DatabaseOptions {
  readonly connectionString: string;
  readonly applicationName: string;
  readonly maxConnections?: number;
}

function isPoolError(error: Error): boolean {
  return error.message.includes('Connection terminated') || error.message.includes('timeout');
}

/**
 * Thin infrastructure wrapper around PostgreSQL. Domain repositories own their
 * SQL; this class owns connection lifecycle and transaction boundaries.
 */
export class Database {
  readonly #pool: Pool;

  constructor(options: DatabaseOptions) {
    this.#pool = new Pool({
      connectionString: options.connectionString,
      application_name: options.applicationName,
      max: options.maxConnections ?? 10,
      connectionTimeoutMillis: 3_000,
      idleTimeoutMillis: 30_000,
      query_timeout: 5_000,
      statement_timeout: 5_000,
    });
    this.#pool.on('error', () => {
      // Pool errors are surfaced through ping/query callers and logged by the
      // process-level logger. An idle client error must not crash the process.
    });
  }

  async ping(): Promise<void> {
    await this.#pool.query('SELECT 1');
  }

  /** Parameterised only. Callers never concatenate user input into SQL. */
  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values: readonly unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.#pool.query<T>(text, [...values]);
  }

  /**
   * Runs `work` in a single transaction. Any throw rolls back. The client is
   * passed explicitly so no module can accidentally run a statement outside the
   * boundary while a transaction is open.
   */
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

export function isTransientDatabaseError(error: unknown): boolean {
  return error instanceof Error && isPoolError(error);
}
