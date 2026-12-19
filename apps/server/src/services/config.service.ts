import type { RemoteConfigDTO } from '@kingdom-bastion/shared';
import { DEFAULT_REMOTE_CONFIG, type AppDatabase } from '../db/database.js';

interface RemoteConfigRow {
  id: number;
  version: number;
  config_json: string;
  updated_at: string;
}

export interface RemoteConfigResponse extends RemoteConfigDTO {
  config: RemoteConfigDTO;
  version: number;
  updatedAt: string;
}

export class ConfigService {
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  public getRemoteConfig(): RemoteConfigResponse {
    const row = this.db
      .prepare(
        `SELECT id, version, config_json, updated_at
         FROM remote_config
         WHERE id = 1`,
      )
      .get() as RemoteConfigRow | undefined;

    if (!row) {
      const nowIso = new Date().toISOString();
      return {
        ...DEFAULT_REMOTE_CONFIG,
        config: DEFAULT_REMOTE_CONFIG,
        version: 1,
        updatedAt: nowIso,
      };
    }

    const parsed = JSON.parse(row.config_json) as RemoteConfigDTO;
    return {
      ...parsed,
      config: parsed,
      version: row.version,
      updatedAt: row.updated_at,
    };
  }
}
