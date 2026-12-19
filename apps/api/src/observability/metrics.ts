import { createServer, type Server } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Métriques Prometheus (ADR-0014). Exposées sur un port interne dédié (METRICS_PORT), jamais par l'API
 * publique. Aucune étiquette ne contient d'identifiant d'utilisateur, d'URL réelle ni de contenu.
 */
export const registry = new Registry();

const httpDuration = new Histogram({
  name: 'itcamp_http_request_duration_seconds',
  help: 'Durée des requêtes HTTP, par méthode, route déclarée et statut.',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.2, 0.35, 0.5, 1, 2.5, 5, 10, 30, 110],
  registers: [registry],
});

const httpInFlight = new Gauge({
  name: 'itcamp_http_requests_in_flight',
  help: 'Requêtes HTTP en cours.',
  registers: [registry],
});

export const jobs = new Counter({
  name: 'itcamp_jobs_total',
  help: 'Tâches du worker terminées, par file, type et résultat.',
  labelNames: ['queue', 'job', 'result'] as const,
  registers: [registry],
});

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

/** Route déclarée (`/api/v1/courses/:slug`) : le nombre de séries reste borné quelles que soient les URL reçues. */
function routeOf(req: Request): string {
  const route = req.route as { path?: unknown } | undefined;
  return typeof route?.path === 'string' ? route.path : 'unmatched';
}

export function httpMetrics(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  httpInFlight.inc();
  // `close` survient une seule fois, que la réponse soit complète ou interrompue par le client.
  res.once('close', () => {
    httpInFlight.dec();
    httpDuration.observe(
      {
        method: METHODS.has(req.method) ? req.method : 'OTHER',
        route: routeOf(req),
        status: res.writableFinished ? String(res.statusCode) : 'aborted',
      },
      Number(process.hrtime.bigint() - start) / 1e9,
    );
  });
  next();
}

const queues = new Map<string, () => Promise<Record<string, number>>>();

new Gauge({
  name: 'itcamp_queue_jobs',
  help: 'Tâches présentes dans une file, par état.',
  labelNames: ['queue', 'state'] as const,
  registers: [registry],
  async collect() {
    this.reset();
    // Une file illisible (Redis absent) n'empêche pas la collecte des autres métriques.
    await Promise.allSettled(
      [...queues].map(async ([queue, read]) => {
        for (const [state, value] of Object.entries(await read()))
          this.set({ queue, state }, value);
      }),
    );
  },
});

/** Suit une file : le nombre de tâches par état est lu à chaque collecte. */
export function trackQueue(queue: string, read: () => Promise<Record<string, number>>): void {
  queues.set(queue, read);
}

/** Démarre le serveur de métriques ; sans port configuré, rien n'est exposé. */
export function startMetricsServer(port: number | undefined): Server | undefined {
  if (port === undefined) return undefined;
  collectDefaultMetrics({ register: registry });
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry
      .metrics()
      .then((body) => res.writeHead(200, { 'Content-Type': registry.contentType }).end(body))
      .catch(() => res.writeHead(500).end());
  });
  server.requestTimeout = 5_000;
  server.listen(port, '0.0.0.0');
  server.unref();
  return server;
}
