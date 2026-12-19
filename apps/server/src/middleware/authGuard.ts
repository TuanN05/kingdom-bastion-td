import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppDatabase } from '../db/database.js';
import { AppHttpError } from './errorHandler.js';

export interface AuthenticatedUser {
  id: string;
  username: string;
  isGuest: boolean;
  deviceId: string | null;
  createdAt: string;
}

export interface JwtTokenPayload {
  sub: string;
  username: string;
  isGuest: boolean;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtTokenPayload;
    user: JwtTokenPayload;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedUser;
  }
}

interface UserLookupRow {
  id: string;
  username: string;
  is_guest: number;
  device_id: string | null;
  created_at: string;
}

function lookupUser(db: AppDatabase, userId: string): AuthenticatedUser | null {
  const row = db
    .prepare(
      `SELECT id, username, is_guest, device_id, created_at
       FROM users
       WHERE id = ?`,
    )
    .get(userId) as UserLookupRow | undefined;

  if (!row) return null;

  return {
    id: row.id,
    username: row.username,
    isGuest: row.is_guest === 1,
    deviceId: row.device_id,
    createdAt: row.created_at,
  };
}

/**
 * Fastify preHandler factory that requires a valid Bearer JWT and attaches `request.authUser`.
 */
export function createAuthGuard(db: AppDatabase) {
  return async function authGuard(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    try {
      await request.jwtVerify();
    } catch {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Valid Bearer token is required');
    }

    const userId = request.user?.sub;
    if (!userId) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Invalid token payload');
    }

    const user = lookupUser(db, userId);
    if (!user) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Authenticated user no longer exists');
    }

    request.authUser = user;
  };
}

/**
 * Best-effort auth resolver for endpoints where authentication is optional
 * (e.g. GET /api/leaderboard/:mapId or guest-upgrade during POST /api/auth/register).
 */
export async function tryResolveAuthUser(
  request: FastifyRequest,
  db: AppDatabase,
): Promise<AuthenticatedUser | null> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  try {
    await request.jwtVerify();
    const userId = request.user?.sub;
    if (!userId) return null;
    const user = lookupUser(db, userId);
    if (user) {
      request.authUser = user;
    }
    return user;
  } catch {
    return null;
  }
}
