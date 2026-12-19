import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AiClient } from './ai/ai-client.service';
import { AiIndexService } from './ai/ai-index.service';
import { AiUsageService } from './ai/ai-usage.service';
import { APP_CONFIG, AppConfigModule } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { CoreModule } from './core.module';
import { buildLoggerParams } from './logging/logger.config';
import { MediaProcessorService } from './media/media-processor.service';
import { MediaQueueService } from './media/media-queue.service';
import { StorageService } from './media/storage.service';

/** Contexte du worker : pas de serveur HTTP, seulement les services nécessaires aux traitements. */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => buildLoggerParams(config),
    }),
    CoreModule,
  ],
  providers: [
    StorageService,
    MediaQueueService,
    MediaProcessorService,
    AiClient,
    AiUsageService,
    AiIndexService,
  ],
})
export class WorkerModule {}
