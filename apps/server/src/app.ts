import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiErrorDTO } from '@kingdom-bastion/shared';
import { loadEnv, type AppEnv } from './config/env.js';
import { createDatabase, type AppDatabase } from './db/database.js';
import { errorHandler } from './middleware/errorHandler.js';
import { registerAuthRoutes } from './routes/auth.routes.js';
import { registerConfigRoutes } from './routes/config.routes.js';
import { registerHealthRoutes } from './routes/health.routes.js';
import { registerLeaderboardRoutes } from './routes/leaderboard.routes.js';
import { registerSaveRoutes } from './routes/save.routes.js';
import { AuthService } from './services/auth.service.js';
import { ConfigService } from './services/config.service.js';
import { LeaderboardService } from './services/leaderboard.service.js';
import { SaveService } from './services/save.service.js';

export interface BuildAppOptions {
  dbPath?: string;
  logger?: boolean;
  jwtSecret?: string;
  corsOrigin?: string;
  rateLimitMax?: number;
  bcryptRounds?: number;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: AppDatabase;
    env: AppEnv;
  }
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = loadEnv({
    DB_PATH: options.dbPath,
    JWT_SECRET: options.jwtSecret,
    CORS_ORIGIN: options.corsOrigin,
  });

  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: true,
  });

  const db = createDatabase(options.dbPath ?? env.DB_PATH);
  app.decorate('db', db);
  app.decorate('env', env);

  app.addHook('onClose', async () => {
    if (db.open) {
      db.close();
    }
  });

  app.setErrorHandler(errorHandler);

  app.setNotFoundHandler((request, reply) => {
    const body: ApiErrorDTO = {
      error: 'NOT_FOUND',
      message: `Route ${request.method} ${request.url} not found`,
      statusCode: 404,
    };
    void reply.status(404).send(body);
  });

  const corsOrigin =
    env.CORS_ORIGIN === '*'
      ? true
      : env.CORS_ORIGIN.split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  await app.register(rateLimit, {
    max: options.rateLimitMax ?? env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    errorResponseBuilder: (_request, context) => {
      const body: ApiErrorDTO = {
        error: 'TOO_MANY_REQUESTS',
        message: `Rate limit exceeded. Retry in ${context.after}`,
        statusCode: 429,
      };
      return body;
    },
  });

  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: {
      expiresIn: env.JWT_EXPIRES_IN,
    },
  });

  const bcryptRounds = options.bcryptRounds ?? (env.NODE_ENV === 'test' ? 4 : 10);
  const authService = new AuthService(db, bcryptRounds);
  const saveService = new SaveService(db);
  const leaderboardService = new LeaderboardService(db);
  const configService = new ConfigService(db);

  await registerHealthRoutes(app, { db });
  await registerAuthRoutes(app, { db, authService });
  await registerSaveRoutes(app, { db, saveService });
  await registerLeaderboardRoutes(app, { db, leaderboardService });
  await registerConfigRoutes(app, { configService });

  return app;
}
