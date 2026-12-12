import { Module } from '@nestjs/common';
import { OutboxDispatcher } from '../common/outbox/outbox-dispatcher.js';
import { MediaModule } from '../media/media.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ContentController } from './content.controller.js';
import { ContentService } from './content.service.js';

@Module({
  imports: [ProfilesModule, MediaModule, MessagingModule],
  controllers: [ContentController],
  providers: [ContentService, OutboxDispatcher],
  exports: [ContentService],
})
export class ContentModule {}
