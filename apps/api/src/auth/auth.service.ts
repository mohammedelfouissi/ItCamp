import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { AuditService } from '../audit/audit.service';
import { SecurityEventsService } from '../audit/security-events.service';
import type { RequestContext } from '../common/request-context';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { randomToken, sha256 } from '../security/crypto';
import {
  checkPasswordPolicy,
  PASSWORD_POLICY_MESSAGES,
  PasswordService,
} from '../security/password.service';
import {
  RateLimiterService,
  type RateLimitRule,
  TooManyRequestsException,
} from '../security/rate-limiter.service';
import type { Locale } from './dto';
import { MfaService } from './mfa.service';
import { SessionService, type SessionRecord } from './session.service';

const EMAIL_TOKEN_TTL_MS = 24 * 3_600_000;
const RESET_TOKEN_TTL_MS = 30 * 60_000;
const INVALID_CREDENTIALS = {
  message: 'Email ou mot de passe incorrect.',
  code: 'invalid_credentials',
};

export interface NewSession {
  token: string;
  session: SessionRecord;
}

@Injectable()
export class AuthService {
  private readonly rules: Record<
    'loginAccount' | 'loginIp' | 'registerIp' | 'emailAccount' | 'emailIp' | 'mfa',
    RateLimitRule
  >;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly limiter: RateLimiterService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly events: SecurityEventsService,
  ) {
    this.rules = {
      loginAccount: {
        name: 'login:account',
        limit: config.RATE_LIMIT_LOGIN_PER_ACCOUNT,
        windowSeconds: 900,
      },
      loginIp: { name: 'login:ip', limit: config.RATE_LIMIT_LOGIN_PER_IP, windowSeconds: 900 },
      registerIp: {
        name: 'register:ip',
        limit: config.RATE_LIMIT_REGISTER_PER_IP_HOUR,
        windowSeconds: 3600,
      },
      emailAccount: {
        name: 'email:account',
        limit: config.RATE_LIMIT_EMAIL_PER_ACCOUNT_HOUR,
        windowSeconds: 3600,
      },
      emailIp: {
        name: 'email:ip',
        limit: config.RATE_LIMIT_REGISTER_PER_IP_HOUR * 2,
        windowSeconds: 3600,
      },
      mfa: { name: 'mfa:user', limit: 5, windowSeconds: 900 },
    };
  }

  /**
   * Inscription. La réponse est identique que l'adresse soit libre ou déjà utilisée (anti-énumération) :
   * dans le second cas, le titulaire reçoit un simple avertissement par email.
   */
  async register(
    input: { email: string; password: string; displayName: string; locale?: Locale },
    ctx: RequestContext,
  ): Promise<void> {
    await this.limiter.consume(this.rules.registerIp, ctx.ip ?? 'unknown');
    this.assertPasswordPolicy(input.password, input.email);
    const locale = input.locale ?? 'fr';

    const existing = await this.prisma.client.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) {
      // Même coût de calcul que la création de compte : pas de canal temporel d'énumération.
      await this.passwords.hash(input.password);
      const allowed = await this.limiter.hit(this.rules.emailAccount, input.email);
      if (allowed.allowed) await this.mail.send(input.email, { kind: 'account-exists' }, locale);
      return;
    }

    const passwordHash = await this.passwords.hash(input.password);
    const token = randomToken();
    const learner = await this.prisma.client.role.findUniqueOrThrow({ where: { key: 'learner' } });
    try {
      await this.prisma.client.user.create({
        data: {
          email: input.email,
          passwordHash,
          profile: { create: { displayName: input.displayName, locale } },
          roles: { create: { roleId: learner.id } },
          emailVerificationTokens: {
            create: {
              tokenHash: sha256(token),
              expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MS),
            },
          },
        },
      });
    } catch (error) {
      // Course entre deux inscriptions concurrentes : même réponse neutre.
      if ((error as { code?: string }).code === 'P2002') return;
      throw error;
    }
    await this.mail.send(input.email, { kind: 'verify-email', token }, locale);
  }

  async resendVerification(
    email: string,
    locale: Locale | undefined,
    ctx: RequestContext,
  ): Promise<void> {
    await this.limiter.consume(this.rules.emailIp, ctx.ip ?? 'unknown');
    const user = await this.prisma.client.user.findUnique({
      where: { email },
      select: { id: true, status: true, profile: { select: { locale: true } } },
    });
    if (!user || user.status !== 'PENDING_VERIFICATION') return;
    if (!(await this.limiter.hit(this.rules.emailAccount, email)).allowed) return;
    const token = randomToken();
    await this.prisma.client.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MS),
      },
    });
    await this.mail.send(
      email,
      { kind: 'verify-email', token },
      locale ?? asLocale(user.profile?.locale),
    );
  }

  async verifyEmail(token: string, ctx: RequestContext): Promise<void> {
    const now = new Date();
    const verified = await this.prisma.client.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { tokenHash: sha256(token), usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) return null;
      const row = await tx.emailVerificationToken.findUniqueOrThrow({
        where: { tokenHash: sha256(token) },
        select: { userId: true },
      });
      await tx.user.updateMany({
        where: { id: row.userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
      });
      await this.audit.record(
        {
          actorId: row.userId,
          action: 'user.email_verified',
          targetType: 'user',
          targetId: row.userId,
        },
        ctx,
        tx,
      );
      return row.userId;
    });
    if (!verified) {
      throw new BadRequestException({ message: 'Lien invalide ou expiré.', code: 'invalid_token' });
    }
  }

  /** Connexion. Toute erreur d'identifiants renvoie la même réponse (SR-AUTH-7). */
  async login(
    email: string,
    password: string,
    ctx: RequestContext,
  ): Promise<{ created: NewSession; mfaRequired: boolean }> {
    await this.limiter.consume(this.rules.loginIp, ctx.ip ?? 'unknown');
    const accountLimit = await this.limiter.hit(this.rules.loginAccount, email);

    const user = await this.prisma.client.user.findFirst({
      where: { email, deletedAt: null },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        mfaCredential: { select: { enabledAt: true } },
      },
    });
    // Le hash est toujours vérifié (factice si le compte n'existe pas) pour un temps de réponse uniforme.
    const passwordOk = await this.passwords.verify(user?.passwordHash, password);

    if (!accountLimit.allowed) {
      await this.events.record('RATE_LIMITED', user?.id ?? null, ctx, { scope: 'login' });
      throw new TooManyRequestsException(accountLimit.retryAfterSeconds);
    }
    if (!user || !passwordOk) {
      await this.events.record('LOGIN_FAILED', user?.id ?? null, ctx);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (user.status === 'PENDING_VERIFICATION') {
      throw new ForbiddenException({
        message: 'Confirmez votre adresse email avant de vous connecter.',
        code: 'email_not_verified',
      });
    }
    if (user.status !== 'ACTIVE') {
      await this.events.record('LOGIN_FAILED', user.id, ctx, { reason: 'inactive' });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (user.passwordHash && this.passwords.needsRehash(user.passwordHash)) {
      await this.prisma.client.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(password) },
      });
    }
    await this.limiter.reset(this.rules.loginAccount, email);
    const mfaRequired = Boolean(user.mfaCredential?.enabledAt);
    const created = await this.sessions.create(user.id, ctx, { mfaVerified: !mfaRequired });
    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.events.record('LOGIN_SUCCEEDED', user.id, ctx, { mfaPending: mfaRequired });
    return { created, mfaRequired };
  }

  /** Second facteur à la connexion : la session est remplacée (rotation) une fois vérifiée. */
  async completeMfa(
    userId: string,
    sessionId: string,
    input: { code?: string; recoveryCode?: string },
    ctx: RequestContext,
  ): Promise<NewSession> {
    await this.limiter.consume(this.rules.mfa, userId);
    let ok = false;
    if (input.code) ok = await this.mfa.verifyTotp(userId, input.code);
    else if (input.recoveryCode) {
      ok = await this.mfa.consumeRecoveryCode(userId, input.recoveryCode);
      if (ok) await this.events.record('LOGIN_SUCCEEDED', userId, ctx, { recoveryCodeUsed: true });
    }
    if (!ok) {
      await this.events.record('LOGIN_FAILED', userId, ctx, { step: 'mfa' });
      throw new UnauthorizedException({ message: 'Code invalide.', code: 'mfa_invalid_code' });
    }
    await this.limiter.reset(this.rules.mfa, userId);
    await this.sessions.revoke(sessionId);
    return this.sessions.create(userId, ctx, { mfaVerified: true });
  }

  /** Réauthentification avant une opération sensible (mot de passe ou code TOTP). */
  async reauthenticate(
    userId: string,
    sessionId: string,
    input: { password?: string; code?: string },
  ): Promise<void> {
    await this.limiter.consume(this.rules.mfa, `reauth:${userId}`);
    let ok = false;
    if (input.code) ok = await this.mfa.verifyTotp(userId, input.code);
    else if (input.password) {
      const user = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: userId },
        select: { passwordHash: true },
      });
      ok = await this.passwords.verify(user.passwordHash, input.password);
    }
    if (!ok)
      throw new UnauthorizedException({ message: 'Vérification échouée.', code: 'reauth_failed' });
    await this.sessions.markAuthenticated(sessionId);
  }

  async requestPasswordReset(
    email: string,
    locale: Locale | undefined,
    ctx: RequestContext,
  ): Promise<void> {
    await this.limiter.consume(this.rules.emailIp, ctx.ip ?? 'unknown');
    const user = await this.prisma.client.user.findFirst({
      where: { email, deletedAt: null, status: { in: ['ACTIVE', 'PENDING_VERIFICATION'] } },
      select: { id: true, profile: { select: { locale: true } } },
    });
    if (!user) return;
    if (!(await this.limiter.hit(this.rules.emailAccount, email)).allowed) return;
    const token = randomToken();
    await this.prisma.client.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });
    await this.events.record('PASSWORD_RESET_REQUESTED', user.id, ctx);
    await this.mail.send(
      email,
      { kind: 'password-reset', token },
      locale ?? asLocale(user.profile?.locale),
    );
  }

  async resetPassword(token: string, newPassword: string, ctx: RequestContext): Promise<void> {
    const now = new Date();
    const row = await this.prisma.client.passwordResetToken.findFirst({
      where: { tokenHash: sha256(token), usedAt: null, expiresAt: { gt: now } },
      select: {
        userId: true,
        user: { select: { email: true, profile: { select: { locale: true } } } },
      },
    });
    if (!row)
      throw new BadRequestException({ message: 'Lien invalide ou expiré.', code: 'invalid_token' });
    this.assertPasswordPolicy(newPassword, row.user.email);
    const passwordHash = await this.passwords.hash(newPassword);
    const done = await this.prisma.client.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { tokenHash: sha256(token), usedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) return false;
      // Le lien a prouvé la possession de la boîte mail : un compte en attente devient vérifié.
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.user.updateMany({
        where: { id: row.userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: row.userId, usedAt: null },
        data: { usedAt: now },
      });
      await this.audit.record(
        {
          actorId: row.userId,
          action: 'user.password_reset',
          targetType: 'user',
          targetId: row.userId,
        },
        ctx,
        tx,
      );
      return true;
    });
    if (!done)
      throw new BadRequestException({ message: 'Lien invalide ou expiré.', code: 'invalid_token' });
    await this.sessions.revokeAllForUser(row.userId);
    await this.events.record('PASSWORD_CHANGED', row.userId, ctx, { via: 'reset' });
    await this.mail.send(
      row.user.email,
      { kind: 'password-changed' },
      asLocale(row.user.profile?.locale),
    );
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    ctx: RequestContext,
  ): Promise<NewSession> {
    await this.limiter.consume(this.rules.mfa, `password:${userId}`);
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, passwordHash: true, profile: { select: { locale: true } } },
    });
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException({
        message: 'Mot de passe actuel incorrect.',
        code: 'invalid_credentials',
      });
    }
    this.assertPasswordPolicy(newPassword, user.email);
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.audit.record(
        { actorId: userId, action: 'user.password_changed', targetType: 'user', targetId: userId },
        ctx,
        tx,
      );
    });
    // Toutes les sessions sont fermées puis une nouvelle est émise (rotation, SR-AUTH-4).
    await this.sessions.revokeAllForUser(userId);
    const mfaEnabled = Boolean(
      await this.prisma.client.mfaCredential.findFirst({
        where: { userId, enabledAt: { not: null } },
      }),
    );
    await this.events.record('PASSWORD_CHANGED', userId, ctx, { via: 'change' });
    await this.mail.send(user.email, { kind: 'password-changed' }, asLocale(user.profile?.locale));
    return this.sessions.create(userId, ctx, { mfaVerified: mfaEnabled });
  }

  private assertPasswordPolicy(password: string, email: string): void {
    const violation = checkPasswordPolicy(password, email);
    if (violation) {
      throw new BadRequestException({
        message: PASSWORD_POLICY_MESSAGES[violation],
        code: `password_${violation}`,
      });
    }
  }
}

function asLocale(value: string | undefined | null): Locale {
  return value === 'en' || value === 'ar' ? value : 'fr';
}
