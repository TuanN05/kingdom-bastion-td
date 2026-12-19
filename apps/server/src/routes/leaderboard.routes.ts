import type { FastifyInstance } from 'fastify';
import type { AppDatabase } from '../db/database.js';
import { createAuthGuard, tryResolveAuthUser } from '../middleware/authGuard.js';
import { AppHttpError } from '../middleware/errorHandler.js';
import {
  leaderboardParamsSchema,
  leaderboardQuerySchema,
  submitRunRequestSchema,
} from '../schemas/validation.js';
import type { LeaderboardService } from '../services/leaderboard.service.js';

export interface LeaderboardRoutesDeps {
  db: AppDatabase;
  leaderboardService: LeaderboardService;
}

export async function registerLeaderboardRoutes(
  app: FastifyInstance,
  deps: LeaderboardRoutesDeps,
): Promise<void> {
  const authGuard = createAuthGuard(deps.db);

  app.get('/api/leaderboard/:mapId', async (request, reply) => {
    const { mapId } = leaderboardParamsSchema.parse(request.params);
    const { difficulty, limit } = leaderboardQuerySchema.parse(request.query);
    const caller = await tryResolveAuthUser(request, deps.db);

    const response = deps.leaderboardService.getLeaderboard({
      mapId,
      difficulty,
      limit,
      currentUserId: caller?.id ?? null,
    });

    return reply.status(200).send(response);
  });

  app.post(
    '/api/leaderboard/submit',
    { preHandler: [authGuard] },
    async (request, reply) => {
      const authUser = request.authUser;
      if (!authUser) {
        throw new AppHttpError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const parsed = submitRunRequestSchema.parse(request.body);
      const { difficulty, ...runDto } = parsed;
      const result = deps.leaderboardService.submitRun(authUser, runDto, difficulty);

      return reply.status(200).send(result);
    },
  );
}
