// Doit rester le premier import : instrumente les bibliothèques avant leur chargement.
import { stopTracing } from './observability/tracing';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { APP_CONFIG } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { startMetricsServer } from './observability/metrics';
import { configureApp } from './setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  configureApp(app);
  const config = app.get<AppConfig>(APP_CONFIG);
  const server = await app.listen(config.API_PORT, '0.0.0.0');
  // Timeouts HTTP explicites (SR-DOS).
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  startMetricsServer(config.METRICS_PORT);
  // Fermeture du serveur HTTP (SIGTERM) : les dernières traces partent avant la fin du processus.
  server.once('close', () => void stopTracing());
}

bootstrap().catch((error: unknown) => {
  // Le logger applicatif n'est peut-être pas encore disponible : sortie standard d'erreur.
  process.stderr.write(
    `Échec du démarrage de l'API : ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
