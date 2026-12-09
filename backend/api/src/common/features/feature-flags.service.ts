import { Inject, Injectable } from '@nestjs/common';
import { Cache, Database, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';
import { Errors } from '../app-error.js';

interface FlagRow {
  enabled: boolean;
  rollout_percent: number;
}

const CACHE_TTL_SECONDS = 30;

/**
 * Runtime feature flags. PostgreSQL is the source of truth; Redis carries the
 * shared evaluation cache so an admin change reaches every API replica
 * immediately without a database read on each request. Rollout percentages
 * are deterministic per subject, so a gradual release does not flicker.
 */
@Injectable()
export class FeatureFlagsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(Cache) private readonly cache: Cache,
  ) {}

  async isEnabled(key: string, subjectId?: string): Promise<boolean> {
    const flag = await this.load(key);
    if (!flag.enabled) return false;
    if (flag.rollout_percent >= 100) return true;
    if (!subjectId) return false;
    return hash(`${key}:${subjectId}`) % 100 < flag.rollout_percent;
  }

  async assertEnabled(key: string, subjectId?: string): Promise<void> {
    if (!(await this.isEnabled(key, subjectId))) {
      throw Errors.dependency('This feature is temporarily unavailable');
    }
  }

  async invalidate(key?: string): Promise<void> {
    try {
      if (key) {
        await this.cache.delete(this.cacheKey(key));
        return;
      }
      // The small fixed flag set makes enumeration cheap and avoids a Redis SCAN.
      const rows = await this.database.query<{ key: string }>('SELECT key FROM feature_flag');
      await Promise.all(rows.rows.map((row) => this.cache.delete(this.cacheKey(row.key))));
    } catch {
      // A flag update must still commit if the cache is unavailable; the
      // cached value expires after 30 seconds and PostgreSQL stays correct.
    }
  }

  private cacheKey(key: string): string {
    return `swolo:${this.config.appEnv}:feature:${key}`;
  }

  private async load(key: string): Promise<FlagRow> {
    const cached = await this.readCache(key);
    if (cached) return cached;
    const result = await this.database.query<FlagRow>(
      'SELECT enabled, rollout_percent FROM feature_flag WHERE key = $1',
      [key],
    );
    const row = result.rows[0] ?? { enabled: false, rollout_percent: 0 };
    const value = { enabled: row.enabled, rollout_percent: row.rollout_percent };
    await this.cache
      .set(this.cacheKey(key), JSON.stringify(value), CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return value;
  }

  private async readCache(key: string): Promise<FlagRow | null> {
    try {
      const raw = await this.cache.get(this.cacheKey(key));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<FlagRow>;
      if (typeof parsed.enabled !== 'boolean' || typeof parsed.rollout_percent !== 'number') {
        return null;
      }
      return { enabled: parsed.enabled, rollout_percent: parsed.rollout_percent };
    } catch {
      // Redis is an optimisation; PostgreSQL remains authoritative.
      return null;
    }
  }
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}
