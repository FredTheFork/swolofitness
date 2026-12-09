import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const SEARCH_TYPES = [
  'people',
  'clubs',
  'crews',
  'events',
  'activities',
  'venues',
  'trainers',
  'posts',
  'hashtags',
] as const;

export type SearchType = (typeof SEARCH_TYPES)[number];

export const AVAILABILITY_FILTERS = [
  'weekday_morning',
  'weekday_afternoon',
  'weekday_evening',
  'weekend_morning',
  'weekend_afternoon',
  'weekend_evening',
  'weekend',
] as const;

export class SearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  /** Comma-separated subset of SEARCH_TYPES. Defaults to every type. */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  types?: string;

  @IsOptional()
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  activity_node_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  country_code?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  radius_km?: number;

  @IsOptional()
  @IsIn(AVAILABILITY_FILTERS)
  availability?: (typeof AVAILABILITY_FILTERS)[number];

  @IsOptional()
  @IsIn(['relevance', 'distance', 'newest', 'popular'])
  sort?: 'relevance' | 'distance' | 'newest' | 'popular';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  offset?: number;
}

export class DiscoveryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  country_code?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  radius_km?: number;

  @IsOptional()
  @IsIn(SEARCH_TYPES)
  activity_type?: SearchType;
}

export class ActivitySearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  locale?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
