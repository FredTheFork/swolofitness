import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CheckinCreateDto {
  @IsUUID()
  venue_id!: string;

  @IsIn(['private', 'connections', 'followers', 'public'])
  visibility!: string;

  @IsIn(['self_reported', 'proximity'])
  verification_method!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(720)
  duration_minutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  note?: string;
}

export class CheckinListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @IsIn(['active', 'history'])
  state?: string;
}

export class ActiveStatusDto {
  @IsIn(['training_now', 'at_gym', 'open_to_session', 'finished'])
  kind!: string;

  @IsIn(['private', 'connections', 'followers', 'club', 'public'])
  audience!: string;

  @IsOptional()
  @IsUUID()
  club_id?: string | null;

  @IsOptional()
  @IsUUID()
  venue_id?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  note?: string;

  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  ttl_minutes!: number;

  @IsOptional()
  @IsBoolean()
  close_previous?: boolean;
}
