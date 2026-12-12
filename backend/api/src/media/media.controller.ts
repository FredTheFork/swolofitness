import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { IsIn, IsInt, IsString, Matches, Min } from 'class-validator';
import type { Request, Response } from 'express';
import type { AppConfig } from '@swolo/platform';
import { CurrentPrincipal, Public } from '../common/http/decorators.js';
import { Idempotent, RateLimit } from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { requestOrigin } from '../common/http/origin.js';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { APP_CONFIG } from '../tokens.js';
import { MediaService } from './media.service.js';

const PURPOSES = [
  'avatar',
  'post',
  'moment',
  'message',
  'event',
  'verification',
  'venue',
  'export',
] as const;

class MediaUploadRequestDto {
  @IsIn(PURPOSES)
  purpose!: (typeof PURPOSES)[number];

  @IsString()
  @Matches(/^(image|video)\/[a-z0-9.+-]+$/)
  content_type!: string;

  @IsInt()
  @Min(1)
  byte_size!: number;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  checksum_sha256!: string;
}

@Controller('v1/media')
export class MediaController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly media: MediaService,
  ) {}

  @Post('uploads')
  @HttpCode(201)
  @Idempotent()
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() body: MediaUploadRequestDto,
    @Req() request: Request,
  ) {
    return this.media.createTicket(principal.userId, body, requestOrigin(request, this.config));
  }

  @Post(':mediaId/complete')
  @HttpCode(202)
  complete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mediaId') mediaId: string,
    @Req() request: Request,
  ) {
    return this.media.complete(
      principal.userId,
      mediaId,
      requestOrigin(request, this.config),
    );
  }

  /**
   * Stable, expiring media URL. With the local adapter the sibling `/_local`
   * route streams the bytes; with S3 this redirects to a fresh presigned GET.
   */
  @Public()
  @Get('content/:token')
  @Header('Cache-Control', 'private, max-age=300')
  async content(@Param('token') token: string, @Res() response: Response): Promise<void> {
    const url = await this.media.presignedContentUrl(token);
    response.redirect(302, url);
  }

  @Get(':mediaId')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mediaId') mediaId: string,
    @Req() request: Request,
  ) {
    return this.media.get(
      principal.userId,
      mediaId,
      requestOrigin(request, this.config),
    );
  }

  @Delete(':mediaId')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mediaId') mediaId: string,
  ): Promise<void> {
    await this.media.delete(principal.userId, mediaId);
  }
}
