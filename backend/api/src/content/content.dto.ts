import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

export const POST_VISIBILITIES = [
  'public',
  'followers',
  'connections',
  'club',
  'crew',
  'event',
] as const;

export class FeedQueryDto {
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

export class PostCreateDto {
  @IsString()
  @MaxLength(2200)
  body!: string;

  @IsIn(POST_VISIBILITIES)
  visibility!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  media_ids?: string[];

  @IsOptional()
  @IsUUID()
  club_id?: string | null;

  @IsOptional()
  @IsUUID()
  crew_id?: string | null;

  @IsOptional()
  @IsUUID()
  event_id?: string | null;

  @IsOptional()
  @IsUUID()
  venue_id?: string | null;

  @IsOptional()
  @IsUUID()
  activity_node_id?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(/^[a-zA-Z0-9_]{1,60}$/, { each: true })
  hashtags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  mention_user_ids?: string[];
}

export class PostEditDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2200)
  body!: string;
}

export class CommentCreateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  body!: string;

  @IsOptional()
  @IsUUID()
  parent_comment_id?: string | null;
}

export class ReactionCreateDto {
  @IsIn(['like', 'celebrate', 'support', 'strong'])
  reaction_type!: string;
}

export class ShareCreateDto {
  @IsOptional()
  @IsUUID()
  destination_conversation_id?: string | null;
}

export class HashtagQueryDto extends FeedQueryDto {
  @IsString()
  @MaxLength(60)
  slug!: string;
}
