import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { APP_CONFIG } from '../config/config.module';
import { type AppConfig, cookiesAreSecure } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { RequestContext } from '../common/request-context';
import { hmacSha256, randomToken, sha256 } from '../security/crypto';

export interface SessionRecord {
  id: string;
  userId: string;
  mfaVerified: boolean;
  authenticatedAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

interface CachedSession {
  id: string;
  userId: string;
  mfaVerified: boolean;
  authenticatedAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

const CACHE_TTL_SECONDS = 300;
const TOUCH_INTERVAL_MS = 60_000;

/**
 * Sessions serveur opaques (ADR-0004). PostgreSQL est la source de vérité, Redis un cache
 * invalidé à chaque révocation : une session révoquée est refusée immédiatement sur toutes les instances.
 */
@Injectable()
export class SessionService {
  readonly cookieName: string;
  readonly csrfCookieName: string;
  private readonly secure: boolean;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    this.secure = cookiesAreSecure(config);
    // Le préfixe __Host- impose Secure, Path=/ et l'absence de Domain : impossible à définir hors HTTPS.
    this.cookieName = this.secure ? '__Host-itc_sid' : 'itc_sid';
    this.csrfCookieName = this.secure ? '__Host-itc_csrf' : 'itc_csrf';
  }

  /** Jeton CSRF lié à la session (double-submit signé, SR-HTTP-5). */
  csrfTokenFor(sessionId: string): string {
    return hmacSha256(this.config.SESSION_SECRET, `csrf:${sessionId}`);
  }

  async create(
    userId: string,
    ctx: RequestContext,
    options: { mfaVerified: boolean },
  ): Promise<{ token: string; session: SessionRecord }> {
    const token = randomToken(32);
    const now = new Date();
    const session = await this.prisma.client.session.create({
      data: {
        userId,
        tokenHash: sha256(token),
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        mfaVerified: options.mfaVerified,
        authenticatedAt: now,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + this.config.SESSION_ABSOLUTE_TTL_HOURS * 3_600_000),
      },
      select: {
        id: true,
        userId: true,
        mfaVerified: true,
        authenticatedAt: true,
        lastSeenAt: true,
        expiresAt: true,
      },
    });
    return { token, session };
  }

  /** Résout un jeton de cookie ; renvoie null si inconnu, révoqué ou expiré. */
  async resolve(token: string): Promise<SessionRecord | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const hash = sha256(token);
    const key = this.cacheKey(hash);
    await this.redis.ensureConnected();
    const cached = await this.redis.client.get(key);
    let session: SessionRecord | null;
    if (cached) {
      session = this.fromCache(JSON.parse(cached) as CachedSession);
    } else {
      session = await this.prisma.client.session.findFirst({
        where: { tokenHash: hash, revokedAt: null },
        select: {
          id: true,
          userId: true,
          mfaVerified: true,
          authenticatedAt: true,
          lastSeenAt: true,
          expiresAt: true,
        },
      });
      if (session) await this.writeCache(hash, session);
    }
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    return session;
  }

  /** Met à jour l'activité au plus une fois par minute (limite les écritures). */
  async touch(session: SessionRecord, token: string): Promise<void> {
    if (Date.now() - session.lastSeenAt.getTime() < TOUCH_INTERVAL_MS) return;
    const lastSeenAt = new Date();
    await this.prisma.client.session.update({ where: { id: session.id }, data: { lastSeenAt } });
    await this.writeCache(sha256(token), { ...session, lastSeenAt });
  }

  async markAuthenticated(sessionId: string): Promise<void> {
    const row = await this.prisma.client.session.update({
      where: { id: sessionId },
      data: { authenticatedAt: new Date() },
      select: { tokenHash: true },
    });
    await this.dropCache(Buffer.from(row.tokenHash));
  }

  async revoke(sessionId: string): Promise<void> {
    const rows = await this.prisma.client.session.findMany({
      where: { id: sessionId, revokedAt: null },
      select: { tokenHash: true },
    });
    await this.prisma.client.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await Promise.all(rows.map((row) => this.dropCache(Buffer.from(row.tokenHash))));
  }

  /** Révoque toutes les sessions d'un utilisateur, sauf éventuellement la session courante. */
  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const where = {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    };
    const rows = await this.prisma.client.session.findMany({ where, select: { tokenHash: true } });
    const result = await this.prisma.client.session.updateMany({
      where,
      data: { revokedAt: new Date() },
    });
    await Promise.all(rows.map((row) => this.dropCache(Buffer.from(row.tokenHash))));
    return result.count;
  }

  listActive(userId: string) {
    return this.prisma.client.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true },
    });
  }

  setCookies(res: Response, token: string, session: SessionRecord): void {
    const maxAge = session.expiresAt.getTime() - Date.now();
    res.cookie(this.cookieName, token, {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'lax',
      path: '/',
      maxAge,
    });
    // Lisible par le client (double-submit) ; ne donne aucun accès sans le cookie de session.
    res.cookie(this.csrfCookieName, this.csrfTokenFor(session.id), {
      httpOnly: false,
      secure: this.secure,
      sameSite: 'lax',
      path: '/',
      maxAge,
    });
  }

  clearCookies(res: Response): void {
    const options = { httpOnly: true, secure: this.secure, sameSite: 'lax' as const, path: '/' };
    res.clearCookie(this.cookieName, options);
    res.clearCookie(this.csrfCookieName, { ...options, httpOnly: false });
  }

  private cacheKey(hash: Buffer): string {
    return `sess:${hash.toString('hex')}`;
  }

  private async writeCache(hash: Buffer, session: SessionRecord): Promise<void> {
    const value: CachedSession = {
      id: session.id,
      userId: session.userId,
      mfaVerified: session.mfaVerified,
      authenticatedAt: session.authenticatedAt.toISOString(),
      lastSeenAt: session.lastSeenAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
    };
    await this.redis.client.set(
      this.cacheKey(hash),
      JSON.stringify(value),
      'EX',
      CACHE_TTL_SECONDS,
    );
  }

  private async dropCache(hash: Buffer): Promise<void> {
    await this.redis.ensureConnected();
    await this.redis.client.del(this.cacheKey(hash));
  }

  private fromCache(value: CachedSession): SessionRecord {
    return {
      id: value.id,
      userId: value.userId,
      mfaVerified: value.mfaVerified,
      authenticatedAt: new Date(value.authenticatedAt),
      lastSeenAt: new Date(value.lastSeenAt),
      expiresAt: new Date(value.expiresAt),
    };
  }
}
