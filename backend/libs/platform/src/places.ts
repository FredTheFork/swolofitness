/**
 * Places provider port. Venue discovery is always served by PostGIS; this port
 * only powers manual place search and reverse geocoding. The fixture adapter is
 * the local default and is clearly synthetic; the Mapbox adapter is a real
 * licensed integration that returns `configured: false` until a key exists.
 */

export interface PlaceResult {
  readonly place_id: string;
  readonly description: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}

export interface CoarseAreaResult {
  readonly city: string;
  readonly region: string | null;
  readonly country_code: string;
}

export interface PlaceSearchOptions {
  readonly query: string;
  readonly countryCode?: string;
  readonly latitude?: number;
  readonly longitude?: number;
}

export interface PlacesProvider {
  readonly name: string;
  readonly configured: boolean;
  search(options: PlaceSearchOptions): Promise<PlaceResult[]>;
  reverse(latitude: number, longitude: number): Promise<CoarseAreaResult | null>;
}

export class PlacesProviderUnavailableError extends Error {
  constructor(message = 'The places provider is not configured') {
    super(message);
    this.name = 'PlacesProviderUnavailableError';
  }
}

interface FixturePlace {
  readonly place_id: string;
  readonly name: string;
  readonly region: string;
  readonly country_code: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly postcode: string | null;
}

/**
 * Synthetic, licence-clean places for local development and tests. This is not
 * a basemap and is never enabled in production; `APP_ENV=production` refuses
 * the fixture driver in configuration validation.
 */
export const FIXTURE_PLACES: readonly FixturePlace[] = Object.freeze([
  {
    place_id: 'fixture-london',
    name: 'London',
    region: 'England',
    country_code: 'GB',
    latitude: 51.5072,
    longitude: -0.1276,
    postcode: 'SW1A 1AA',
  },
  {
    place_id: 'fixture-manchester',
    name: 'Manchester',
    region: 'England',
    country_code: 'GB',
    latitude: 53.4808,
    longitude: -2.2426,
    postcode: 'M1 1AE',
  },
  {
    place_id: 'fixture-birmingham',
    name: 'Birmingham',
    region: 'England',
    country_code: 'GB',
    latitude: 52.4862,
    longitude: -1.8904,
    postcode: 'B1 1AA',
  },
  {
    place_id: 'fixture-leeds',
    name: 'Leeds',
    region: 'England',
    country_code: 'GB',
    latitude: 53.8008,
    longitude: -1.5491,
    postcode: 'LS1 1UR',
  },
  {
    place_id: 'fixture-bristol',
    name: 'Bristol',
    region: 'England',
    country_code: 'GB',
    latitude: 51.4545,
    longitude: -2.5879,
    postcode: 'BS1 4DJ',
  },
  {
    place_id: 'fixture-edinburgh',
    name: 'Edinburgh',
    region: 'Scotland',
    country_code: 'GB',
    latitude: 55.9533,
    longitude: -3.1883,
    postcode: 'EH1 1YZ',
  },
  {
    place_id: 'fixture-cardiff',
    name: 'Cardiff',
    region: 'Wales',
    country_code: 'GB',
    latitude: 51.4816,
    longitude: -3.1791,
    postcode: 'CF10 1EP',
  },
  {
    place_id: 'fixture-glasgow',
    name: 'Glasgow',
    region: 'Scotland',
    country_code: 'GB',
    latitude: 55.8642,
    longitude: -4.2518,
    postcode: 'G1 1XW',
  },
  {
    place_id: 'fixture-belfast',
    name: 'Belfast',
    region: 'Northern Ireland',
    country_code: 'GB',
    latitude: 54.5973,
    longitude: -5.9301,
    postcode: 'BT1 5GS',
  },
  {
    place_id: 'fixture-dublin',
    name: 'Dublin',
    region: 'Leinster',
    country_code: 'IE',
    latitude: 53.3498,
    longitude: -6.2603,
    postcode: 'D01 F5P2',
  },
  {
    place_id: 'fixture-amsterdam',
    name: 'Amsterdam',
    region: 'North Holland',
    country_code: 'NL',
    latitude: 52.3676,
    longitude: 4.9041,
    postcode: '1012 JS',
  },
  {
    place_id: 'fixture-berlin',
    name: 'Berlin',
    region: 'Berlin',
    country_code: 'DE',
    latitude: 52.52,
    longitude: 13.405,
    postcode: '10115',
  },
  {
    place_id: 'fixture-paris',
    name: 'Paris',
    region: 'Ile-de-France',
    country_code: 'FR',
    latitude: 48.8566,
    longitude: 2.3522,
    postcode: '75001',
  },
  {
    place_id: 'fixture-new-york',
    name: 'New York',
    region: 'New York',
    country_code: 'US',
    latitude: 40.7128,
    longitude: -74.006,
    postcode: '10001',
  },
  {
    place_id: 'fixture-sydney',
    name: 'Sydney',
    region: 'New South Wales',
    country_code: 'AU',
    latitude: -33.8688,
    longitude: 151.2093,
    postcode: '2000',
  },
]);

function normalise(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * A deterministic fixture adapter. It matches city names and the documented
 * synthetic postcodes only, and its place ids carry a `fixture-` prefix so a
 * caller can never confuse it with a licensed provider result.
 */
export class FixturePlacesProvider implements PlacesProvider {
  readonly name = 'fixture';
  readonly configured = true;

  search(options: PlaceSearchOptions): Promise<PlaceResult[]> {
    const query = normalise(options.query);
    const matches = FIXTURE_PLACES.filter((place) => {
      if (options.countryCode && place.country_code !== options.countryCode) {
        return false;
      }
      return (
        normalise(place.name).includes(query) ||
        normalise(place.region).includes(query) ||
        (place.postcode ? normalise(place.postcode).startsWith(query) : false)
      );
    }).slice(0, 8);

    return Promise.resolve(
      matches.map((place) => ({
        place_id: place.place_id,
        description: `${place.name}, ${place.region}, ${place.country_code}`,
        latitude: place.latitude,
        longitude: place.longitude,
      })),
    );
  }

  reverse(latitude: number, longitude: number): Promise<CoarseAreaResult | null> {
    let nearest: { place: FixturePlace; distance: number } | null = null;
    for (const place of FIXTURE_PLACES) {
      const distance = haversineKm(latitude, longitude, place.latitude, place.longitude);
      if (!nearest || distance < nearest.distance) nearest = { place, distance };
    }
    // The fixture only answers within 50 km, so a coordinate in the sea or an
    // unsupported country does not receive a misleading town.
    if (!nearest || nearest.distance > 50) return Promise.resolve(null);
    return Promise.resolve({
      city: nearest.place.name,
      region: nearest.place.region,
      country_code: nearest.place.country_code,
    });
  }
}

export class MapboxPlacesProvider implements PlacesProvider {
  readonly name = 'mapbox';
  readonly configured: boolean;

  constructor(private readonly accessToken: string | undefined) {
    this.configured = Boolean(accessToken);
  }

  async search(options: PlaceSearchOptions): Promise<PlaceResult[]> {
    const token = this.requireToken();
    const url = new URL(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(options.query)}.json`,
    );
    url.searchParams.set('access_token', token);
    url.searchParams.set('limit', '8');
    url.searchParams.set('types', 'place,postcode,locality,neighborhood');
    if (options.countryCode) url.searchParams.set('country', options.countryCode.toLowerCase());
    if (options.latitude !== undefined && options.longitude !== undefined) {
      url.searchParams.set('proximity', `${String(options.longitude)},${String(options.latitude)}`);
    }
    const payload = await this.request(url);
    const features = Array.isArray(payload.features) ? payload.features : [];
    return features.slice(0, 8).flatMap((feature) => {
      if (typeof feature !== 'object' || feature === null) return [];
      const record = feature as {
        id?: unknown;
        place_name?: unknown;
        center?: unknown;
      };
      if (typeof record.id !== 'string' || typeof record.place_name !== 'string') return [];
      const center = Array.isArray(record.center) ? record.center : [];
      const longitude = typeof center[0] === 'number' ? center[0] : null;
      const latitude = typeof center[1] === 'number' ? center[1] : null;
      return [
        {
          place_id: record.id,
          description: record.place_name,
          latitude,
          longitude,
        },
      ];
    });
  }

  async reverse(latitude: number, longitude: number): Promise<CoarseAreaResult | null> {
    const token = this.requireToken();
    const url = new URL(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${String(longitude)},${String(latitude)}.json`,
    );
    url.searchParams.set('access_token', token);
    url.searchParams.set('types', 'place,locality');
    url.searchParams.set('limit', '1');
    const payload = await this.request(url);
    const features: unknown[] = Array.isArray(payload.features) ? payload.features : [];
    const feature = features[0];
    if (typeof feature !== 'object' || feature === null) return null;
    const record = feature as { context?: unknown; text?: unknown };
    if (typeof record.text !== 'string') return null;
    const context = Array.isArray(record.context) ? record.context : [];
    let region: string | null = null;
    let countryCode = '';
    for (const entry of context) {
      if (typeof entry !== 'object' || entry === null) continue;
      const item = entry as { id?: unknown; text?: unknown };
      if (typeof item.id !== 'string' || typeof item.text !== 'string') continue;
      if (item.id.startsWith('region')) region = item.text;
      if (item.id.startsWith('country') && item.text.length === 2) {
        countryCode = item.text.toUpperCase();
      }
    }
    if (!countryCode) {
      const match = /,\s*([A-Z]{2})$/.exec(
        typeof (feature as { place_name?: unknown }).place_name === 'string'
          ? (feature as { place_name: string }).place_name
          : '',
      );
      countryCode = match?.[1] ?? '';
    }
    if (!countryCode) return null;
    return { city: record.text, region, country_code: countryCode };
  }

  private requireToken(): string {
    if (!this.accessToken) throw new PlacesProviderUnavailableError();
    return this.accessToken;
  }

  private async request(url: URL): Promise<Record<string, unknown>> {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) {
      throw new PlacesProviderUnavailableError('The places provider rejected the request');
    }
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null) {
      throw new PlacesProviderUnavailableError('The places provider returned an invalid response');
    }
    return body as Record<string, unknown>;
  }
}

export function createPlacesProvider(options: {
  driver: 'fixture' | 'licensed';
  apiKey?: string;
}): PlacesProvider {
  if (options.driver === 'fixture') return new FixturePlacesProvider();
  return new MapboxPlacesProvider(options.apiKey);
}

export function haversineKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const radius = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(latitudeB - latitudeA);
  const dLon = toRadians(longitudeB - longitudeA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
}
