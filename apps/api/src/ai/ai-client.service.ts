import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AiLanguage, AiLevel, Difficulty } from '@itcamp/content';
import { z } from 'zod';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';

export const AI_FLAG = 'ai_assistant';
export const EMBEDDING_DIMENSIONS = 768;
const INFO_TTL_MS = 30_000;
const INFO_TIMEOUT_MS = 3000;
/** Question à vectoriser : court, pour que recherche + réponse tiennent dans le délai du proxy web (120 s). */
const QUERY_TIMEOUT_MS = 12_000;

const tokens = z.number().int().min(0);
const infoSchema = z.object({
  provider: z.string().min(1).max(40),
  external: z.boolean(),
  chat_model: z.string().min(1).max(120),
  embedding_model: z.string().min(1).max(120),
});
const embeddingsSchema = z.object({
  model: z.string().min(1).max(120),
  vectors: z.array(z.array(z.number().finite()).length(EMBEDDING_DIMENSIONS)),
  input_tokens: tokens,
});
const answerSchema = z.object({
  answer: z.string().max(12_000),
  citations: z.array(z.number().int().min(1)),
  sufficient: z.boolean(),
  model: z.string().min(1).max(120),
  input_tokens: tokens,
  output_tokens: tokens,
});
const generateSchema = z.object({
  questions: z.array(z.unknown()).max(10),
  flashcards: z.array(z.unknown()).max(10),
  rejected: z.number().int().min(0),
  model: z.string().min(1).max(120),
  input_tokens: tokens,
  output_tokens: tokens,
});

export type AiInfo = z.infer<typeof infoSchema>;
export interface AiPassage {
  title: string;
  text: string;
}
export interface AnswerInput {
  mode: 'ask' | 'summary' | 'exercises' | 'explain_error' | 'revision_plan';
  question: string;
  language: AiLanguage;
  level: AiLevel;
  history: { role: 'user' | 'assistant'; content: string }[];
  passages: AiPassage[];
}
export interface GenerateInput {
  kind: 'questions' | 'flashcards';
  count: number;
  language: AiLanguage;
  difficulty: Difficulty;
  title: string;
  text: string;
}

const unavailable = () =>
  new ServiceUnavailableException({
    message: 'L’assistant IA est momentanément indisponible.',
    code: 'ai_unavailable',
  });

/**
 * Client du service IA interne (TB4) : secret partagé, délai borné, réponses validées. Toute panne devient un 503
 * explicite (FR-AI-4) et ne touche jamais le reste de la plateforme.
 */
@Injectable()
export class AiClient {
  private readonly logger = new Logger(AiClient.name);
  private cached: { at: number; info: AiInfo | null } | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  get configured(): boolean {
    return this.config.AI_SERVICE_URL !== undefined;
  }

  /** Service configuré et interrupteur administrateur actif. */
  async isEnabled(): Promise<boolean> {
    if (!this.configured) return false;
    const flag = await this.prisma.client.featureFlag.findUnique({ where: { key: AI_FLAG } });
    return flag?.enabled === true;
  }

  async assertEnabled(): Promise<void> {
    if (await this.isEnabled()) return;
    throw new ServiceUnavailableException({
      message: 'L’assistant IA n’est pas activé.',
      code: 'ai_disabled',
    });
  }

  /** Fournisseur et modèles utilisés, ou `null` si le service ne répond pas (résultat gardé 30 s). */
  async info(): Promise<AiInfo | null> {
    if (!this.configured) return null;
    if (this.cached && Date.now() - this.cached.at < INFO_TTL_MS) return this.cached.info;
    const info = await this.call('GET', '/v1/info', infoSchema, undefined, INFO_TIMEOUT_MS).catch(
      () => null,
    );
    this.cached = { at: Date.now(), info };
    return info;
  }

  async requireInfo(): Promise<AiInfo> {
    const info = await this.info();
    if (!info) throw unavailable();
    return info;
  }

  embed(purpose: 'query' | 'document', items: AiPassage[]) {
    return this.call(
      'POST',
      '/v1/embeddings',
      embeddingsSchema,
      { purpose, items },
      purpose === 'query' ? QUERY_TIMEOUT_MS : undefined,
    );
  }

  answer(input: AnswerInput) {
    return this.call('POST', '/v1/answer', answerSchema, input);
  }

  generate(input: GenerateInput) {
    return this.call('POST', '/v1/generate', generateSchema, input);
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    schema: z.ZodType<T>,
    body?: object,
    timeoutMs = this.config.AI_TIMEOUT_MS,
  ): Promise<T> {
    const base = (this.config.AI_SERVICE_URL ?? '').replace(/\/+$/, '');
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'x-internal-token': this.config.AI_INTERNAL_TOKEN ?? '',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      data = await response.json();
    } catch (error) {
      this.logger.warn(`Service IA injoignable (${path}) : ${(error as Error).name}`);
      this.cached = null;
      throw unavailable();
    }
    if (response.status === 422) {
      throw new UnprocessableEntityException({
        message: 'Demande refusée par le fournisseur d’IA.',
        code: 'ai_blocked',
      });
    }
    const parsed = response.ok ? schema.safeParse(data) : null;
    if (!parsed?.success) {
      // Ni la question ni la réponse ne sont journalisées.
      this.logger.warn(`Service IA en erreur (${path}) : HTTP ${response.status}`);
      throw unavailable();
    }
    return parsed.data;
  }
}
