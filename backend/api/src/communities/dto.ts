import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CLUB_PRIVACY_MODES = [
  'public',
  'private',
  'invite_only',
  'approval_required',
] as const;
export const CLUB_ROLES = [
  'owner',
  'administrator',
  'organiser',
  'head_coach',
  'moderator',
  'ambassador',
  'member',
] as const;
export const CHANNEL_KINDS = [
  'general',
  'announcements',
  'activity',
  'organisers',
  'event',
  'introductions',
  'member_created',
] as const;
export const CHANNEL_VISIBILITIES = ['members', 'role_restricted'] as const;
export const PERMISSION_KEYS = [
  'club.manage',
  'club.members.manage',
  'club.roles.manage',
  'club.channels.manage',
  'club.channels.create',
  'club.content.publish',
  'club.content.moderate',
  'club.events.manage',
  'club.milestones.manage',
  'club.members.welcome',
] as const;

export class PageQueryDto {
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

export class ClubSearchQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsIn(['relevance', 'members', 'newest'])
  sort?: string;
}

export class ClubCreateDto {
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsString()
  @Length(1, 2000)
  description!: string;

  @IsIn(CLUB_PRIVACY_MODES)
  privacy_mode!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @Matches(UUID_SHAPE, { each: true })
  activity_node_ids!: string[];

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  operating_area?: string;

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
  @IsString()
  @MaxLength(5000)
  rules?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;

  @IsOptional()
  @Matches(UUID_SHAPE)
  avatar_media_id?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(UUID_SHAPE, { each: true })
  venue_ids?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(UUID_SHAPE, { each: true })
  trainer_user_ids?: string[];

  @IsOptional()
  @IsEmail()
  contact_email?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  website_url?: string;
}

export class ClubUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  description?: string;

  @IsOptional()
  @IsIn(CLUB_PRIVACY_MODES)
  privacy_mode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @Matches(UUID_SHAPE, { each: true })
  activity_node_ids?: string[];

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  operating_area?: string;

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
  @IsString()
  @MaxLength(5000)
  rules?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;

  @IsOptional()
  @Matches(UUID_SHAPE)
  avatar_media_id?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(UUID_SHAPE, { each: true })
  venue_ids?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(UUID_SHAPE, { each: true })
  trainer_user_ids?: string[];

  @IsOptional()
  @IsEmail()
  contact_email?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(500)
  website_url?: string;
}

export class ClubMemberRoleDto {
  @IsIn(CLUB_ROLES)
  role!: string;
}

export class ClubInvitationDto {
  @IsOptional()
  @Matches(UUID_SHAPE)
  invitee_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  user_id?: string;

  @IsOptional()
  @IsIn(CLUB_ROLES.filter((role) => role !== 'owner'))
  role?: string;
}

export class ClubPermissionsUpdateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7 * PERMISSION_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => ClubPermissionItemDto)
  permissions!: ClubPermissionItemDto[];
}

export class ClubPermissionItemDto {
  @IsIn(CLUB_ROLES)
  role!: string;

  @IsIn(PERMISSION_KEYS)
  permission_key!: string;

  @IsBoolean()
  allowed!: boolean;
}

export class ClubChannelCreateDto {
  @IsString()
  @Length(1, 80)
  name!: string;

  @IsIn(CHANNEL_KINDS)
  kind!: string;

  @IsOptional()
  @IsIn(CHANNEL_VISIBILITIES)
  visibility?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsIn(CLUB_ROLES, { each: true })
  allowed_roles?: string[];

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  event_id?: string;
}

export class ChannelMessageCreateDto {
  @Matches(UUID_SHAPE)
  client_message_id!: string;

  @IsString()
  @Length(1, 4000)
  body!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  reply_to_id?: string;
}

export class CommunityPostCreateDto {
  @IsString()
  @Length(1, 2200)
  body!: string;

  @IsOptional()
  @IsIn(['post', 'announcement'])
  kind?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(UUID_SHAPE, { each: true })
  media_ids?: string[];
}

export class CommentCreateDto {
  @IsString()
  @Length(1, 1000)
  body!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  parent_comment_id?: string;
}

export class ReactionDto {
  @IsIn(['like', 'celebrate', 'support', 'strong'])
  reaction_type!: string;
}

export class NewcomerBuddyDto {
  @Matches(UUID_SHAPE)
  buddy_user_id!: string;
}

export class CrewSearchQueryDto extends PageQueryDto {
  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @IsIn(['mine', 'discover'])
  scope?: string;
}

export class CrewCreateDto {
  @IsString()
  @Length(1, 100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @IsIn(['request', 'invite_only'])
  join_policy?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;
}

export class CrewUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  club_id?: string;

  @IsOptional()
  @IsIn(['request', 'invite_only'])
  join_policy?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcome_message?: string;

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsBoolean()
  all_abilities_welcome?: boolean;
}

export class CrewInvitationDto {
  @Matches(UUID_SHAPE)
  invitee_id!: string;
}

export class CrewAvailabilityDto {
  @IsArray()
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => CrewAvailabilityItemDto)
  windows!: CrewAvailabilityItemDto[];
}

export class CrewAvailabilityItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  start_local_time!: string;

  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  end_local_time!: string;

  @IsString()
  @Length(1, 64)
  timezone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}
