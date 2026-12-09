export type HealthStatus = 'ok' | 'degraded';

export interface DependencyHealth {
  readonly name: 'database' | 'redis';
  readonly status: HealthStatus;
  readonly latency_ms: number;
  readonly error?: string;
}

export interface HealthReport {
  readonly status: HealthStatus;
  readonly checks: readonly DependencyHealth[];
}

export interface HealthProbe {
  ping(): Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 3_000;

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/**
 * Reports whether this process can serve requests. Detailed dependency errors
 * stay on the operational readiness route; the public contract exposes only the
 * aggregate status.
 */
export class HealthService {
  constructor(
    private readonly probes: Readonly<Record<'database' | 'redis', HealthProbe>>,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {}

  async check(): Promise<HealthReport> {
    const names = ['database', 'redis'] as const;
    const checks = await Promise.all(
      names.map(async (name): Promise<DependencyHealth> => {
        const started = performance.now();
        try {
          await withTimeout(this.probes[name].ping(), this.timeoutMs);
          return {
            name,
            status: 'ok',
            latency_ms: Math.round(performance.now() - started),
          };
        } catch (error) {
          return {
            name,
            status: 'degraded',
            latency_ms: Math.round(performance.now() - started),
            error: error instanceof Error ? error.message : 'unknown error',
          };
        }
      }),
    );

    return {
      status: checks.every((check) => check.status === 'ok') ? 'ok' : 'degraded',
      checks,
    };
  }
}
