import type { FastifyInstance } from 'fastify';
import { checkDatabaseHealth, type AppDatabase } from '../db/database.js';

export interface HealthRoutesDeps {
  db: AppDatabase;
}

export async function registerHealthRoutes(
  app: FastifyInstance,
  deps: HealthRoutesDeps,
): Promise<void> {
  app.get('/api/health', async (_request, reply) => {
    const healthy = checkDatabaseHealth(deps.db);
    if (!healthy) {
      return reply.status(503).send({
        status: 'degraded',
        timestamp: new Date().toISOString(),
        db: 'disconnected',
      });
    }

    return reply.status(200).send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      db: 'connected',
    });
  });
}
