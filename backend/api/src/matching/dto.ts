import { Type } from 'class-transformer';
import {
  IsBoolean,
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

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class RecommendationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class RecommendationFeedbackDto {
  @IsIn(['dismiss', 'not_for_me', 'hide'])
  kind!: string;
}

export class PartnerSearchQueryDto {
  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/)
  starts_at?: string;

  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'advanced', 'any'])
  level?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class GroupRecommendationDto {
  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/)
  starts_at?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(8)
  size?: number;
}

export class PartnerInvitationDto {
  @Matches(UUID_SHAPE)
  recipient_id!: string;

  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/)
  starts_at!: string;

  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'advanced', 'any'])
  level?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class InvitationListQueryDto {
  @IsOptional()
  @IsIn(['incoming', 'outgoing'])
  direction?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class RoutineUpdateDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  matching_enabled?: boolean;

  @IsOptional()
  @IsIn(['nobody', 'connections'])
  visibility?: string;
}

export class LocationUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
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
}
