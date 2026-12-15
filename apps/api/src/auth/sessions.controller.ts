import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SecurityEventsService } from '../audit/security-events.service';
import { requestContext } from '../common/request-context';
import { PrismaService } from '../database/prisma.service';
import type { AuthContext } from './auth.types';
import { AllowWithoutMfaEnrollment, CurrentAuth } from './decorators';
import { RevokeAllSessionsDto } from './dto';
import { SessionService } from './session.service';

/** Sessions actives de l'utilisateur courant (FR-AUTH-4). */
@ApiTags('auth')
@AllowWithoutMfaEnrollment()
@Controller({ path: 'auth/sessions', version: '1' })
export class SessionsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly events: SecurityEventsService,
  ) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext) {
    const rows = await this.sessions.listActive(auth.userId);
    return {
      items: rows.map((row) => ({ ...row, current: row.id === auth.sessionId })),
    };
  }

  /** Révoque une session de l'utilisateur. Une session d'autrui renvoie 404 (pas de divulgation, BOLA). */
  @Delete(':id')
  @HttpCode(204)
  async revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const owned = await this.prisma.client.session.findFirst({
      where: { id, userId: auth.userId, revokedAt: null },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException({ message: 'Session introuvable.', code: 'not_found' });
    await this.sessions.revoke(id);
    if (id === auth.sessionId) this.sessions.clearCookies(res);
    await this.events.record('SESSION_REVOKED', auth.userId, requestContext(req), {
      scope: 'single',
    });
  }

  /** « Déconnecter tous les appareils » : toutes les autres sessions, ou toutes si includeCurrent. */
  @Post('revoke-all')
  @HttpCode(200)
  async revokeAll(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: RevokeAllSessionsDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const revoked = await this.sessions.revokeAllForUser(
      auth.userId,
      dto.includeCurrent ? undefined : auth.sessionId,
    );
    if (dto.includeCurrent) this.sessions.clearCookies(res);
    await this.events.record('SESSION_REVOKED', auth.userId, requestContext(req), {
      scope: 'all',
      revoked,
    });
    return { revoked };
  }
}
