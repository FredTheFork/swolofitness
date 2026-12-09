import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CONVERSATION_KINDS = [
  'direct',
  'group',
  'crew',
  'club_channel',
  'event',
  'professional',
  'trainer',
  'organiser',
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

export class ConversationCreateDto {
  @IsIn(CONVERSATION_KINDS)
  kind!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(250)
  @Matches(UUID, { each: true })
  member_ids?: string[];

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Matches(UUID)
  club_id?: string;

  @IsOptional()
  @Matches(UUID)
  crew_id?: string;

  @IsOptional()
  @Matches(UUID)
  event_id?: string;

  @IsOptional()
  @IsBoolean()
  is_organiser_only?: boolean;
}

export class ConversationListQueryDto extends PageQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  archived?: boolean;
}

export class MessageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before_seq?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  after_seq?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class MessageCreateDto {
  @Matches(UUID)
  client_message_id!: string;

  @IsIn(['text', 'image', 'video'])
  kind!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('all', { each: true })
  attachment_media_ids?: string[];

  @IsOptional()
  @Matches(UUID)
  reply_to_id?: string;
}

export class MessageEditDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}

export class ReadStateDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  last_read_seq!: number;
}

export class DeliveredStateDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  last_delivered_seq!: number;
}

export class ReactionDto {
  @IsIn(['like', 'celebrate', 'support', 'strong'])
  reaction!: string;
}

export class ReactionStateDto {
  @IsString()
  @MaxLength(32)
  reaction!: string;

  @IsBoolean()
  active!: boolean;
}

export class MuteDto {
  @IsBoolean()
  muted!: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(43_200)
  minutes?: number;

  @IsOptional()
  @IsIn(['all', 'mentions', 'none'])
  notification_level?: string;
}

export class MuteLegacyDto {
  @IsBoolean()
  muted!: boolean;

  @IsOptional()
  @IsString()
  until?: string;
}

export class ConversationUpdateDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Matches(UUID)
  avatar_media_id?: string;
}

export class ConversationMemberDto {
  @Matches(UUID)
  user_id!: string;
}

export class ConversationRoleDto {
  @IsIn(['admin', 'member'])
  role!: string;
}

export class ConversationInviteDto {
  @Matches(UUID)
  user_id!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  expires_days?: number;
}

export class ArchiveDto {
  @IsBoolean()
  archived!: boolean;
}

export class RequestListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['incoming', 'outgoing'])
  direction?: string;
}
