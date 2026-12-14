import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit/audit.service';
import { SecurityEventsService } from './audit/security-events.service';
import { PrismaService } from './database/prisma.service';
import { MailService } from './mail/mail.service';
import { RedisService } from './redis/redis.service';
import { PasswordService } from './security/password.service';
import { RateLimiterService } from './security/rate-limiter.service';

/** Services d'infrastructure partagés par tous les modules de domaine. */
@Global()
@Module({
  providers: [
    PrismaService,
    RedisService,
    AuditService,
    SecurityEventsService,
    MailService,
    PasswordService,
    RateLimiterService,
  ],
  exports: [
    PrismaService,
    RedisService,
    AuditService,
    SecurityEventsService,
    MailService,
    PasswordService,
    RateLimiterService,
  ],
})
export class CoreModule {}
