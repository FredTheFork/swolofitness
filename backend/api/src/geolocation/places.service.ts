import { Inject, Injectable } from '@nestjs/common';
import {
  Database,
  PlacesProviderUnavailableError,
  sha256Hex,
  type CoarseAreaResult,
  type PlaceResult,
  type PlacesProvider,
} from '@swolo/platform';
import { AppError, Errors } from '../common/app-error.js';
import { PLACES_PROVIDER } from './tokens.js';

interface CacheRow {
  response: unknown;
}

const SEARCH_TTL_SECONDS = 24 * 60 * 60;
const REVERSE_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class PlacesService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(PLACES_PROVIDER) private readonly provider: PlacesProvider,
  ) {}

  async search(options: {
    query: string;
    countryCode?: string;
    latitude?: number;
    longitude?: number;
  }): Promise<PlaceResult[]> {
    const key = sha256Hex(
      JSON.stringify({
        kind: 'search',
        q: options.query.trim().toLowerCase(),
        country: options.countryCode ?? null,
        // A coordinate is rounded to ~11 km before it reaches the cache key, so
        // the cache never stores a precise location history.
        lat: options.latitude === undefined ? null : Number(options.latitude.toFixed(1)),
        lon: options.longitude === undefined ? null : Number(options.longitude.toFixed(1)),
      }),
    );
    const cached = await this.readCache<PlaceResult>('search', key);
    if (cached) return cached;

    try {
      const results = await this.provider.search(options);
      await this.writeCache('search', key, results, SEARCH_TTL_SECONDS);
      return results;
    } catch (error) {
      if (error instanceof PlacesProviderUnavailableError) {
        throw Errors.providerNotConfigured('Place search');
      }
      if (error instanceof AppError) throw error;
      throw Errors.dependency('The places provider is unavailable');
    }
  }

  async reverse(latitude: number, longitude: number): Promise<CoarseAreaResult> {
    const key = sha256Hex(
      JSON.stringify({
        kind: 'reverse',
        lat: Number(latitude.toFixed(3)),
        lon: Number(longitude.toFixed(3)),
      }),
    );
    const cached = await this.readCache<CoarseAreaResult>('reverse', key);
    if (cached) {
      const area = cached[0];
      if (area) return area;
    }

    try {
      const area = await this.provider.reverse(latitude, longitude);
      if (!area) {
        throw Errors.notFound('No town was found for that coordinate');
      }
      await this.writeCache(
        'reverse',
        key,
        [
          {
            city: area.city,
            region: area.region,
            country_code: area.country_code,
          },
        ],
        REVERSE_TTL_SECONDS,
      );
      return area;
    } catch (error) {
      if (error instanceof PlacesProviderUnavailableError) {
        throw Errors.providerNotConfigured('Place search');
      }
      if (error instanceof AppError) throw error;
      throw Errors.dependency('The places provider is unavailable');
    }
  }

  private async readCache<T>(kind: string, key: string): Promise<T[] | null> {
    const result = await this.database.query<CacheRow>(
      `SELECT response FROM place_query_cache
        WHERE provider = $1 AND query_hash = $2 AND expires_at > now()`,
      [`${this.provider.name}:${kind}`, key],
    );
    const response = result.rows[0]?.response;
    return Array.isArray(response) ? (response as T[]) : null;
  }

  private async writeCache(
    kind: string,
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    await this.database.query(
      `INSERT INTO place_query_cache (provider, query_hash, response, expires_at)
       VALUES ($1, $2, $3, now() + ($4 || ' seconds')::interval)
       ON CONFLICT (provider, query_hash)
       DO UPDATE SET response = EXCLUDED.response, expires_at = EXCLUDED.expires_at`,
      [`${this.provider.name}:${kind}`, key, JSON.stringify(value), String(ttlSeconds)],
    );
  }
}
