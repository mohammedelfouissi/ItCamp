import { Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import { MediaModule } from '../media/media.module';
import { AssessmentAccess } from './access';
import {
  AssessmentAuthoringController,
  AssessmentLearningController,
  AssessmentLimits,
  CertificatesController,
} from './assessment.controller';
import { AssignmentService } from './assignment.service';
import { CertificateService } from './certificate.service';
import { FlashcardService } from './flashcard.service';
import { QuizService } from './quiz.service';
import { StatsService } from './stats.service';

/** Phase 6 : évaluations (quiz, devoirs), mémorisation (flashcards FSRS), certificats et statistiques. */
@Module({
  imports: [CoursesModule, MediaModule],
  controllers: [
    AssessmentAuthoringController,
    AssessmentLearningController,
    CertificatesController,
  ],
  providers: [
    AssessmentAccess,
    AssessmentLimits,
    QuizService,
    AssignmentService,
    FlashcardService,
    CertificateService,
    StatsService,
  ],
  exports: [AssessmentAccess, QuizService, FlashcardService],
})
export class AssessmentModule {}
