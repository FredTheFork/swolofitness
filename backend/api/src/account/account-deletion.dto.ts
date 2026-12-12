import { IsBoolean, IsOptional, IsString, Length, MaxLength } from 'class-validator';

/**
 * Deletion confirmation. A password account proves intent with its password.
 * A social-only account has no password, so it proves intent with its exact
 * username in the same authenticated session (Apple 5.1.1(v) requires in-app
 * deletion without a password). A fresh provider token is also accepted.
 */
export class AccountDeletionDto {
  @IsOptional()
  @IsString()
  @Length(1, 8192)
  password_or_provider_token?: string;

  @IsOptional()
  @IsString()
  @Length(1, 60)
  confirm_username?: string;

  @IsBoolean()
  immediate!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  reason_code?: string;
}
