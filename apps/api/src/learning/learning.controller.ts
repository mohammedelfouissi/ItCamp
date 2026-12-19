import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthContext } from '../auth/auth.types';
import { CurrentAuth, OptionalAuth, Public, RequirePermissions } from '../auth/decorators';
import { requestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { RateLimiterService } from '../security/rate-limiter.service';
import { notFound } from '../courses/course-access';
import { isSlugParam } from '../courses/courses.controller';
import {
  CollectionDto,
  CreateBookmarkDto,
  CreateNoteDto,
  EnrollDto,
  GrantEnrollmentDto,
  MoveBookmarkDto,
  NoteExportQueryDto,
  NoteQueryDto,
  ProgressDto,
  SearchQueryDto,
  UpdateNoteDto,
} from './dto';
import { LearningService } from './learning.service';
import { SearchService } from './search.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });

/** Limites de fréquence de l'espace apprenant et de la recherche (SR-DOS). */
@Injectable()
export class LearningLimits {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly limiter: RateLimiterService,
  ) {}

  write(auth: AuthContext) {
    return this.limiter.consume(
      {
        name: 'learning:write',
        limit: this.config.RATE_LIMIT_LEARNING_WRITES_PER_MINUTE,
        windowSeconds: 60,
      },
      auth.userId,
    );
  }

  search(req: Request) {
    return this.limiter.consume(
      { name: 'search:ip', limit: this.config.RATE_LIMIT_SEARCH_PER_IP_MINUTE, windowSeconds: 60 },
      requestContext(req).ip ?? 'unknown',
    );
  }
}

function slugs(...values: string[]) {
  if (!values.every(isSlugParam)) throw notFound();
}

/** Espace apprenant : données personnelles de l'utilisateur connecté uniquement. */
@ApiTags('learning')
@Controller({ path: 'learning', version: '1' })
export class LearningController {
  constructor(
    private readonly learning: LearningService,
    private readonly limits: LearningLimits,
  ) {}

  @Get('dashboard')
  dashboard(@CurrentAuth() auth: AuthContext) {
    return this.learning.dashboard(auth);
  }

  @Post('enrollments')
  @RequirePermissions('enrollment:create')
  async enroll(@CurrentAuth() auth: AuthContext, @Body() dto: EnrollDto) {
    await this.limits.write(auth);
    return this.learning.enroll(auth, dto.courseSlug);
  }

  @Delete('enrollments/:slug')
  @HttpCode(204)
  async withdraw(@CurrentAuth() auth: AuthContext, @Param('slug') slug: string) {
    slugs(slug);
    await this.learning.withdraw(auth, slug);
  }

  @Get('courses/:slug/progress')
  progress(@CurrentAuth() auth: AuthContext, @Param('slug') slug: string) {
    slugs(slug);
    return this.learning.courseProgress(auth, slug);
  }

  @Put('courses/:slug/lessons/:lesson/progress')
  @RequirePermissions('course:read')
  async updateProgress(
    @CurrentAuth() auth: AuthContext,
    @Param('slug') slug: string,
    @Param('lesson') lesson: string,
    @Body() dto: ProgressDto,
  ) {
    slugs(slug, lesson);
    await this.limits.write(auth);
    return this.learning.updateProgress(auth, slug, lesson, dto);
  }

  @Get('notes')
  notes(@CurrentAuth() auth: AuthContext, @Query() query: NoteQueryDto) {
    return this.learning.listNotes(auth, query);
  }

  @Get('notes/export')
  async exportNotes(
    @CurrentAuth() auth: AuthContext,
    @Query() query: NoteExportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.learning.exportNotes(auth, query);
    const name = `itcamp-notes${query.course ? `-${query.course}` : ''}`;
    res.setHeader('Cache-Control', 'no-store');
    if (result.kind === 'markdown') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.md"`);
      res.send(result.body);
    } else {
      res.setHeader('Content-Disposition', `attachment; filename="${name}.json"`);
      res.json(result.body);
    }
  }

  @Post('notes')
  @RequirePermissions('course:read')
  async createNote(@CurrentAuth() auth: AuthContext, @Body() dto: CreateNoteDto) {
    await this.limits.write(auth);
    return this.learning.createNote(auth, dto);
  }

  @Patch('notes/:id')
  async updateNote(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateNoteDto,
  ) {
    await this.limits.write(auth);
    return this.learning.updateNote(auth, id, dto.body);
  }

  @Delete('notes/:id')
  @HttpCode(204)
  async deleteNote(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.learning.deleteNote(auth, id);
  }

  @Get('bookmarks')
  bookmarks(@CurrentAuth() auth: AuthContext) {
    return this.learning.listBookmarks(auth);
  }

  @Post('bookmarks')
  async createBookmark(@CurrentAuth() auth: AuthContext, @Body() dto: CreateBookmarkDto) {
    await this.limits.write(auth);
    return this.learning.createBookmark(auth, dto);
  }

  @Patch('bookmarks/:id')
  async moveBookmark(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: MoveBookmarkDto,
  ) {
    await this.limits.write(auth);
    return this.learning.moveBookmark(auth, id, dto.collectionId);
  }

  @Delete('bookmarks/:id')
  @HttpCode(204)
  async deleteBookmark(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.learning.deleteBookmark(auth, id);
  }

  @Post('collections')
  async createCollection(@CurrentAuth() auth: AuthContext, @Body() dto: CollectionDto) {
    await this.limits.write(auth);
    return this.learning.createCollection(auth, dto.name);
  }

  @Patch('collections/:id')
  async renameCollection(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: CollectionDto,
  ) {
    await this.limits.write(auth);
    return this.learning.renameCollection(auth, id, dto.name);
  }

  @Delete('collections/:id')
  @HttpCode(204)
  async deleteCollection(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.learning.deleteCollection(auth, id);
  }
}

/** Accès accordé aux cours RESTRICTED et PRIVATE, par le propriétaire du cours ou un publieur. */
@ApiTags('authoring')
@Controller({ path: 'authoring/courses/:courseId/enrollments', version: '1' })
export class CourseEnrollmentsController {
  constructor(private readonly learning: LearningService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Param('courseId', uuid()) courseId: string) {
    return this.learning.listGranted(auth, courseId);
  }

  @Post()
  grant(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: GrantEnrollmentDto,
    @Req() req: Request,
  ) {
    return this.learning.grant(auth, courseId, dto.email, requestContext(req));
  }

  @Delete(':enrollmentId')
  @HttpCode(204)
  async revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Param('enrollmentId', uuid()) enrollmentId: string,
    @Req() req: Request,
  ) {
    await this.learning.revoke(auth, courseId, enrollmentId, requestContext(req));
  }
}

@ApiTags('search')
@Controller({ path: 'search', version: '1' })
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly limits: LearningLimits,
  ) {}

  @Public()
  @Get()
  async find(
    @OptionalAuth() viewer: AuthContext | null,
    @Query() query: SearchQueryDto,
    @Req() req: Request,
  ) {
    await this.limits.search(req);
    return this.search.search(viewer, query.q, query.limit ?? 20);
  }
}
