import type { FastifyInstance } from 'fastify';
import type { AppDatabase } from '../db/database.js';
import { createAuthGuard } from '../middleware/authGuard.js';
import { AppHttpError } from '../middleware/errorHandler.js';
import { saveSyncRequestSchema } from '../schemas/validation.js';
import type { SaveService } from '../services/save.service.js';

export interface SaveRoutesDeps {
  db: AppDatabase;
  saveService: SaveService;
}

export async function registerSaveRoutes(
  app: FastifyInstance,
  deps: SaveRoutesDeps,
): Promise<void> {
  const authGuard = createAuthGuard(deps.db);

  app.get('/api/save', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = request.authUser;
    if (!authUser) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const result = deps.saveService.getSave(authUser);
    return reply.status(200).send(result);
  });

  app.put('/api/save', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = request.authUser;
    if (!authUser) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const parsed = saveSyncRequestSchema.parse(request.body);
    const result = deps.saveService.putSave(authUser, parsed.save);
    return reply.status(200).send(result);
  });
}
