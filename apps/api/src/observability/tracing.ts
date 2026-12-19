/**
 * Traces OpenTelemetry (ADR-0005, ADR-0014). Ce module est importé en premier par main.ts et worker.ts : les
 * bibliothèques doivent être instrumentées avant leur chargement. Sans OTEL_EXPORTER_OTLP_ENDPOINT, rien n'est
 * activé ni envoyé.
 */
import type * as SdkNode from '@opentelemetry/sdk-node';
import type * as Exporter from '@opentelemetry/exporter-trace-otlp-http';
import type * as Http from '@opentelemetry/instrumentation-http';
import type * as Pg from '@opentelemetry/instrumentation-pg';

let sdk: SdkNode.NodeSDK | undefined;

if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  /* eslint-disable @typescript-eslint/no-require-imports -- chargement synchrone et seulement si activé */
  const { NodeSDK: Sdk } = require('@opentelemetry/sdk-node') as typeof SdkNode;
  const { OTLPTraceExporter } =
    require('@opentelemetry/exporter-trace-otlp-http') as typeof Exporter;
  const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http') as typeof Http;
  const { PgInstrumentation } = require('@opentelemetry/instrumentation-pg') as typeof Pg;
  /* eslint-enable @typescript-eslint/no-require-imports */

  sdk = new Sdk({
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) =>
          req.url === '/metrics' || (req.url?.includes('/health/') ?? false),
        // Chaîne de requête (recherche, jeton) et adresse du client : jamais exportées (SR-DATA-3).
        startIncomingSpanHook: (req) => ({
          'url.query': '',
          'client.address': '',
          'network.peer.address': '',
          'http.target': req.url?.split('?')[0] ?? '',
        }),
        // Nom lisible (« GET /api/v1/courses/:slug ») : Express ajoute la route trouvée à la requête.
        applyCustomAttributesOnSpan: (span, req) => {
          const route = (req as { route?: { path?: unknown } }).route?.path;
          if (typeof route !== 'string') return;
          span.setAttribute('http.route', route);
          span.updateName(`${(req as { method?: string }).method ?? 'HTTP'} ${route}`);
        },
      }),
      // Texte SQL paramétré, sans les valeurs.
      new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: true }),
    ],
  });
  sdk.start();
}

/** Envoie les dernières traces avant l'arrêt. */
export async function stopTracing(): Promise<void> {
  await sdk?.shutdown().catch(() => undefined);
}
