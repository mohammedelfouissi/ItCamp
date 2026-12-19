/**
 * Outils partagés des tests e2e : environnement de test, client HTTP avec cookies et CSRF, lecture
 * des emails dans Mailpit. Importé en premier par chaque fichier e2e.
 */
import 'reflect-metadata';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Response as RawResponse } from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

loadEnv({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
// Tous les tests e2e utilisent le compte SQL restreint de l'application, comme en exploitation (ADR-0014).
if (process.env.APP_DATABASE_PASSWORD && process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  url.username = 'itcamp_app';
  url.password = encodeURIComponent(process.env.APP_DATABASE_PASSWORD);
  process.env.DATABASE_URL = url.toString();
}
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.E2E_LOG_LEVEL ?? 'silent';
process.env.LOG_PRETTY = 'false';
process.env.COOKIE_SECURE = 'false';
process.env.MFA_REQUIRED_FOR_PRIVILEGED = 'true';
// Les limites par IP sont relevées : tous les tests partagent 127.0.0.1. La limite par compte reste à 5.
process.env.RATE_LIMIT_LOGIN_PER_IP = '1000';
process.env.RATE_LIMIT_REGISTER_PER_IP_HOUR = '1000';
process.env.RATE_LIMIT_LOGIN_PER_ACCOUNT = '5';

export const MAILPIT = process.env.MAILPIT_API_URL ?? 'http://localhost:8025';
export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'Un-mot-de-passe-solide-2026';
export const RUN = randomUUID().slice(0, 8);

export const email = (name: string) => `${name}-${RUN}@e2e.itcamp.test`;

/** Corps des réponses de l'API tel que les tests le lisent (problem+json ou données). */
export interface ApiBody {
  code?: string;
  detail?: string;
  secret?: string;
  recoveryCodes?: string[];
  mfaEnabled?: boolean;
  roles?: string[];
  valid?: boolean;
  items?: { id: string; current?: boolean }[];
  [key: string]: unknown;
}

export type Response = Omit<RawResponse, 'body'> & { body: ApiBody };

interface MailpitSummary {
  ID: string;
  Subject: string;
}

/** Attend le dernier email reçu par une adresse et renvoie son texte. */
export async function latestMail(to: string, minCount = 1): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const body = (await res.json()) as { messages: MailpitSummary[] };
    if (body.messages.length >= minCount) {
      const first = body.messages[0];
      if (first) {
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${first.ID}`)).json()) as {
          Text: string;
        };
        return msg.Text;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Aucun email reçu pour ${to}`);
}

export function tokenIn(text: string): string {
  const match = /token=([A-Za-z0-9_-]{43})/.exec(text);
  if (!match?.[1]) throw new Error('Jeton absent de l email');
  return match[1];
}

/** Client minimal qui garde les cookies et renvoie le jeton CSRF, comme le ferait le front. */
export class Client {
  private cookies = new Map<string, string>();

  constructor(private readonly app: NestExpressApplication) {}

  /** Même navigateur (mêmes cookies), autre instance de l'API. */
  on(app: NestExpressApplication): Client {
    const other = new Client(app);
    other.cookies = this.cookies;
    return other;
  }

  get csrf(): string {
    return this.cookies.get('itc_csrf') ?? '';
  }

  get sessionCookie(): string | undefined {
    return this.cookies.get('itc_sid');
  }

  private store(res: RawResponse): Response {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    for (const line of raw ?? []) {
      const [pair] = line.split(';');
      const [name, ...rest] = (pair ?? '').split('=');
      if (!name) continue;
      const value = rest.join('=');
      if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }

  private cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async get(url: string): Promise<Response> {
    return this.store(
      await request(this.app.getHttpServer()).get(url).set('Cookie', this.cookieHeader()),
    );
  }

  async send(
    method: 'post' | 'delete' | 'patch' | 'put',
    url: string,
    body?: object,
    options: { csrf?: string | null; origin?: string } = {},
  ): Promise<Response> {
    let req = request(this.app.getHttpServer())[method](url).set('Cookie', this.cookieHeader());
    req = req.set('Origin', options.origin ?? ORIGIN);
    const csrf = options.csrf === undefined ? this.csrf : options.csrf;
    if (csrf) req = req.set('X-CSRF-Token', csrf);
    return this.store(body ? await req.send(body) : await req);
  }

  post(url: string, body?: object, options?: { csrf?: string | null; origin?: string }) {
    return this.send('post', url, body, options);
  }

  delete(url: string, options?: { csrf?: string | null; origin?: string }) {
    return this.send('delete', url, undefined, options);
  }

  patch(url: string, body?: object) {
    return this.send('patch', url, body);
  }

  put(url: string, body?: object) {
    return this.send('put', url, body);
  }
}

/** Démarre l'application complète (mêmes middlewares que la production). */
export async function createE2eApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app);
  await app.init();
  return app;
}

/** Inscrit un compte et confirme son email via Mailpit. */
export async function registerAndVerify(
  app: NestExpressApplication,
  address: string,
): Promise<void> {
  const c = new Client(app);
  const reg = await c.post('/api/v1/auth/register', {
    email: address,
    password: PASSWORD,
    displayName: 'Test E2E',
  });
  if (reg.status !== 202) throw new Error(`inscription : ${reg.status}`);
  const token = tokenIn(await latestMail(address));
  const ver = await c.post('/api/v1/auth/verify-email', { token });
  if (ver.status !== 200) throw new Error(`vérification : ${ver.status}`);
}

export async function login(app: NestExpressApplication, address: string, password = PASSWORD) {
  const c = new Client(app);
  const res = await c.post('/api/v1/auth/login', { email: address, password });
  if (res.status !== 200) throw new Error(`connexion : ${res.status}`);
  return c;
}
