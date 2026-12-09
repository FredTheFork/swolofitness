import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class MomentCreateDto {
  @IsOptional()
  @IsUUID()
  prompt_id?: string | null;

  @IsIn(['front', 'rear', 'dual', 'sequential'])
  capture_mode!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @IsUUID('all', { each: true })
  media_ids!: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn(['front', 'rear'], { each: true })
  media_lenses?: string[];

  @IsIn(['public', 'followers', 'connections', 'club', 'private'])
  visibility!: string;

  @IsOptional()
  @IsUUID()
  club_id?: string | null;

  @IsOptional()
  @IsUUID()
  location_venue_id?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  caption?: string;

  @IsDateString()
  captured_at!: string;
}

export class MomentListQueryDto {
  @IsOptional()
  @IsUUID()
  club_id?: string;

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

export class MomentCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  body!: string;
}

export class MomentReactionDto {
  @IsIn(['like', 'celebrate', 'support', 'strong'])
  reaction_type!: string;
}

export class MomentReactionStateDto {
  @IsString()
  @MaxLength(32)
  reaction!: string;

  @IsBoolean()
  active!: boolean;
}
