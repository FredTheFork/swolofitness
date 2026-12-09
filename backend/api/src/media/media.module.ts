import { Module } from '@nestjs/common';
import { MediaController } from './media.controller.js';
import { MediaProcessingService } from './media-processing.service.js';
import { MediaService } from './media.service.js';

@Module({
  controllers: [MediaController],
  providers: [MediaService, MediaProcessingService],
  exports: [MediaService, MediaProcessingService],
})
export class MediaModule {}
