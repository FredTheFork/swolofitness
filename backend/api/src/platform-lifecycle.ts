import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Cache, Database } from '@swolo/platform';

@Injectable()
export class PlatformLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Cache) private readonly cache: Cache,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.database.close(), this.cache.close()]);
  }
}
