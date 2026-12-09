import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { PlacesService } from '../geolocation/places.service.js';
import type { LocationUpdateDto } from './dto.js';

interface LocationRow {
  city: string | null;
  region: string | null;
  country_code: string | null;
  source: string;
  accuracy_metres: number;
  has_coordinates: boolean;
  updated_at: Date;
}

/**
 * Owns the member's coarse home area. The stored point is deliberately rounded
 * to roughly 1 km before insert, and it is never returned by any endpoint: the
 * member sees their town and accuracy, other members see only a distance band.
 */
@Injectable()
export class LocationService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(PlacesService) private readonly places: PlacesService,
  ) {}

  async get(userId: string): Promise<LocationRow | null> {
    const result = await this.database.query<LocationRow>(
      `SELECT city, region, country_code, source, accuracy_metres,
              (location IS NOT NULL) AS has_coordinates, updated_at
         FROM profile_location WHERE user_id = $1`,
      [userId],
    );
    return result.rows[0] ?? null;
  }

  async set(userId: string, dto: LocationUpdateDto): Promise<LocationRow> {
    const hasLatitude = dto.latitude !== undefined;
    const hasLongitude = dto.longitude !== undefined;
    if (hasLatitude !== hasLongitude) {
      throw Errors.validation([
        {
          field: hasLatitude ? 'longitude' : 'latitude',
          code: 'invalid_value',
          message: 'latitude and longitude must be supplied together',
        },
      ]);
    }

    const city = dto.city?.trim() ?? null;
    const region = dto.region?.trim() ?? null;
    let countryCode = dto.country_code ?? null;
    let longitude: number | null = null;
    let latitude: number | null = null;
    let source: 'manual' | 'coarse_device';
    let accuracy = 2000;

    if (hasLatitude && hasLongitude) {
      // Two decimal places is ~1.1 km at the equator. The raw fix is discarded
      // in this method and never written to the database or logs.
      longitude = Number(dto.longitude?.toFixed(2));
      latitude = Number(dto.latitude?.toFixed(2));
      source = 'coarse_device';
      accuracy = 2000;
    } else if (city) {
      source = 'manual';
      accuracy = 5000;
      try {
        const query = [city, region, countryCode].filter(Boolean).join(', ');
        const results = await this.places.search({
          query,
          ...(countryCode ? { countryCode } : {}),
        });
        const first = results[0];
        if (first?.latitude !== undefined && first.latitude !== null && first.longitude !== null) {
          latitude = Number(first.latitude.toFixed(2));
          longitude = Number(first.longitude.toFixed(2));
        }
        if (!countryCode) {
          const match = /,\s*([A-Z]{2})$/.exec(first?.description ?? '');
          countryCode = match?.[1] ?? null;
        }
      } catch (error) {
        // A configured provider that fails must not block manual town search;
        // the town is still stored and proximity stays unavailable.
        if (error instanceof Error && error.name === 'AppError') throw error;
      }
    } else {
      throw Errors.validation([
        {
          field: 'city',
          code: 'invalid_value',
          message: 'provide a town, or a latitude and longitude',
        },
      ]);
    }

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO profile_location
           (user_id, location, accuracy_metres, source, city, region, country_code)
         VALUES ($1,
                 CASE WHEN $2::float8 IS NULL THEN NULL
                      ELSE ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography
                 END,
                 $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE
           SET location = EXCLUDED.location,
               accuracy_metres = EXCLUDED.accuracy_metres,
               source = EXCLUDED.source,
               city = EXCLUDED.city,
               region = EXCLUDED.region,
               country_code = EXCLUDED.country_code`,
        [userId, longitude, latitude, accuracy, source, city, region, countryCode],
      );
      if (city) {
        await client.query(
          `UPDATE profile
              SET city = COALESCE($2, city),
                  region = COALESCE($3, region),
                  country_code = COALESCE($4, country_code)
            WHERE user_id = $1`,
          [userId, city, region, countryCode],
        );
      }
    });

    const stored = await this.get(userId);
    if (!stored) throw Errors.dependency('Location could not be stored');
    return stored;
  }

  async clear(userId: string): Promise<void> {
    await this.database.query('DELETE FROM profile_location WHERE user_id = $1', [userId]);
  }
}
