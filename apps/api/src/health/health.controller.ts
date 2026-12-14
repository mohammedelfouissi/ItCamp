import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';

type CheckStatus = 'up' | 'down';

export interface ReadinessReport {
  status: 'ok';
  checks: Record<'database' | 'redis', CheckStatus>;
}

const CHECK_TIMEOUT_MS = 2000;

async function probe(check: () => Promise<void>): Promise<CheckStatus> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
      }),
    ]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@ApiTags('health')
@Public()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Liveness : le processus répond. Ne dépend d'aucun service externe. */
  @Get('live')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Processus vivant' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness : l'instance peut servir du trafic (PostgreSQL et Redis joignables). */
  @Get('ready')
  @ApiOkResponse({ description: 'Dépendances disponibles' })
  @ApiServiceUnavailableResponse({ description: 'Au moins une dépendance indisponible' })
  async ready(): Promise<ReadinessReport> {
    const [database, redis] = await Promise.all([
      probe(() => this.prisma.ping()),
      probe(() => this.redis.ping()),
    ]);
    if (database === 'down' || redis === 'down') {
      // Le détail par dépendance n'est pas exposé publiquement ; il est visible dans les logs.
      throw new ServiceUnavailableException('Service temporairement indisponible.');
    }
    return { status: 'ok', checks: { database, redis } };
  }
}
