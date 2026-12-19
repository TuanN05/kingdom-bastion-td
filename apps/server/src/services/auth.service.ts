import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type {
  AuthUserDTO,
  GuestAuthRequestDTO,
  LoginRequestDTO,
  RegisterRequestDTO,
  SavePayload,
} from '@kingdom-bastion/shared';
import type { AppDatabase } from '../db/database.js';
import type { AuthenticatedUser } from '../middleware/authGuard.js';
import { AppHttpError } from '../middleware/errorHandler.js';

interface UserRow {
  id: string;
  username: string;
  password_hash: string | null;
  is_guest: number;
  device_id: string | null;
  created_at: string;
  updated_at: string;
}

interface SaveRow {
  user_id: string;
  version: number;
  payload_json: string;
  updated_at: string;
}

function toAuthUserDTO(row: UserRow): AuthUserDTO {
  return {
    id: row.id,
    username: row.username,
    isGuest: row.is_guest === 1,
    createdAt: row.created_at,
  };
}

export class AuthService {
  private readonly db: AppDatabase;
  private readonly bcryptRounds: number;

  constructor(db: AppDatabase, bcryptRounds = 10) {
    this.db = db;
    this.bcryptRounds = bcryptRounds;
  }

  public getUserById(userId: string): AuthUserDTO | null {
    const row = this.db
      .prepare(
        `SELECT id, username, password_hash, is_guest, device_id, created_at, updated_at
         FROM users
         WHERE id = ?`,
      )
      .get(userId) as UserRow | undefined;

    return row ? toAuthUserDTO(row) : null;
  }

  public authenticateGuest(input: GuestAuthRequestDTO): AuthUserDTO {
    const existing = this.db
      .prepare(
        `SELECT id, username, password_hash, is_guest, device_id, created_at, updated_at
         FROM users
         WHERE device_id = ? AND is_guest = 1
         ORDER BY created_at ASC
         LIMIT 1`,
      )
      .get(input.deviceId) as UserRow | undefined;

    if (existing) {
      return toAuthUserDTO(existing);
    }

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();
    const username = this.generateUniqueGuestUsername(input.preferredUsername);

    this.db
      .prepare(
        `INSERT INTO users (id, username, password_hash, is_guest, device_id, created_at, updated_at)
         VALUES (?, ?, NULL, 1, ?, ?, ?)`,
      )
      .run(id, username, input.deviceId, nowIso, nowIso);

    return {
      id,
      username,
      isGuest: true,
      createdAt: nowIso,
    };
  }

  public async register(
    input: RegisterRequestDTO,
    callerUser?: AuthenticatedUser | null,
  ): Promise<AuthUserDTO> {
    const upgradeCandidate = this.findGuestUpgradeTarget(callerUser ?? null, input.deviceId);

    // Check case-insensitive username uniqueness (excluding the guest account being upgraded)
    const usernameConflict = this.db
      .prepare(
        `SELECT id FROM users
         WHERE LOWER(username) = LOWER(?)`,
      )
      .get(input.username) as { id: string } | undefined;

    if (usernameConflict && usernameConflict.id !== upgradeCandidate?.id) {
      throw new AppHttpError(409, 'USERNAME_TAKEN', `Username "${input.username}" is already taken`);
    }

    const passwordHash = await bcrypt.hash(input.password, this.bcryptRounds);
    const nowIso = new Date().toISOString();

    if (upgradeCandidate) {
      const upgradeTx = this.db.transaction(() => {
        this.db
          .prepare(
            `UPDATE users
             SET username = ?, password_hash = ?, is_guest = 0, updated_at = ?
             WHERE id = ?`,
          )
          .run(input.username, passwordHash, nowIso, upgradeCandidate.id);

        // Keep existing leaderboard entries attributed to the newly registered username
        this.db
          .prepare(
            `UPDATE leaderboard_entries
             SET username = ?
             WHERE user_id = ?`,
          )
          .run(input.username, upgradeCandidate.id);

        // Keep existing cloud save profile synced with the upgraded identity
        const existingSave = this.db
          .prepare(
            `SELECT user_id, version, payload_json, updated_at
             FROM saves
             WHERE user_id = ?`,
          )
          .get(upgradeCandidate.id) as SaveRow | undefined;

        if (existingSave) {
          try {
            const parsed = JSON.parse(existingSave.payload_json) as SavePayload;
            parsed.profile.username = input.username;
            parsed.profile.isGuest = false;
            parsed.updatedAt = nowIso;
            this.db
              .prepare(
                `UPDATE saves
                 SET payload_json = ?, updated_at = ?
                 WHERE user_id = ?`,
              )
              .run(JSON.stringify(parsed), nowIso, upgradeCandidate.id);
          } catch {
            // Leave save untouched if malformed
          }
        }
      });

      upgradeTx();

      return {
        id: upgradeCandidate.id,
        username: input.username,
        isGuest: false,
        createdAt: upgradeCandidate.created_at,
      };
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO users (id, username, password_hash, is_guest, device_id, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(id, input.username, passwordHash, input.deviceId ?? null, nowIso, nowIso);

    return {
      id,
      username: input.username,
      isGuest: false,
      createdAt: nowIso,
    };
  }

  public async login(input: LoginRequestDTO): Promise<AuthUserDTO> {
    const row = this.db
      .prepare(
        `SELECT id, username, password_hash, is_guest, device_id, created_at, updated_at
         FROM users
         WHERE LOWER(username) = LOWER(?) AND is_guest = 0`,
      )
      .get(input.username) as UserRow | undefined;

    if (!row || !row.password_hash) {
      throw new AppHttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const valid = await bcrypt.compare(input.password, row.password_hash);
    if (!valid) {
      throw new AppHttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    return toAuthUserDTO(row);
  }

  private findGuestUpgradeTarget(
    callerUser: AuthenticatedUser | null,
    deviceId?: string,
  ): UserRow | null {
    if (callerUser && callerUser.isGuest) {
      const row = this.db
        .prepare(
          `SELECT id, username, password_hash, is_guest, device_id, created_at, updated_at
           FROM users
           WHERE id = ? AND is_guest = 1`,
        )
        .get(callerUser.id) as UserRow | undefined;
      if (row) return row;
    }

    if (deviceId) {
      const row = this.db
        .prepare(
          `SELECT id, username, password_hash, is_guest, device_id, created_at, updated_at
           FROM users
           WHERE device_id = ? AND is_guest = 1
           ORDER BY created_at ASC
           LIMIT 1`,
        )
        .get(deviceId) as UserRow | undefined;
      if (row) return row;
    }

    return null;
  }

  private generateUniqueGuestUsername(preferred?: string): string {
    const isTaken = (candidate: string): boolean => {
      const found = this.db
        .prepare('SELECT 1 FROM users WHERE LOWER(username) = LOWER(?)')
        .get(candidate);
      return Boolean(found);
    };

    if (preferred && !isTaken(preferred)) {
      return preferred;
    }

    const base = preferred ? preferred.slice(0, 17) : 'Guest';
    for (let attempt = 0; attempt < 10; attempt++) {
      const suffix = crypto.randomBytes(3).toString('hex');
      const candidate = `${base}_${suffix}`;
      if (!isTaken(candidate)) {
        return candidate;
      }
    }

    return `Guest_${crypto.randomBytes(6).toString('hex')}`;
  }
}
