import { Module } from '@nestjs/common';
import { CommunitiesModule } from '../communities/communities.module.js';
import { CheckInsController } from './checkins.controller.js';
import { CheckInsScheduler } from './checkins.scheduler.js';
import { CheckInsService } from './checkins.service.js';

@Module({
  imports: [CommunitiesModule],
  controllers: [CheckInsController],
  providers: [CheckInsService, CheckInsScheduler],
  exports: [CheckInsService],
})
export class CheckInsModule {}
