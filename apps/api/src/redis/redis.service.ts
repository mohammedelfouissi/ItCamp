import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';

/** Client Redis partagé (sessions, rate limiting, files BullMQ dans les phases suivantes). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;
  private connecting: Promise<void> | undefined;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new Redis(config.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 5000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    // Ne jamais journaliser l'URL : elle contient le mot de passe.
    this.client.on('error', (error: Error) => this.logger.warn(`Redis: ${error.message}`));
  }

  /** Connexion paresseuse : établie au premier usage, réutilisée ensuite. */
  async ensureConnected(): Promise<void> {
    if (this.client.status === 'ready') return;
    const idle = this.client.status === 'wait' || this.client.status === 'end';
    if (!this.connecting && idle) {
      this.connecting = this.client.connect().finally(() => {
        this.connecting = undefined;
      });
    }
    // En cours de (re)connexion par ioredis : la commande suivante échouera rapidement si Redis reste absent.
    if (this.connecting) await this.connecting;
  }

  async ping(): Promise<void> {
    await this.ensureConnected();
    const reply = await this.client.ping();
    if (reply !== 'PONG') throw new Error('Réponse Redis inattendue');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end' && this.client.status !== 'wait') {
      await this.client.quit();
    } else {
      this.client.disconnect();
    }
  }
}
