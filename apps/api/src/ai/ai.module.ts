import { Module } from '@nestjs/common';
import { AssessmentModule } from '../assessment/assessment.module';
import { CoursesModule } from '../courses/courses.module';
import { AiClient } from './ai-client.service';
import { AiAdminController, AiController, AiLimits } from './ai.controller';
import { AiIndexService } from './ai-index.service';
import { AiUsageService } from './ai-usage.service';
import { AssistantService } from './assistant.service';
import { AiDraftService } from './draft.service';

/** Phase 7 : assistant ItCamp AI (facultatif, ADR-0013). */
@Module({
  imports: [CoursesModule, AssessmentModule],
  controllers: [AiController, AiAdminController],
  providers: [AiClient, AiUsageService, AiIndexService, AssistantService, AiDraftService, AiLimits],
})
export class AiModule {}
