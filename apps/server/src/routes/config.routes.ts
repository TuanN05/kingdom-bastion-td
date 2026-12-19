import type { FastifyInstance } from 'fastify';
import type { ConfigService } from '../services/config.service.js';

export interface ConfigRoutesDeps {
  configService: ConfigService;
}

export async function registerConfigRoutes(
  app: FastifyInstance,
  deps: ConfigRoutesDeps,
): Promise<void> {
  app.get('/api/config/remote', async (_request, reply) => {
    const config = deps.configService.getRemoteConfig();
    return reply.status(200).send(config);
  });
}
