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
import { CurrentAuth, Public, RequirePermissions } from '../auth/decorators';
import { requestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { notFound } from '../courses/course-access';
import { isSlugParam } from '../courses/courses.controller';
import { RateLimiterService } from '../security/rate-limiter.service';
import { AssignmentService } from './assignment.service';
import { CertificateService } from './certificate.service';
import {
  AnswerDto,
  AssignmentDto,
  AttemptQueryDto,
  CardDto,
  CertificateRequestDto,
  CertificateSettingDto,
  DeckDto,
  GradeAttemptDto,
  QuestionDto,
  QuestionQueryDto,
  QuizDto,
  QuizQuestionsDto,
  ReviewCardDto,
  ReviewDto,
  ReviewQueueQueryDto,
  RevokeCertificateDto,
  SubmissionUploadDto,
  SubmitDto,
  UpdateAssignmentDto,
  UpdateDeckDto,
  UpdateQuestionDto,
  UpdateQuizDto,
} from './dto';
import { FlashcardService } from './flashcard.service';
import { QuizService } from './quiz.service';
import { StatsService } from './stats.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });
const ITEM_KEY = /^[A-Za-z0-9_-]{1,40}$/;

/** Limites de fréquence (SR-DOS) : écritures par compte, vérification publique par IP. */
@Injectable()
export class AssessmentLimits {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly limiter: RateLimiterService,
  ) {}

  write(auth: AuthContext) {
    return this.limiter.consume(
      {
        name: 'assessment:write',
        limit: this.config.RATE_LIMIT_LEARNING_WRITES_PER_MINUTE,
        windowSeconds: 60,
      },
      auth.userId,
    );
  }

  verify(req: Request) {
    return this.limiter.consume(
      {
        name: 'certificate:verify',
        limit: this.config.RATE_LIMIT_SEARCH_PER_IP_MINUTE,
        windowSeconds: 60,
      },
      requestContext(req).ip ?? 'unknown',
    );
  }
}

/** Atelier : banque de questions, quiz, devoirs, correction, statistiques (équipe du cours). */
@ApiTags('assessment')
@Controller({ path: 'authoring', version: '1' })
export class AssessmentAuthoringController {
  constructor(
    private readonly quizzes: QuizService,
    private readonly assignments: AssignmentService,
    private readonly certificates: CertificateService,
    private readonly stats: StatsService,
  ) {}

  @Get('courses/:courseId/questions')
  questions(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Query() query: QuestionQueryDto,
  ) {
    return this.quizzes.listQuestions(auth, courseId, query);
  }

  @Post('courses/:courseId/questions')
  createQuestion(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: QuestionDto,
  ) {
    return this.quizzes.createQuestion(auth, courseId, dto);
  }

  @Put('questions/:id')
  updateQuestion(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateQuestionDto,
  ) {
    return this.quizzes.updateQuestion(auth, id, dto);
  }

  @Delete('questions/:id')
  @HttpCode(204)
  async deleteQuestion(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.quizzes.deleteQuestion(auth, id);
  }

  @Get('courses/:courseId/quizzes')
  quizList(@CurrentAuth() auth: AuthContext, @Param('courseId', uuid()) courseId: string) {
    return this.quizzes.listQuizzes(auth, courseId);
  }

  @Post('courses/:courseId/quizzes')
  createQuiz(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: QuizDto,
    @Req() req: Request,
  ) {
    return this.quizzes.createQuiz(auth, courseId, dto, requestContext(req));
  }

  @Get('quizzes/:id')
  quiz(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.quizzes.quizForTeam(auth, id);
  }

  @Patch('quizzes/:id')
  updateQuiz(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateQuizDto,
    @Req() req: Request,
  ) {
    return this.quizzes.updateQuiz(auth, id, dto, requestContext(req));
  }

  @Put('quizzes/:id/questions')
  setQuizQuestions(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: QuizQuestionsDto,
  ) {
    return this.quizzes.setQuizQuestions(auth, id, dto.questionIds);
  }

  @Delete('quizzes/:id')
  @HttpCode(204)
  async deleteQuiz(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.quizzes.deleteQuiz(auth, id, requestContext(req));
  }

  @Get('quizzes/:id/attempts')
  attempts(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Query() query: AttemptQueryDto,
  ) {
    return this.quizzes.listAttempts(auth, id, query.status);
  }

  @Get('attempts/:id')
  attempt(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.quizzes.attemptForGrader(auth, id);
  }

  @Put('attempts/:id/grades')
  grade(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: GradeAttemptDto,
    @Req() req: Request,
  ) {
    return this.quizzes.grade(auth, id, dto, requestContext(req));
  }

  @Get('courses/:courseId/assignments')
  assignmentList(@CurrentAuth() auth: AuthContext, @Param('courseId', uuid()) courseId: string) {
    return this.assignments.list(auth, courseId);
  }

  @Post('courses/:courseId/assignments')
  createAssignment(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: AssignmentDto,
    @Req() req: Request,
  ) {
    return this.assignments.create(auth, courseId, dto, requestContext(req));
  }

  @Get('assignments/:id')
  assignment(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assignments.getForTeam(auth, id);
  }

  @Patch('assignments/:id')
  updateAssignment(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateAssignmentDto,
  ) {
    return this.assignments.update(auth, id, dto);
  }

  @Delete('assignments/:id')
  @HttpCode(204)
  async deleteAssignment(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.assignments.remove(auth, id);
  }

  @Get('assignments/:id/submissions')
  submissions(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assignments.submissionsForTeam(auth, id);
  }

  @Get('submissions/:id')
  submission(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assignments.submissionForTeam(auth, id);
  }

  @Post('submissions/:id/reviews')
  review(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: ReviewDto,
    @Req() req: Request,
  ) {
    return this.assignments.review(auth, id, dto, requestContext(req));
  }

  @Get('courses/:courseId/stats')
  courseStats(@CurrentAuth() auth: AuthContext, @Param('courseId', uuid()) courseId: string) {
    return this.stats.courseStats(auth, courseId);
  }

  @Get('courses/:courseId/certificate')
  certificateSetting(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
  ) {
    return this.certificates.setting(auth, courseId);
  }

  @Put('courses/:courseId/certificate')
  setCertificateSetting(
    @CurrentAuth() auth: AuthContext,
    @Param('courseId', uuid()) courseId: string,
    @Body() dto: CertificateSettingDto,
    @Req() req: Request,
  ) {
    return this.certificates.setSetting(auth, courseId, dto.enabled, requestContext(req));
  }
}

/** Espace apprenant : quiz, devoirs, flashcards, certificats de l'utilisateur connecté. */
@ApiTags('assessment')
@Controller({ path: 'learning', version: '1' })
export class AssessmentLearningController {
  constructor(
    private readonly quizzes: QuizService,
    private readonly assignments: AssignmentService,
    private readonly flashcards: FlashcardService,
    private readonly certificates: CertificateService,
    private readonly stats: StatsService,
    private readonly limits: AssessmentLimits,
  ) {}

  @Get('courses/:slug/activities')
  activities(@CurrentAuth() auth: AuthContext, @Param('slug') slug: string) {
    if (!isSlugParam(slug)) throw notFound();
    return this.stats.activities(auth, slug);
  }

  @Get('quizzes/:id')
  quiz(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.quizzes.quizForLearner(auth, id);
  }

  @Post('quizzes/:id/attempts')
  @RequirePermissions('course:read')
  async start(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.limits.write(auth);
    return this.quizzes.start(auth, id, requestContext(req));
  }

  @Get('attempts/:id')
  attempt(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.quizzes.attemptView(auth, id);
  }

  @Put('attempts/:id/answers/:itemKey')
  async answer(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('itemKey') itemKey: string,
    @Body() dto: AnswerDto,
  ) {
    if (!ITEM_KEY.test(itemKey)) throw notFound();
    await this.limits.write(auth);
    return this.quizzes.saveAnswer(auth, id, itemKey, dto.answer);
  }

  @Post('attempts/:id/submit')
  @HttpCode(200)
  submit(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string, @Req() req: Request) {
    return this.quizzes.submit(auth, id, requestContext(req));
  }

  @Get('assignments/:id')
  assignment(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assignments.getForLearner(auth, id);
  }

  @Post('assignments/:id/uploads')
  @RequirePermissions('course:read')
  async upload(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: SubmissionUploadDto,
    @Req() req: Request,
  ) {
    await this.limits.write(auth);
    return this.assignments.createUpload(auth, id, dto, requestContext(req));
  }

  @Post('assignments/:id/uploads/:mediaId/complete')
  @HttpCode(200)
  complete(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('mediaId', uuid()) mediaId: string,
  ) {
    return this.assignments.completeUpload(auth, id, mediaId);
  }

  @Post('assignments/:id/submissions')
  @RequirePermissions('course:read')
  async submitAssignment(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: SubmitDto,
    @Req() req: Request,
  ) {
    await this.limits.write(auth);
    return this.assignments.submit(auth, id, dto, requestContext(req));
  }

  @Get('submissions/:id/file')
  file(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.assignments.submissionFile(auth, id);
  }

  @Get('decks')
  decks(@CurrentAuth() auth: AuthContext) {
    return this.flashcards.listDecks(auth);
  }

  @Post('decks')
  async createDeck(@CurrentAuth() auth: AuthContext, @Body() dto: DeckDto) {
    await this.limits.write(auth);
    return this.flashcards.createDeck(auth, dto);
  }

  @Patch('decks/:id')
  updateDeck(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDeckDto,
  ) {
    return this.flashcards.updateDeck(auth, id, dto);
  }

  @Delete('decks/:id')
  @HttpCode(204)
  async deleteDeck(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.flashcards.deleteDeck(auth, id);
  }

  @Get('decks/:id/cards')
  cards(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.flashcards.listCards(auth, id);
  }

  @Post('decks/:id/cards')
  async createCard(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: CardDto,
  ) {
    await this.limits.write(auth);
    return this.flashcards.createCard(auth, id, dto);
  }

  @Put('cards/:id')
  updateCard(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: CardDto,
  ) {
    return this.flashcards.updateCard(auth, id, dto);
  }

  @Delete('cards/:id')
  @HttpCode(204)
  async deleteCard(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    await this.flashcards.deleteCard(auth, id);
  }

  @Get('review/queue')
  queue(@CurrentAuth() auth: AuthContext, @Query() query: ReviewQueueQueryDto) {
    return this.flashcards.queue(auth, query.deck, query.limit);
  }

  @Get('review/stats')
  reviewStats(@CurrentAuth() auth: AuthContext) {
    return this.flashcards.stats(auth);
  }

  @Post('cards/:id/review')
  @HttpCode(200)
  async reviewCard(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: ReviewCardDto,
  ) {
    await this.limits.write(auth);
    return this.flashcards.review(auth, id, dto.rating);
  }

  @Get('certificates')
  myCertificates(@CurrentAuth() auth: AuthContext) {
    return this.certificates.mine(auth);
  }

  @Post('certificates')
  async requestCertificate(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CertificateRequestDto,
    @Req() req: Request,
  ) {
    if (!isSlugParam(dto.courseSlug)) throw notFound();
    await this.limits.write(auth);
    return this.certificates.request(auth, dto.courseSlug, dto.holderName, requestContext(req));
  }

  @Get('certificates/:code/pdf')
  async certificatePdf(
    @CurrentAuth() auth: AuthContext,
    @Param('code') code: string,
    @Res() res: Response,
  ) {
    const pdf = await this.certificates.pdf(auth, code);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="certificat-itcamp-${code}.pdf"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(pdf));
  }
}

/** Vérification publique d'un certificat et révocation (administration). */
@ApiTags('certificates')
@Controller({ version: '1' })
export class CertificatesController {
  constructor(
    private readonly certificates: CertificateService,
    private readonly limits: AssessmentLimits,
  ) {}

  @Public()
  @Get('certificates/:code')
  async verify(@Param('code') code: string, @Req() req: Request) {
    await this.limits.verify(req);
    return this.certificates.verify(code);
  }

  @Get('admin/certificates/:code')
  @RequirePermissions('certificate:revoke')
  lookup(@Param('code') code: string) {
    return this.certificates.adminLookup(code);
  }

  @Post('admin/certificates/:code/revoke')
  @HttpCode(200)
  @RequirePermissions('certificate:revoke')
  revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('code') code: string,
    @Body() dto: RevokeCertificateDto,
    @Req() req: Request,
  ) {
    return this.certificates.revoke(auth, code, dto.reason, requestContext(req));
  }
}
