import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DISTANCE_BANDS = [
  'under_1km',
  'under_5km',
  'under_25km',
  'same_city',
  'anywhere',
] as const;

export const AVAILABILITY_BUCKETS = [
  'weekday_morning',
  'weekday_evening',
  'weekend',
  'flexible',
] as const;

export class ConnectionRequestDto {
  @Matches(UUID_SHAPE)
  user_id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  message?: string;
}

export class PeopleSearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @IsIn(DISTANCE_BANDS)
  distance_band?: string;

  @IsOptional()
  @IsIn(AVAILABILITY_BUCKETS)
  availability?: string;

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

export class ConnectionRequestListQueryDto {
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

export class InviteCreateDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  max_uses?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  expires_in_days?: number;
}

export class InviteAcceptDto {
  @IsString()
  @Matches(/^[A-Z0-9]{8,24}$/i)
  code!: string;
}

export class PageQueryDto {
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
