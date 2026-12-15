import { Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import {
  CourseEnrollmentsController,
  LearningController,
  LearningLimits,
  SearchController,
} from './learning.controller';
import { LearningService } from './learning.service';
import { SearchService } from './search.service';

/** Phase 5 : espace apprenant (inscriptions, progression, notes, favoris) et recherche globale. */
@Module({
  imports: [CoursesModule],
  controllers: [LearningController, CourseEnrollmentsController, SearchController],
  providers: [LearningService, SearchService, LearningLimits],
})
export class LearningModule {}
