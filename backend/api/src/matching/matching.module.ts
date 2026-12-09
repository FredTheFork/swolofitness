import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { LocationController } from './location.controller.js';
import { LocationService } from './location.service.js';
import { MatchingController } from './matching.controller.js';
import { MatchingService } from './matching.service.js';
import { RoutineController } from './routine.controller.js';
import { RoutineService } from './routine.service.js';

@Module({
  imports: [ProfilesModule],
  controllers: [MatchingController, RoutineController, LocationController],
  providers: [MatchingService, RoutineService, LocationService],
  exports: [MatchingService, RoutineService, LocationService],
})
export class MatchingModule {}
