import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { SecurityEventsService } from '../audit/security-events.service';
import { requestContext } from '../common/request-context';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../database/prisma.service';
import type { AuthContext } from './auth.types';
import { AuthService } from './auth.service';
import {
  AllowPendingMfa,
  AllowWithoutMfaEnrollment,
  CurrentAuth,
  Public,
  RequireRecentAuth,
} from './decorators';
import {
  ChangePasswordDto,
  EmailDto,
  LoginDto,
  MfaVerifyDto,
  ReauthenticateDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
  TotpCodeDto,
} from './dto';
import { MfaService } from './mfa.service';
import { SessionService } from './session.service';

const ACCEPTED = { status: 'accepted' } as const;

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(202)
  async register(@Body() dto: RegisterDto, @Req() req: Request) {
    await this.auth.register(dto, requestContext(req));
    return ACCEPTED;
  }

  @Public()
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() dto: TokenDto, @Req() req: Request) {
    await this.auth.verifyEmail(dto.token, requestContext(req));
    return { verified: true };
  }

  @Public()
  @Post('verify-email/resend')
  @HttpCode(202)
  async resend(@Body() dto: EmailDto, @Req() req: Request) {
    await this.auth.resendVerification(dto.email, dto.locale, requestContext(req));
    return ACCEPTED;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request & { auth?: AuthContext },
    @Res({ passthrough: true }) res: Response,
  ) {
    const ctx = requestContext(req);
    const { created, mfaRequired } = await this.auth.login(dto.email, dto.password, ctx);
    // Anti-fixation : une éventuelle session précédente est révoquée, un nouveau jeton est toujours émis.
    if (req.auth) await this.sessions.revoke(req.auth.sessionId);
    this.sessions.setCookies(res, created.token, created.session);
    return { mfaRequired };
  }

  @AllowPendingMfa()
  @AllowWithoutMfaEnrollment()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.sessions.revoke(auth.sessionId);
    this.sessions.clearCookies(res);
    await this.events.record('LOGOUT', auth.userId, requestContext(req));
  }

  @AllowPendingMfa()
  @Post('mfa/verify')
  @HttpCode(200)
  async mfaVerify(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: MfaVerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.auth.completeMfa(
      auth.userId,
      auth.sessionId,
      dto,
      requestContext(req),
    );
    this.sessions.setCookies(res, created.token, created.session);
    return { mfaVerified: true };
  }

  @AllowWithoutMfaEnrollment()
  @Get('me')
  async me(@CurrentAuth() auth: AuthContext) {
    const profile = await this.prisma.client.userProfile.findUnique({
      where: { userId: auth.userId },
      select: { displayName: true, locale: true },
    });
    return {
      id: auth.userId,
      email: auth.email,
      displayName: profile?.displayName ?? null,
      locale: profile?.locale ?? 'fr',
      roles: auth.roles,
      permissions: [...auth.permissions].sort(),
      mfaEnabled: auth.mfaEnabled,
    };
  }

  @AllowWithoutMfaEnrollment()
  @Post('reauthenticate')
  @HttpCode(204)
  async reauthenticate(@CurrentAuth() auth: AuthContext, @Body() dto: ReauthenticateDto) {
    await this.auth.reauthenticate(auth.userId, auth.sessionId, dto);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  async forgot(@Body() dto: EmailDto, @Req() req: Request) {
    await this.auth.requestPasswordReset(dto.email, dto.locale, requestContext(req));
    return ACCEPTED;
  }

  @Public()
  @Post('password/reset')
  @HttpCode(204)
  async reset(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    await this.auth.resetPassword(dto.token, dto.newPassword, requestContext(req));
  }

  @AllowWithoutMfaEnrollment()
  @Post('password/change')
  @HttpCode(204)
  async change(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.auth.changePassword(
      auth.userId,
      dto.currentPassword,
      dto.newPassword,
      requestContext(req),
    );
    this.sessions.setCookies(res, created.token, created.session);
  }

  // --- MFA ---

  @AllowWithoutMfaEnrollment()
  @Post('mfa/setup')
  @HttpCode(200)
  setup(@CurrentAuth() auth: AuthContext) {
    return this.mfa.beginSetup(auth.userId, auth.email);
  }

  @AllowWithoutMfaEnrollment()
  @Post('mfa/enable')
  @HttpCode(200)
  async enable(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: TotpCodeDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ctx = requestContext(req);
    const recoveryCodes = await this.mfa.enable(auth.userId, dto.code);
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'user.mfa_enabled',
        targetType: 'user',
        targetId: auth.userId,
      },
      ctx,
    );
    await this.events.record('MFA_ENABLED', auth.userId, ctx);
    await this.mail.send(
      auth.email,
      { kind: 'mfa-changed', enabled: true },
      await this.localeOf(auth.userId),
    );
    // Élévation : nouvelle session vérifiée (rotation), les autres appareils devront fournir le code.
    await this.sessions.revokeAllForUser(auth.userId);
    const created = await this.sessions.create(auth.userId, ctx, { mfaVerified: true });
    this.sessions.setCookies(res, created.token, created.session);
    return { recoveryCodes };
  }

  @RequireRecentAuth()
  @Post('mfa/disable')
  @HttpCode(204)
  async disable(@CurrentAuth() auth: AuthContext, @Body() dto: TotpCodeDto, @Req() req: Request) {
    const ctx = requestContext(req);
    if (!(await this.mfa.verifyTotp(auth.userId, dto.code))) {
      throw new UnauthorizedException({
        message: 'Code invalide.',
        code: 'mfa_invalid_code',
      });
    }
    await this.mfa.disable(auth.userId);
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'user.mfa_disabled',
        targetType: 'user',
        targetId: auth.userId,
      },
      ctx,
    );
    await this.events.record('MFA_DISABLED', auth.userId, ctx);
    await this.mail.send(
      auth.email,
      { kind: 'mfa-changed', enabled: false },
      await this.localeOf(auth.userId),
    );
  }

  @RequireRecentAuth()
  @Post('mfa/recovery-codes')
  @HttpCode(200)
  async regenerate(@CurrentAuth() auth: AuthContext, @Req() req: Request) {
    if (!auth.mfaEnabled) {
      throw new BadRequestException({
        message: 'La MFA n est pas activée.',
        code: 'mfa_not_enabled',
      });
    }
    const recoveryCodes = await this.mfa.regenerateRecoveryCodes(auth.userId);
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'user.recovery_codes_regenerated',
        targetType: 'user',
        targetId: auth.userId,
      },
      requestContext(req),
    );
    return { recoveryCodes };
  }

  private async localeOf(userId: string): Promise<'fr' | 'en' | 'ar'> {
    const profile = await this.prisma.client.userProfile.findUnique({
      where: { userId },
      select: { locale: true },
    });
    return profile?.locale === 'en' || profile?.locale === 'ar' ? profile.locale : 'fr';
  }
}
