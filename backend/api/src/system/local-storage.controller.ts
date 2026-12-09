import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AppConfig } from '@swolo/platform';
import { Public } from '../common/http/decorators.js';
import { Errors } from '../common/app-error.js';
import { APP_CONFIG } from '../tokens.js';
import { MediaService } from '../media/media.service.js';
import { ExportService } from '../account/export.service.js';

/**
 * Local storage adapter routes. They exist only when STORAGE_DRIVER=local and
 * are absent in production; the production adapter returns S3 presigned URLs
 * instead. A signed, expiring token is the only authorisation.
 */
@Controller()
export class LocalStorageController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly media: MediaService,
    private readonly exports: ExportService,
  ) {}

  private assertLocal(): void {
    if (this.config.storageDriver !== 'local') {
      throw Errors.notFound();
    }
  }

  @Public()
  @Put('_local/storage/:token')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async upload(
    @Param('token') token: string,
    @Body() body: Buffer,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.assertLocal();
    const contentType = response.req.header('content-type') ?? '';
    if (!Buffer.isBuffer(body)) {
      throw Errors.validation([
        { field: 'body', code: 'invalid_value', message: 'expected raw bytes' },
      ]);
    }
    await this.media.receiveUpload(token, body, contentType);
  }

  @Public()
  @Get('_local/media/:token')
  @Header('Cache-Control', 'private, max-age=300')
  async mediaContent(@Param('token') token: string, @Res() response: Response): Promise<void> {
    this.assertLocal();
    const { data, contentType } = await this.media.readForToken(token);
    response.type(contentType).send(data);
  }

  @Public()
  @Get('_local/exports/:token')
  @Header('Cache-Control', 'no-store')
  async exportContent(@Param('token') token: string, @Res() response: Response): Promise<void> {
    this.assertLocal();
    const { data, filename } = await this.exports.readForToken(token);
    response
      .type('application/json')
      .setHeader('Content-Disposition', `attachment; filename="swolo-export-${filename}.json"`)
      .send(data);
  }
}
