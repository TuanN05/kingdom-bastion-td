import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { RemoteConfigDTO } from '@kingdom-bastion/shared';

export type AppDatabase = Database.Database;

export const DEFAULT_REMOTE_CONFIG: RemoteConfigDTO = {
  configVersion: '1.0.0',
  maintenanceMode: false,
  minClientVersion: '1.0.0',
  dailyChallengeMapId: 'map_01',
  featureFlags: {
    endlessModeEnabled: true,
    cloudSyncEnabled: true,
    leaderboardEnabled: true,
  },
  balanceOverrides: {
    goldMultiplier: 1.0,
    enemyHpMultiplier: 1.0,
  },
};

export function createDatabase(dbPath: string): AppDatabase {
  if (dbPath !== ':memory:') {
    const resolvedPath = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(dbPath);

  // Enable WAL mode for concurrent reads/writes and enforce foreign key integrity
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  runMigrations(db);
  return db;
}

export function runMigrations(db: AppDatabase): void {
  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT,
        is_guest INTEGER NOT NULL DEFAULT 1,
        device_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_device_id
        ON users (device_id);

      CREATE INDEX IF NOT EXISTS idx_users_username_lower
        ON users (LOWER(username));

      CREATE TABLE IF NOT EXISTS saves (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        version INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS leaderboard_entries (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        map_id TEXT NOT NULL,
        difficulty TEXT NOT NULL DEFAULT 'normal',
        score INTEGER NOT NULL,
        stars INTEGER NOT NULL,
        waves_cleared INTEGER NOT NULL,
        hero_id TEXT NOT NULL,
        duration_seconds INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_leaderboard_map_score
        ON leaderboard_entries (map_id, score DESC);

      CREATE INDEX IF NOT EXISTS idx_leaderboard_map_diff_score
        ON leaderboard_entries (map_id, difficulty, score DESC);

      CREATE UNIQUE INDEX IF NOT EXISTS idx_leaderboard_user_map_diff
        ON leaderboard_entries (user_id, map_id, difficulty);

      CREATE TABLE IF NOT EXISTS remote_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version INTEGER NOT NULL,
        config_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO remote_config (id, version, config_json, updated_at)
       VALUES (1, ?, ?, ?)`,
    ).run(1, JSON.stringify(DEFAULT_REMOTE_CONFIG), nowIso);
  });

  migrate();
}

export function checkDatabaseHealth(db: AppDatabase): boolean {
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}
