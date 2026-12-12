import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ProductQueryDto {
  @IsOptional()
  @IsIn(['ios', 'android'])
  platform?: 'ios' | 'android';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string;
}

export class OrderCreateDto {
  @Matches(UUID_SHAPE)
  product_id!: string;

  @IsOptional()
  @IsIn(['ios', 'android'])
  platform?: 'ios' | 'android';

  @IsOptional()
  @Matches(UUID_SHAPE)
  booking_id?: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, string>;
}

export class StoreVerifyDto {
  @IsIn(['apple', 'google'])
  provider!: 'apple' | 'google';

  @IsString()
  @MinLength(1)
  @MaxLength(20_000)
  receipt!: string;

  @IsOptional()
  @Matches(UUID_SHAPE)
  product_id?: string;

  /** The pending order this purchase pays for, when one already exists. */
  @IsOptional()
  @Matches(UUID_SHAPE)
  order_id?: string;
}

export class RefundRequestDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount_minor!: number;

  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class SubscriptionCancelDto {
  @IsOptional()
  @IsBoolean()
  immediate?: boolean;
}

export class PayoutRunDto {
  @IsDateString()
  period_start!: string;

  @IsDateString()
  period_end!: string;
}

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

export class PaymentQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['buyer', 'seller'])
  role?: 'buyer' | 'seller';
}

export class ProductAdminCreateDto {
  @IsIn(['event', 'service', 'subscription', 'boost', 'store_item'])
  owner_type!: 'event' | 'service' | 'subscription' | 'boost' | 'store_item';

  @Matches(UUID_SHAPE)
  owner_id!: string;

  @IsIn(['event_ticket', 'service', 'subscription', 'boost', 'store_item'])
  kind!: 'event_ticket' | 'service' | 'subscription' | 'boost' | 'store_item';

  @IsString()
  @MaxLength(160)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount_minor!: number;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  store_product_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  entitlement_key?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class ProductAdminUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amount_minor?: number;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  store_product_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  entitlement_key?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
