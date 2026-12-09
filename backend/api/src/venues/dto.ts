import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const VENUE_TYPES = [
  'gym',
  'independent_gym',
  'fitness_studio',
  'pilates_studio',
  'yoga_studio',
  'martial_arts',
  'swimming_pool',
  'running_track',
  'sports_centre',
  'climbing',
  'cycling',
  'outdoor_fitness',
  'public_sports',
  'other',
] as const;

export type VenueType = (typeof VENUE_TYPES)[number];

export const VENUE_SORTS = ['distance', 'name', 'relevance'] as const;

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class VenueSearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @IsIn(VENUE_TYPES)
  venue_type?: string;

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
  @Min(0.1)
  @Max(100)
  radius_km?: number;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @IsIn(VENUE_SORTS)
  sort?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class VenueCreateDto {
  @IsString()
  @Length(1, 160)
  name!: string;

  @IsIn(VENUE_TYPES)
  venue_type!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address_line1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address_line2?: string;

  @IsString()
  @Length(1, 120)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  postal_code?: string;

  @Matches(/^[A-Z]{2}$/)
  country_code!: string;

  @IsString()
  @Length(1, 64)
  timezone!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  contact_email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  contact_phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^https:\/\//)
  website_url?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(UUID_SHAPE, { each: true })
  activity_node_ids?: string[];
}

export class VenueUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 160)
  name?: string;

  @IsOptional()
  @IsIn(VENUE_TYPES)
  venue_type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address_line1?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address_line2?: string | null;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  postal_code?: string | null;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;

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
  @IsEmail()
  @MaxLength(254)
  contact_email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  contact_phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^https:\/\//)
  website_url?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @Matches(UUID_SHAPE, { each: true })
  activity_node_ids?: string[];
}

export class VenueClaimDto {
  @IsString()
  @Length(1, 2000)
  evidence!: string;

  @IsString()
  @Length(1, 200)
  relationship!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @Matches(UUID_SHAPE, { each: true })
  media_ids?: string[];
}

export class VenueReportDto {
  @IsString()
  @Length(3, 60)
  reason_code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  detail?: string;
}

export class VenueAnnouncementDto {
  @IsString()
  @Length(1, 120)
  title!: string;

  @IsString()
  @Length(1, 2000)
  body!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/)
  expires_at?: string;
}

export class VenueClaimDecisionDto {
  @IsIn(['approve', 'reject'])
  decision!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class VenueVerificationDto {
  @IsIn(['verified', 'rejected', 'unverified'])
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class VenueMergeDto {
  @Matches(UUID_SHAPE)
  source_venue_id!: string;

  @Matches(UUID_SHAPE)
  target_venue_id!: string;

  @IsString()
  @Length(3, 1000)
  reason!: string;
}

export class VenueClaimListQueryDto {
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected', 'withdrawn', 'all'])
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ActivityIdListDto {
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Matches(UUID_SHAPE, { each: true })
  activity_node_ids!: string[];
}
