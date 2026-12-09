import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ReportCreateDto {
  @IsIn([
    'user',
    'profile',
    'post',
    'comment',
    'message',
    'moment',
    'club',
    'crew',
    'event',
    'venue',
    'professional',
    'booking_review',
  ])
  target_type!: string;

  @IsUUID()
  target_id!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(60)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  detail?: string;
}

export class TrustedContactCreateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  relationship?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @Matches(/^\+?[1-9][0-9 .()-]{5,30}$/)
  phone?: string;
}

export class SafetyShareCreateDto {
  @IsUUID()
  trusted_contact_id!: string;
}

export class AppealCreateDto {
  @IsUUID()
  decision_id!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  body!: string;
}

export class PrivacyRequestCreateDto {
  @IsIn([
    'access',
    'correction',
    'erasure',
    'portability',
    'objection',
    'restriction',
    'complaint',
    'other',
  ])
  kind!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(8000)
  body!: string;
}

export class PublicPrivacyRequestCreateDto extends PrivacyRequestCreateDto {
  @IsEmail()
  @MaxLength(254)
  contact_email!: string;
}
