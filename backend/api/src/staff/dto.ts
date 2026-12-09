import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class StaffLoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(12, 200)
  password!: string;
}

export class ClaimDecisionDto {
  @IsIn(['approve', 'reject'])
  decision!: 'approve' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class AdminVenueVerificationDto {
  @IsIn(['unverified', 'pending', 'verified', 'rejected'])
  status!: 'unverified' | 'pending' | 'verified' | 'rejected';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class AdminVenueMergeDto {
  @Matches(UUID_SHAPE)
  source_venue_id!: string;

  @Matches(UUID_SHAPE)
  target_venue_id!: string;

  @IsString()
  @Length(3, 1000)
  reason!: string;
}
