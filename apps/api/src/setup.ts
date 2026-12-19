import { type INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { APP_CONFIG } from './config/config.module';
import type { AppConfig } from './config/env.schema';
import { httpMetrics } from './observability/metrics';

export const API_PREFIX = 'api';
export const DOCS_PATH = `${API_PREFIX}/docs`;

/**
 * Configuration HTTP commune à l'exécution réelle et aux tests e2e,
 * afin que les tests valident exactement la configuration de sécurité déployée.
 */
export function configureApp(app: NestExpressApplication): INestApplication {
  const config = app.get<AppConfig>(APP_CONFIG);

  app.useLogger(app.get(Logger));
  app.flushLogs();

  const express = app.getHttpAdapter().getInstance();
  express.disable('x-powered-by');
  // Ne faire confiance aux en-têtes X-Forwarded-* que derrière un proxy connu (SR-HTTP-7).
  express.set('trust proxy', config.TRUST_PROXY ? 1 : false);

  app.use(httpMetrics);
  app.use(cookieParser());
  app.useBodyParser('json', { limit: config.HTTP_BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: config.HTTP_BODY_LIMIT, extended: false });

  const docsEnabled = config.NODE_ENV !== 'production';

  // Swagger UI nécessite des scripts et styles locaux : CSP assouplie uniquement sur /api/docs, hors production.
  if (docsEnabled) {
    const docsHelmet = helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
        },
      },
    });
    app.use(`/${DOCS_PATH}`, docsHelmet);
  }

  // L'API ne sert que du JSON : politique la plus restrictive possible (SR-HTTP-2/3).
  const apiHelmet = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: config.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (docsEnabled && req.path.startsWith(`/${DOCS_PATH}`)) return next();
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cache-Control', 'no-store');
    return apiHelmet(req, res, next);
  });

  app.enableCors({
    origin: config.API_CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-Request-Id', 'X-CSRF-Token'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      disableErrorMessages: false,
      stopAtFirstError: false,
    }),
  );
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  if (docsEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('ItCamp API')
        .setDescription('API REST ItCamp — Learn. Build. Master.')
        .setVersion('1.0.0')
        .build(),
    );
    SwaggerModule.setup(DOCS_PATH, app, document, { jsonDocumentUrl: `${DOCS_PATH}/openapi.json` });
  }

  return app;
}
