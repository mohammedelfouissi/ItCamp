import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { sha256 } from './crypto';

/** INCR + EXPIRE atomiques : fenêtre fixe partagée entre toutes les instances de l'API. */
const LUA_HIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

export interface RateLimitRule {
  /** Espace de noms de la règle, ex. `login:ip`. */
  name: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** Limitation de fréquence par IP et par identité (SR-AUTH-8, SR-DOS). */
@Injectable()
export class RateLimiterService {
  constructor(private readonly redis: RedisService) {}

  /** Les identifiants (emails, IP) sont hachés : aucune donnée personnelle en clair dans Redis. */
  static key(rule: RateLimitRule, subject: string): string {
    return `rl:${rule.name}:${sha256(subject.toLowerCase()).toString('hex')}`;
  }

  async hit(rule: RateLimitRule, subject: string): Promise<RateLimitResult> {
    await this.redis.ensureConnected();
    const [count, ttl] = (await this.redis.client.eval(
      LUA_HIT,
      1,
      RateLimiterService.key(rule, subject),
      String(rule.windowSeconds * 1000),
    )) as [number, number];
    return {
      allowed: count <= rule.limit,
      remaining: Math.max(0, rule.limit - count),
      retryAfterSeconds: Math.max(1, Math.ceil(ttl / 1000)),
    };
  }

  /** Consomme une unité ; lève 429 (avec Retry-After) si la limite est dépassée. */
  async consume(rule: RateLimitRule, subject: string): Promise<void> {
    const result = await this.hit(rule, subject);
    if (!result.allowed) throw new TooManyRequestsException(result.retryAfterSeconds);
  }

  async reset(rule: RateLimitRule, subject: string): Promise<void> {
    await this.redis.ensureConnected();
    await this.redis.client.del(RateLimiterService.key(rule, subject));
  }
}

export class TooManyRequestsException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      { message: 'Trop de tentatives. Réessayez plus tard.', code: 'rate_limited' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
