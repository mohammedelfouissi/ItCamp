import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module';
import { MediaModule } from './media/media.module';
import { CoursesModule } from './courses/courses.module';
import { AiModule } from './ai/ai.module';
import { AssessmentModule } from './assessment/assessment.module';
import { LearningModule } from './learning/learning.module';
import { AuthModule } from './auth/auth.module';
import { AppConfigModule, APP_CONFIG } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { CoreModule } from './core.module';
import { HealthController } from './health/health.controller';
import { buildLoggerParams } from './logging/logger.config';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => buildLoggerParams(config),
    }),
    CoreModule,
    AuthModule,
    AdminModule,
    CoursesModule,
    MediaModule,
    LearningModule,
    AssessmentModule,
    AiModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
