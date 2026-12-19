import type { AuthResponseDTO, AuthUserDTO } from '@kingdom-bastion/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDatabase } from '../db/database.js';
import { createAuthGuard, tryResolveAuthUser } from '../middleware/authGuard.js';
import { AppHttpError } from '../middleware/errorHandler.js';
import { guestAuthSchema, loginSchema, registerSchema } from '../schemas/validation.js';
import type { AuthService } from '../services/auth.service.js';

export interface AuthRoutesDeps {
  db: AppDatabase;
  authService: AuthService;
}

function issueAuthResponse(app: FastifyInstance, user: AuthUserDTO): AuthResponseDTO {
  const token = app.jwt.sign({
    sub: user.id,
    username: user.username,
    isGuest: user.isGuest,
  });
  return { token, user };
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: AuthRoutesDeps,
): Promise<void> {
  const authGuard = createAuthGuard(deps.db);

  app.post('/api/auth/guest', async (request, reply) => {
    const parsed = guestAuthSchema.parse(request.body);
    const user = deps.authService.authenticateGuest(parsed);
    return reply.status(200).send(issueAuthResponse(app, user));
  });

  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.parse(request.body);
    // Optional Bearer token allows upgrading an authenticated guest directly
    const caller = await tryResolveAuthUser(request, deps.db);
    const user = await deps.authService.register(parsed, caller);
    return reply.status(201).send(issueAuthResponse(app, user));
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.parse(request.body);
    const user = await deps.authService.login(parsed);
    return reply.status(200).send(issueAuthResponse(app, user));
  });

  app.get('/api/auth/me', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = request.authUser;
    if (!authUser) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const user = deps.authService.getUserById(authUser.id);
    if (!user) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'User account not found');
    }
    return reply.status(200).send({ user });
  });
}
