import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import { CurrentAuth, RequirePermissions } from '../auth/decorators';
import { requestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { RateLimiterService } from '../security/rate-limiter.service';
import { AI_FLAG, AiClient } from './ai-client.service';
import { AiIndexService } from './ai-index.service';
import { AiUsageService } from './ai-usage.service';
import { AssistantService } from './assistant.service';
import { AiDraftService } from './draft.service';
import {
  AcceptDraftDto,
  AiSettingsDto,
  AskDto,
  DraftQueryDto,
  GenerateFlashcardsDto,
  GenerateQuestionsDto,
} from './dto';

const uuid = () => new ParseUUIDPipe({ version: '4' });

/** Appels au modèle par compte et par minute, en plus des quotas quotidiens (SR-DOS). */
@Injectable()
export class AiLimits {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly limiter: RateLimiterService,
  ) {}

  model(auth: AuthContext) {
    return this.limiter.consume(
      { name: 'ai:model', limit: this.config.RATE_LIMIT_AI_PER_MINUTE, windowSeconds: 60 },
      auth.userId,
    );
  }
}

/** Assistant pédagogique et brouillons générés. Conversations et brouillons privés à leur auteur. */
@ApiTags('ai')
@Controller({ path: 'ai', version: '1' })
@RequirePermissions('ai:use')
export class AiController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly drafts: AiDraftService,
    private readonly limits: AiLimits,
  ) {}

  @Get('status')
  status(@CurrentAuth() auth: AuthContext) {
    return this.assistant.status(auth);
  }

  @Get('conversations')
  conversations(@CurrentAuth() auth: AuthContext) {
    return this.assistant.list(auth);
  }

  @Get('conversations/:id')
  conversation(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assistant.get(auth, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  remove(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assistant.remove(auth, id);
  }

  @Delete('conversations')
  removeAll(@CurrentAuth() auth: AuthContext) {
    return this.assistant.removeAll(auth);
  }

  @Post('ask')
  @HttpCode(200)
  async ask(@CurrentAuth() auth: AuthContext, @Body() dto: AskDto) {
    await this.limits.model(auth);
    return this.assistant.ask(auth, dto);
  }

  @Post('courses/:courseId/questions')
  async questions(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: GenerateQuestionsDto,
  ) {
    await this.limits.model(auth);
    return this.drafts.generateQuestions(auth, courseId, dto);
  }

  @Post('flashcards')
  async flashcards(@CurrentAuth() auth: AuthContext, @Body() dto: GenerateFlashcardsDto) {
    await this.limits.model(auth);
    return this.drafts.generateFlashcards(auth, dto);
  }

  @Get('drafts')
  list(@CurrentAuth() auth: AuthContext, @Query() query: DraftQueryDto) {
    return this.drafts.list(auth, query.kind, query.courseId);
  }

  @Post('drafts/:id/accept')
  accept(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: AcceptDraftDto,
    @Req() req: Request,
  ) {
    return this.drafts.accept(auth, id, dto, requestContext(req));
  }

  @Post('drafts/:id/reject')
  @HttpCode(204)
  reject(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.drafts.reject(auth, id);
  }
}

/** Administration : interrupteur, consommation agrégée et indexation. Aucune conversation n'est accessible ici. */
@ApiTags('admin')
@Controller({ path: 'admin/ai', version: '1' })
@RequirePermissions('ai:manage')
export class AiAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: AiClient,
    private readonly usage: AiUsageService,
    private readonly index: AiIndexService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async overview() {
    const [enabled, info, usage, index] = await Promise.all([
      this.client.isEnabled(),
      this.client.info(),
      this.usage.monthly(),
      this.index.status(),
    ]);
    return { configured: this.client.configured, enabled, info, usage, index };
  }

  @Put('settings')
  async settings(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: AiSettingsDto,
    @Req() req: Request,
  ) {
    if (dto.enabled && !this.client.configured) {
      throw new ConflictException({
        message: 'Service IA non configuré (AI_SERVICE_URL).',
        code: 'ai_not_configured',
      });
    }
    await this.prisma.client.featureFlag.upsert({
      where: { key: AI_FLAG },
      update: { enabled: dto.enabled },
      create: { key: AI_FLAG, enabled: dto.enabled },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: dto.enabled ? 'ai.enabled' : 'ai.disabled',
        targetType: 'feature_flag',
        targetId: AI_FLAG,
      },
      requestContext(req),
    );
    return this.overview();
  }

  @Post('index')
  @HttpCode(200)
  async reindex() {
    await this.client.assertEnabled();
    return this.index.run();
  }
}
