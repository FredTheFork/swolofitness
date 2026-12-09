import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const EVENT_VISIBILITIES = [
  'public',
  'followers',
  'connections',
  'club',
  'crew',
  'invite_only',
] as const;
export const EVENT_JOIN_POLICIES = ['open', 'request', 'invite_only', 'members_only'] as const;
export const EVENT_LEVELS = ['beginner', 'intermediate', 'advanced', 'all_levels'] as const;
export const EVENT_INTENSITIES = ['low', 'moderate', 'high'] as const;

export class EventSearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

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
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  center_latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  center_longitude?: number;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  crew_id?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  open_invite?: boolean;

  @IsOptional()
  @IsIn(['upcoming', 'past'])
  period?: string;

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

export class EventCreateDto {
  @IsString()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  meeting_point_latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  meeting_point_longitude?: number;

  @IsString()
  starts_at!: string;

  @IsString()
  @MaxLength(64)
  timezone!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  duration_minutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  waitlist_enabled?: boolean;

  @IsIn(EVENT_VISIBILITIES)
  visibility!: string;

  @IsIn(EVENT_JOIN_POLICIES)
  join_policy!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  crew_id?: string;

  @IsOptional()
  @IsIn(EVENT_LEVELS)
  level?: string;

  @IsOptional()
  @IsIn(EVENT_INTENSITIES)
  intensity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  equipment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  accessibility_notes?: string;

  @IsOptional()
  @IsBoolean()
  accessibility_verified?: boolean;

  @IsOptional()
  @IsBoolean()
  is_open_invite?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000000)
  price_amount_minor?: number;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  price_currency_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  cancellation_policy?: string;

  @IsOptional()
  @IsBoolean()
  allow_maybe?: boolean;

  @IsOptional()
  @IsBoolean()
  attendance_confirmation_required?: boolean;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  emergency_contact_note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  organiser_contact_note?: string;
}

export class EventUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  meeting_point_latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  meeting_point_longitude?: number;

  @IsOptional()
  @IsString()
  starts_at?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  duration_minutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  waitlist_enabled?: boolean;

  @IsOptional()
  @IsIn(EVENT_VISIBILITIES)
  visibility?: string;

  @IsOptional()
  @IsIn(EVENT_JOIN_POLICIES)
  join_policy?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  crew_id?: string;

  @IsOptional()
  @IsIn(EVENT_LEVELS)
  level?: string;

  @IsOptional()
  @IsIn(EVENT_INTENSITIES)
  intensity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  equipment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  accessibility_notes?: string;

  @IsOptional()
  @IsBoolean()
  accessibility_verified?: boolean;

  @IsOptional()
  @IsBoolean()
  is_open_invite?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  price_amount_minor?: number;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  price_currency_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  cancellation_policy?: string;

  @IsOptional()
  @IsBoolean()
  allow_maybe?: boolean;

  @IsOptional()
  @IsBoolean()
  attendance_confirmation_required?: boolean;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  emergency_contact_note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  organiser_contact_note?: string;
}

export class EventSeriesCreateDto {
  @ValidateNested()
  @Type(() => EventCreateDto)
  event!: EventCreateDto;

  @IsString()
  @MaxLength(500)
  rrule!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  starts_on!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  ends_on?: string;

  @IsString()
  @MaxLength(64)
  timezone!: string;
}

export class EventSeriesUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rrule?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  ends_on?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;

  @IsOptional()
  @IsIn(EVENT_LEVELS)
  level?: string;

  @IsOptional()
  @IsIn(EVENT_INTENSITIES)
  intensity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  accessibility_notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  cancellation_policy?: string;

  @IsOptional()
  @IsBoolean()
  allow_maybe?: boolean;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;

  /**
   * Material changes notify all RSVP/waitlist participants. Defaults to true.
   */
  @IsOptional()
  @IsBoolean()
  notify_participants?: boolean;
}

export class EventRsvpDto {
  @IsIn(['going', 'interested', 'maybe', 'not_going', 'requested'])
  state!: string;
}

export class EventCancelDto {
  @IsIn(['instance', 'series'])
  scope!: string;

  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class EventAttendanceDto {
  @IsIn(['confirmed', 'checked_in', 'no_show', 'cancelled'])
  state!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  user_id?: string;
}

export class EventRecapDto {
  @IsString()
  @MaxLength(5000)
  recap!: string;
}

export class EventFeedbackDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  body?: string;
}

export class EventAlbumCreateDto {
  @IsString()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

export class EventAlbumItemDto {
  @Matches(UUID_SHAPE)
  media_id!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  position?: number;
}

export class ParticipantVisibilityDto {
  @IsBoolean()
  visible_to_others!: boolean;
}

export class EventReportDto {
  @IsIn(['safety', 'harassment', 'misleading', 'venue', 'other'])
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  detail?: string;
}

export class EventBatchQueryDto {
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(UUID_SHAPE, { each: true })
  ids!: string[];
}

export class EventInvitationDto {
  @Matches(UUID_SHAPE)
  invitee_id!: string;
}
