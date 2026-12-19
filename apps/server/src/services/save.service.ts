import {
  canUnlockTechNode,
  createDefaultSavePayload,
  type HeroId,
  type MapId,
  type SavePayload,
  type SaveSyncResponseDTO,
  type TechNodeId,
} from '@kingdom-bastion/shared';
import type { AppDatabase } from '../db/database.js';
import type { AuthenticatedUser } from '../middleware/authGuard.js';
import { HERO_IDS, MAP_IDS } from '../schemas/validation.js';

interface SaveRow {
  user_id: string;
  version: number;
  payload_json: string;
  updated_at: string;
}

export interface SaveGetResult {
  save: SavePayload;
  version: number;
  updatedAt: string;
  isDefault: boolean;
}

export interface SavePutResult extends SaveSyncResponseDTO {
  conflict: boolean;
}

const CAMPAIGN_CHAIN: ReadonlyArray<[MapId, MapId]> = [
  ['map_01', 'map_02'],
  ['map_02', 'map_03'],
  ['map_03', 'map_04'],
  ['map_04', 'map_05'],
  ['map_05', 'endless'],
];

function parseIsoTimestamp(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeIdentity(save: SavePayload, user: AuthenticatedUser): SavePayload {
  return {
    ...save,
    profile: {
      ...save.profile,
      playerId: user.id,
      username: user.username,
      isGuest: user.isGuest,
    },
  };
}

/**
 * Safely merges a stale client save with the newer server save without ever losing
 * higher stars, higher wave progress, higher scores, unlocked maps, or hero XP/levels.
 */
export function mergeSavePayloads(
  serverSave: SavePayload,
  clientSave: SavePayload,
  user: AuthenticatedUser,
  nowIso: string,
  nextVersion: number,
): { merged: SavePayload; changedFromServer: boolean } {
  const serverTime = parseIsoTimestamp(serverSave.updatedAt);
  const clientTime = parseIsoTimestamp(clientSave.updatedAt);
  const clientIsNewerTimestamp = clientTime > serverTime;

  const mergedMapProgress = {} as SavePayload['profile']['mapProgress'];
  let totalMapStars = 0;

  for (const mapId of MAP_IDS) {
    const s = serverSave.profile.mapProgress[mapId];
    const c = clientSave.profile.mapProgress[mapId];

    const bestStars = Math.max(s.bestStars, c.bestStars) as 0 | 1 | 2 | 3;
    const completed = s.completed || c.completed;
    const unlocked = mapId === 'map_01' || s.unlocked || c.unlocked || completed;

    mergedMapProgress[mapId] = {
      mapId,
      unlocked,
      completed,
      bestStars,
      bestScore: Math.max(s.bestScore, c.bestScore),
      bestWave: Math.max(s.bestWave, c.bestWave),
      bestLivesLeft: Math.max(s.bestLivesLeft, c.bestLivesLeft),
      playCount: Math.max(s.playCount, c.playCount),
    };

    if (mapId !== 'endless') {
      totalMapStars += bestStars;
    }
  }

  // Ensure campaign unlock chain stays consistent after merge
  for (const [prereq, nextMap] of CAMPAIGN_CHAIN) {
    if (mergedMapProgress[prereq].completed) {
      mergedMapProgress[nextMap].unlocked = true;
    }
  }

  const mergedHeroProgress = {} as SavePayload['profile']['heroProgress'];
  for (const heroId of HERO_IDS) {
    const s = serverSave.profile.heroProgress[heroId];
    const c = clientSave.profile.heroProgress[heroId];

    let level = s.level;
    let xp = s.xp;
    if (c.level > s.level) {
      level = c.level;
      xp = c.xp;
    } else if (c.level === s.level) {
      xp = Math.max(s.xp, c.xp);
    }

    mergedHeroProgress[heroId] = {
      heroId: heroId as HeroId,
      unlocked: s.unlocked || c.unlocked,
      level,
      xp,
    };
  }

  const totalStarsEarned = Math.max(
    totalMapStars,
    serverSave.profile.totalStarsEarned,
    clientSave.profile.totalStarsEarned,
  );

  // Merge tech tree nodes: prioritize newer timestamp's loadout, then merge any valid additional nodes
  const primaryNodes = clientIsNewerTimestamp
    ? clientSave.profile.unlockedTechNodes
    : serverSave.profile.unlockedTechNodes;
  const secondaryNodes = clientIsNewerTimestamp
    ? serverSave.profile.unlockedTechNodes
    : clientSave.profile.unlockedTechNodes;

  const mergedTechNodes: TechNodeId[] = [];
  for (const nodeId of [...primaryNodes, ...secondaryNodes]) {
    if (mergedTechNodes.includes(nodeId)) continue;
    if (canUnlockTechNode(nodeId, mergedTechNodes, totalStarsEarned)) {
      mergedTechNodes.push(nodeId);
    }
  }

  const mergedProfile: SavePayload['profile'] = {
    playerId: user.id,
    username: user.username,
    isGuest: user.isGuest,
    selectedHeroId: clientIsNewerTimestamp
      ? clientSave.profile.selectedHeroId
      : serverSave.profile.selectedHeroId,
    totalStarsEarned,
    totalEnemiesDefeated: Math.max(
      serverSave.profile.totalEnemiesDefeated,
      clientSave.profile.totalEnemiesDefeated,
    ),
    totalGamesPlayed: Math.max(
      serverSave.profile.totalGamesPlayed,
      clientSave.profile.totalGamesPlayed,
    ),
    unlockedTechNodes: mergedTechNodes,
    mapProgress: mergedMapProgress,
    heroProgress: mergedHeroProgress,
    audio: clientIsNewerTimestamp ? clientSave.profile.audio : serverSave.profile.audio,
    gameplay: clientIsNewerTimestamp ? clientSave.profile.gameplay : serverSave.profile.gameplay,
  };

  const normalizedServerProfile = normalizeIdentity(serverSave, user).profile;
  const changedFromServer =
    JSON.stringify(mergedProfile) !== JSON.stringify(normalizedServerProfile);

  const merged: SavePayload = {
    version: changedFromServer ? nextVersion : serverSave.version,
    updatedAt: changedFromServer ? nowIso : serverSave.updatedAt,
    deviceId: clientIsNewerTimestamp ? clientSave.deviceId : serverSave.deviceId,
    profile: mergedProfile,
  };

  return { merged, changedFromServer };
}

export class SaveService {
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  public getSave(user: AuthenticatedUser): SaveGetResult {
    const row = this.db
      .prepare(
        `SELECT user_id, version, payload_json, updated_at
         FROM saves
         WHERE user_id = ?`,
      )
      .get(user.id) as SaveRow | undefined;

    if (!row) {
      const defaultSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: user.isGuest,
        deviceId: user.deviceId ?? `device_${user.id.slice(0, 8)}`,
      });
      return {
        save: defaultSave,
        version: defaultSave.version,
        updatedAt: defaultSave.updatedAt,
        isDefault: true,
      };
    }

    const parsed = JSON.parse(row.payload_json) as SavePayload;
    const normalized: SavePayload = {
      ...normalizeIdentity(parsed, user),
      version: row.version,
      updatedAt: row.updated_at,
    };

    return {
      save: normalized,
      version: row.version,
      updatedAt: row.updated_at,
      isDefault: false,
    };
  }

  public putSave(user: AuthenticatedUser, incomingSave: SavePayload): SavePutResult {
    const nowIso = new Date().toISOString();

    const tx = this.db.transaction((): SavePutResult => {
      const existing = this.db
        .prepare(
          `SELECT user_id, version, payload_json, updated_at
           FROM saves
           WHERE user_id = ?`,
        )
        .get(user.id) as SaveRow | undefined;

      // Case 1: First cloud save for this user
      if (!existing) {
        const nextVersion = Math.max(1, incomingSave.version) + 1;
        const persisted: SavePayload = {
          ...normalizeIdentity(incomingSave, user),
          version: nextVersion,
          updatedAt: nowIso,
        };

        this.db
          .prepare(
            `INSERT INTO saves (user_id, version, payload_json, updated_at)
             VALUES (?, ?, ?, ?)`,
          )
          .run(user.id, nextVersion, JSON.stringify(persisted), nowIso);

        return {
          status: 'accepted',
          conflict: false,
          save: persisted,
          syncedAt: nowIso,
        };
      }

      const serverSave: SavePayload = {
        ...normalizeIdentity(JSON.parse(existing.payload_json) as SavePayload, user),
        version: existing.version,
        updatedAt: existing.updated_at,
      };

      // Case 2: Optimistic locking conflict — client submitted a stale version
      if (incomingSave.version < existing.version) {
        const nextVersion = existing.version + 1;
        const { merged, changedFromServer } = mergeSavePayloads(
          serverSave,
          incomingSave,
          user,
          nowIso,
          nextVersion,
        );

        if (changedFromServer) {
          this.db
            .prepare(
              `UPDATE saves
               SET version = ?, payload_json = ?, updated_at = ?
               WHERE user_id = ?`,
            )
            .run(nextVersion, JSON.stringify(merged), nowIso, user.id);

          return {
            status: 'merged',
            conflict: true,
            save: merged,
            syncedAt: nowIso,
          };
        }

        return {
          status: 'server_newer',
          conflict: true,
          save: serverSave,
          syncedAt: nowIso,
        };
      }

      // Case 3: Client is up-to-date (incomingSave.version >= existing.version)
      const nextVersion = Math.max(existing.version, incomingSave.version) + 1;
      const persisted: SavePayload = {
        ...normalizeIdentity(incomingSave, user),
        version: nextVersion,
        updatedAt: nowIso,
      };

      this.db
        .prepare(
          `UPDATE saves
           SET version = ?, payload_json = ?, updated_at = ?
           WHERE user_id = ?`,
        )
        .run(nextVersion, JSON.stringify(persisted), nowIso, user.id);

      return {
        status: 'accepted',
        conflict: false,
        save: persisted,
        syncedAt: nowIso,
      };
    });

    return tx();
  }
}
