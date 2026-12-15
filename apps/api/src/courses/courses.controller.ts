import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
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
import { AuthoringService } from './authoring.service';
import { CatalogService } from './catalog.service';
import { notFound } from './course-access';
import {
  AuthoringListQueryDto,
  CatalogQueryDto,
  CreateCourseDto,
  CreateLessonDto,
  CreateModuleDto,
  DomainDto,
  ExpectedVersionDto,
  ExportQueryDto,
  PathCoursesDto,
  PathDto,
  RoadmapDto,
  TaxonomyItemDto,
  TransitionDto,
  UpdateCourseDto,
  UpdateDomainDto,
  UpdateLessonDto,
  UpdateModuleDto,
  UpdatePathDto,
  UpdateStructureDto,
  UpdateTaxonomyItemDto,
} from './dto';
import { TaxonomyService } from './taxonomy.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });
/**
 * Slug d'URL (`a-z`, `0-9`, tirets simples, 80 caractères au plus), vérifié en un seul passage sans
 * expression régulière : coût linéaire et borné quelle que soit l'entrée (pas de risque ReDoS).
 */
export function isSlugParam(value: string): boolean {
  if (value.length === 0 || value.length > 80) return false;
  let previousDash = true;
  for (const char of value) {
    const dash = char === '-';
    if (dash ? previousDash : !((char >= 'a' && char <= 'z') || (char >= '0' && char <= '9'))) {
      return false;
    }
    previousDash = dash;
  }
  return !previousDash;
}

/** Catalogue public : instantanés publiés uniquement. */
@ApiTags('catalog')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('courses')
  list(@Query() query: CatalogQueryDto) {
    return this.catalog.list(query);
  }

  @Public()
  @Get('courses/:slug')
  course(@Param('slug') slug: string, @OptionalAuth() viewer: AuthContext | null) {
    if (!isSlugParam(slug)) throw notFound();
    return this.catalog.course(slug, viewer);
  }

  /** Contenu d'une leçon : `course:read`, et inscription pour les cours RESTRICTED et PRIVATE. */
  @Get('courses/:slug/lessons/:lesson')
  @RequirePermissions('course:read')
  lesson(
    @CurrentAuth() auth: AuthContext,
    @Param('slug') slug: string,
    @Param('lesson') lesson: string,
  ) {
    if (!isSlugParam(slug) || !isSlugParam(lesson)) throw notFound();
    return this.catalog.lesson(auth, slug, lesson);
  }

  @Public()
  @Get('taxonomy')
  taxonomy() {
    return this.catalog.taxonomy();
  }

  @Public()
  @Get('paths')
  paths() {
    return this.catalog.paths();
  }

  @Public()
  @Get('paths/:slug')
  path(@Param('slug') slug: string, @OptionalAuth() viewer: AuthContext | null) {
    if (!isSlugParam(slug)) throw notFound();
    return this.catalog.path(slug, viewer);
  }
}

/** Édition des cours (copie de travail). Propriété vérifiée dans le service en plus des permissions. */
@ApiTags('authoring')
@Controller({ path: 'authoring', version: '1' })
export class AuthoringController {
  constructor(private readonly authoring: AuthoringService) {}

  @Get('courses')
  @RequirePermissions('course:read')
  list(@CurrentAuth() auth: AuthContext, @Query() query: AuthoringListQueryDto) {
    return this.authoring.list(auth, query.scope ?? 'mine', query.status);
  }

  @Post('courses')
  @RequirePermissions('course:create')
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreateCourseDto, @Req() req: Request) {
    return this.authoring.create(auth, dto, requestContext(req));
  }

  @Get('courses/:id')
  detail(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.authoring.detail(auth, id);
  }

  @Patch('courses/:id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateCourseDto,
  ) {
    return this.authoring.update(auth, id, dto);
  }

  @Put('courses/:id/structure')
  structure(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateStructureDto,
  ) {
    return this.authoring.updateStructure(auth, id, dto);
  }

  @Post('courses/:id/transitions')
  transition(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: TransitionDto,
    @Req() req: Request,
  ) {
    return this.authoring.transition(auth, id, dto, requestContext(req));
  }

  @Get('courses/:id/export')
  @Header('Cache-Control', 'private, no-store')
  async export(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Query() query: ExportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.authoring.export(auth, id, query.format ?? 'json');
    const ext = result.kind === 'json' ? 'json' : 'md';
    res.setHeader('Content-Disposition', `attachment; filename="${result.slug}.${ext}"`);
    if (result.kind === 'json') res.json(result.body);
    else res.type('text/markdown; charset=utf-8').send(result.body);
  }

  @Post('courses/:id/modules')
  addModule(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: CreateModuleDto,
  ) {
    return this.authoring.addModule(auth, id, dto.title);
  }

  @Patch('modules/:id')
  updateModule(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateModuleDto,
  ) {
    return this.authoring.updateModule(auth, id, dto);
  }

  @Delete('modules/:id')
  deleteModule(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.authoring.deleteModule(auth, id);
  }

  @Post('modules/:id/lessons')
  addLesson(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: CreateLessonDto,
  ) {
    return this.authoring.addLesson(auth, id, dto.title);
  }

  @Get('lessons/:id')
  getLesson(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.authoring.getLesson(auth, id);
  }

  @Patch('lessons/:id')
  updateLesson(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateLessonDto,
  ) {
    return this.authoring.updateLesson(auth, id, dto);
  }

  @Delete('lessons/:id')
  deleteLesson(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.authoring.deleteLesson(auth, id);
  }

  @Get('lessons/:id/versions')
  versions(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.authoring.listVersions(auth, id);
  }

  @Get('lessons/:id/versions/:version')
  version(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.authoring.getVersion(auth, id, version);
  }

  @Post('lessons/:id/versions/:version/restore')
  restore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('version', ParseIntPipe) version: number,
    @Body() dto: ExpectedVersionDto,
    @Req() req: Request,
  ) {
    return this.authoring.restoreVersion(
      auth,
      id,
      version,
      dto.expectedVersion,
      requestContext(req),
    );
  }
}

/** Administration du catalogue : domaines, catégories, tags, parcours. */
@ApiTags('admin')
@Controller({ path: 'admin', version: '1' })
@RequirePermissions('category:manage')
export class TaxonomyAdminController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Post('domains')
  createDomain(@CurrentAuth() a: AuthContext, @Body() dto: DomainDto, @Req() req: Request) {
    return this.taxonomy.createDomain(a, dto, requestContext(req));
  }

  @Patch('domains/:id')
  updateDomain(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDomainDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.updateDomain(a, id, dto, requestContext(req));
  }

  @Delete('domains/:id')
  @HttpCode(204)
  async deleteDomain(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.taxonomy.deleteDomain(a, id, requestContext(req));
  }

  @Post('categories')
  createCategory(@CurrentAuth() a: AuthContext, @Body() dto: TaxonomyItemDto, @Req() req: Request) {
    return this.taxonomy.createCategory(a, dto, requestContext(req));
  }

  @Patch('categories/:id')
  updateCategory(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateTaxonomyItemDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.updateCategory(a, id, dto, requestContext(req));
  }

  @Delete('categories/:id')
  @HttpCode(204)
  async deleteCategory(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.taxonomy.deleteCategory(a, id, requestContext(req));
  }

  @Post('tags')
  createTag(@CurrentAuth() a: AuthContext, @Body() dto: TaxonomyItemDto, @Req() req: Request) {
    return this.taxonomy.createTag(a, dto, requestContext(req));
  }

  @Patch('tags/:id')
  updateTag(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateTaxonomyItemDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.updateTag(a, id, dto, requestContext(req));
  }

  @Delete('tags/:id')
  @HttpCode(204)
  async deleteTag(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.taxonomy.deleteTag(a, id, requestContext(req));
  }

  @Get('paths')
  listPaths() {
    return this.taxonomy.listPaths();
  }

  @Post('paths')
  createPath(@CurrentAuth() a: AuthContext, @Body() dto: PathDto, @Req() req: Request) {
    return this.taxonomy.createPath(a, dto, requestContext(req));
  }

  @Patch('paths/:id')
  updatePath(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdatePathDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.updatePath(a, id, dto, requestContext(req));
  }

  @Put('paths/:id/courses')
  setPathCourses(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: PathCoursesDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.setPathCourses(a, id, dto.courseIds, requestContext(req));
  }

  @Put('paths/:id/roadmap')
  setRoadmap(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: RoadmapDto,
    @Req() req: Request,
  ) {
    return this.taxonomy.setRoadmap(a, id, dto, requestContext(req));
  }

  @Delete('paths/:id')
  @HttpCode(204)
  async deletePath(
    @CurrentAuth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.taxonomy.deletePath(a, id, requestContext(req));
  }
}
