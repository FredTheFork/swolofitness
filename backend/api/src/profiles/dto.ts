import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
const EXPERIENCE = ['beginner', 'intermediate', 'advanced'] as const;
// UUIDv7 is the application identifier; `isUUID`'s default versions exclude it.
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ProfileUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 60)
  display_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  avatar_media_id?: string | null;
}

export class UsernameDto {
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-z0-9_]+$/)
  username!: string;
}

export class PrivacyDto {
  @IsBoolean()
  discoverable!: boolean;

  @IsBoolean()
  follower_approval_required!: boolean;

  @IsIn(['nobody', 'connections', 'followers', 'everyone'])
  messaging_policy!: string;

  @IsIn(['nobody', 'connections', 'followers', 'public'])
  availability_visibility!: string;

  @IsIn(['private', 'connections', 'followers', 'public'])
  checkin_visibility!: string;

  @IsIn(['nobody', 'connections', 'followers'])
  presence_visibility!: string;

  @IsBoolean()
  matching_opt_out!: boolean;

  @IsBoolean()
  routine_learning_enabled!: boolean;

  @IsOptional()
  @IsIn(['public', 'followers', 'connections', 'private'])
  profile_visibility?: string;
}

export class ActivityInterestDto {
  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsIn(EXPERIENCE)
  experience_level!: 'beginner' | 'intermediate' | 'advanced';

  @IsOptional()
  @IsBoolean()
  is_favourite?: boolean;
}

export class ActivitiesDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ActivityInterestDto)
  data!: ActivityInterestDto[];
}

export class TrainingPreferencesDto {
  @IsOptional()
  @IsIn(['low', 'moderate', 'high', 'any'])
  intensity?: string;

  @IsOptional()
  @IsArray()
  @IsIn(['gym', 'outdoor', 'studio', 'home'], { each: true })
  environment?: string[];

  @IsOptional()
  @IsIn(['one_to_one', 'small_group', 'large_group', 'any'])
  group_size_preference?: string;

  @IsOptional()
  @IsIn(['train_only', 'socialise', 'both'])
  social_intent?: string;

  @IsOptional()
  @IsIn(['occasionally', 'weekly', 'several_times_week', 'daily'])
  frequency?: string;

  @IsOptional()
  @IsIn(['regular', 'occasional', 'both'])
  partner_preference?: string;

  @IsOptional()
  @IsIn(['clubs', 'crews', 'both', 'none'])
  community_preference?: string;
}

export class AvailabilityWindowDto {
  @IsOptional()
  @Matches(UUID_SHAPE)
  id?: string | null;

  @IsIn(WEEKDAYS)
  weekday!: (typeof WEEKDAYS)[number];

  @IsString()
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  start_local_time!: string;

  @IsString()
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  end_local_time!: string;

  @IsString()
  @Length(1, 64)
  timezone!: string;

  @IsOptional()
  @IsIn(['recurring', 'override'])
  kind?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  valid_from?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  valid_to?: string | null;
}

export class AvailabilityDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowDto)
  data!: AvailabilityWindowDto[];
}

export class FavouriteVenuesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(UUID_SHAPE, { each: true })
  venue_ids!: string[];

  // Applies to every saved venue in this replacement. When omitted, each
  // existing venue keeps its current visibility and new venues default to
  // private, so a routine save never silently publishes venue history.
  @IsOptional()
  @IsIn(['private', 'connections', 'public'])
  visibility?: 'private' | 'connections' | 'public';
}
