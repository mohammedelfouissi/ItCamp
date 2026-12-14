import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigModule, APP_CONFIG } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { PrismaService } from './database/prisma.service';
import { HealthController } from './health/health.controller';
import { buildLoggerParams } from './logging/logger.config';
import { RedisService } from './redis/redis.service';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => buildLoggerParams(config),
    }),
  ],
  controllers: [HealthController],
  providers: [PrismaService, RedisService],
})
export class AppModule {}
