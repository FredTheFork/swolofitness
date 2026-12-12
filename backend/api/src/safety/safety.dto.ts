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

/**
 * Canonical report reasons. Clients render these labels and send the code; the
 * server stores the code in `report.reason` (3-60 characters). Keeping one list
 * ends the drift where messages sent "inappropriate" and moments sent nothing.
 */
export const REPORT_REASONS = [
  { code: 'harassment', label: 'Harassment or bullying' },
  { code: 'hate', label: 'Hateful content' },
  { code: 'violence', label: 'Violence or threats' },
  { code: 'sexual_content', label: 'Sexual content' },
  { code: 'self_harm', label: 'Self-harm or suicide' },
  { code: 'spam', label: 'Spam' },
  { code: 'scam', label: 'Scam or fraud' },
  { code: 'impersonation', label: 'Impersonation' },
  { code: 'misinformation', label: 'Misinformation' },
  { code: 'unsafe_venue', label: 'Unsafe venue or event' },
  { code: 'other', label: 'Something else' },
] as const;

export const REPORT_TARGET_TYPES = [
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
] as const;

export class ReportCreateDto {
  @IsIn(REPORT_TARGET_TYPES)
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
