import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PROFESSIONAL_KINDS = [
  'one_to_one',
  'small_group',
  'large_group',
  'class',
  'workshop',
  'online',
] as const;
export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced', 'all_levels'] as const;
export const CANCELLATION_POLICIES = ['flexible', 'standard', 'strict'] as const;
export const PROFESSIONAL_STATUSES = [
  'draft',
  'pending',
  'verified',
  'rejected',
  'suspended',
  'revoked',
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

export class QualificationInputDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  @IsString()
  @MaxLength(160)
  issuer!: string;

  @IsOptional()
  @IsDateString()
  issued_at?: string;

  @IsOptional()
  @IsDateString()
  expires_at?: string;

  @Matches(UUID_SHAPE)
  evidence_media_id!: string;
}

export class ProfessionalApplicationDto {
  @IsString()
  @MaxLength(120)
  professional_name!: string;

  @IsString()
  @MaxLength(3000)
  bio!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  headline?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @Matches(UUID_SHAPE, { each: true })
  specialities!: string[];

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  experience_years!: number;

  @Matches(/^[A-Z]{2}$/)
  operating_country_code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  operating_city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  business_name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  business_email?: string;

  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{6,32}$/)
  business_phone?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  operating_areas?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => QualificationInputDto)
  qualifications?: QualificationInputDto[];

  @IsOptional()
  @Matches(UUID_SHAPE)
  insurance_media_id?: string;

  @IsOptional()
  @IsDateString()
  insurance_expires_on?: string;

  @IsBoolean()
  professional_terms_accepted!: boolean;
}

export class ProfessionalProfileUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  professional_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  headline?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(UUID_SHAPE, { each: true })
  specialities?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  experience_years?: number;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  operating_country_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  operating_city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  business_name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  business_email?: string;

  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{6,32}$/)
  business_phone?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  operating_areas?: string[];
}

export class MoneyDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount_minor!: number;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}

export class ProfessionalServiceCreateDto {
  @IsIn(PROFESSIONAL_KINDS)
  kind!: (typeof PROFESSIONAL_KINDS)[number];

  @Matches(UUID_SHAPE)
  activity_node_id!: string;

  @IsString()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(480)
  duration_minutes!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  capacity!: number;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => MoneyDto)
  price?: MoneyDto | null;

  @IsIn(CANCELLATION_POLICIES)
  cancellation_policy!: (typeof CANCELLATION_POLICIES)[number];

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsIn(EXPERIENCE_LEVELS)
  experience_level?: (typeof EXPERIENCE_LEVELS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  training_environment?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  photo_media_id?: string | null;
}

export class ProfessionalServiceUpdateDto {
  @IsOptional()
  @IsIn(PROFESSIONAL_KINDS)
  kind?: (typeof PROFESSIONAL_KINDS)[number];

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(480)
  duration_minutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  capacity?: number;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => MoneyDto)
  price?: MoneyDto | null;

  @IsOptional()
  @IsIn(CANCELLATION_POLICIES)
  cancellation_policy?: (typeof CANCELLATION_POLICIES)[number];

  @IsOptional()
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsIn(EXPERIENCE_LEVELS)
  experience_level?: (typeof EXPERIENCE_LEVELS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  training_environment?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  photo_media_id?: string | null;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class AvailabilityWindowDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  start_local_time!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  end_local_time!: string;

  @IsString()
  @Length(1, 80)
  timezone!: string;

  @IsOptional()
  @IsDateString()
  valid_from?: string;

  @IsOptional()
  @IsDateString()
  valid_to?: string;
}

export class AvailabilityReplaceDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowDto)
  windows!: AvailabilityWindowDto[];
}

export class AvailabilityExceptionDto {
  @IsDateString()
  starts_at!: string;

  @IsDateString()
  ends_at!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class SessionCreateDto {
  @Matches(UUID_SHAPE)
  service_id!: string;

  @IsDateString()
  starts_at!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  capacity?: number;

  @IsOptional()
  @IsIn(['none', 'weekly'])
  recurrence?: 'none' | 'weekly';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52)
  repeat_weeks?: number;
}

export class SessionQueryDto extends PageQueryDto {
  @IsOptional()
  @Matches(UUID_SHAPE)
  service_id?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  trainer_id?: string;

  @IsOptional()
  @IsDateString()
  from?: string;
}

export class BookingCreateDto {
  @Matches(UUID_SHAPE)
  service_id!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  session_id?: string;

  @IsOptional()
  @IsDateString()
  starts_at?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  client_note?: string;
}

export class BookingQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['upcoming', 'past', 'all'])
  scope?: 'upcoming' | 'past' | 'all';

  @IsOptional()
  @IsIn(['client', 'trainer'])
  role?: 'client' | 'trainer';
}

export class ReasonDto {
  @IsString()
  @MaxLength(1000)
  reason!: string;
}

export class BookingRescheduleDto {
  @IsDateString()
  starts_at!: string;

  @IsDateString()
  ends_at!: string;
}

export class BookingReviewDto {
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

export class PhotoAttachDto {
  @Matches(UUID_SHAPE)
  media_id!: string;
}

export class AttendanceDto {
  @IsIn(['completed', 'no_show'])
  status!: 'completed' | 'no_show';
}

export class ProfessionalSearchQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  activity_node_id?: string;

  @IsOptional()
  @IsIn(PROFESSIONAL_KINDS)
  service_kind?: (typeof PROFESSIONAL_KINDS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  max_price_minor?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  beginner_friendly?: boolean;

  @IsOptional()
  @IsIn(EXPERIENCE_LEVELS)
  experience_level?: (typeof EXPERIENCE_LEVELS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country_code?: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  venue_id?: string;
}

export class AvailabilityQueryDto {
  @Matches(UUID_SHAPE)
  service_id!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  days?: number;
}

export class ProfessionalDecisionDto {
  @IsIn(['approve', 'reject', 'suspend', 'revoke'])
  decision!: 'approve' | 'reject' | 'suspend' | 'revoke';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsDateString()
  verified_until?: string;
}

export class QualificationDecisionDto {
  @IsIn(['verify', 'reject'])
  decision!: 'verify' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
