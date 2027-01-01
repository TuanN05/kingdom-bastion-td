import {
  ALL_MAP_IDS,
  MAPS,
  calculateTotalEarnedStars,
  canUnlockTechNode,
  createDefaultSavePayload,
  isHeroUnlocked,
  normalizeTowerLoadout,
  type AchievementId,
  type EnemyId,
  type HeroId,
  type HeroProgress,
  type MapId,
  type MapProgress,
  type RegionId,
  type SavePayload,
  type SaveSyncResponseDTO,
  type TechNodeId,
} from '@kingdom-bastion/shared';
import type { AppDatabase } from '../db/database.js';
import type { AuthenticatedUser } from '../middleware/authGuard.js';
import { HERO_IDS } from '../schemas/validation.js';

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

function parseIsoTimestamp(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function uniqueOrdered<T>(first: readonly T[] | undefined, second?: readonly T[]): T[] {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const item of first ?? []) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  for (const item of second ?? []) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

function defaultHeroProgress(heroId: HeroId, totalStarsEarned: number): HeroProgress {
  return {
    heroId,
    unlocked: isHeroUnlocked(heroId, totalStarsEarned),
    level: 1,
    xp: 0,
  };
}

function defaultMapProgress(mapId: MapId): MapProgress {
  return {
    mapId,
    unlocked: mapId === 'map_01' || mapId === 'endless',
    completed: false,
    bestStars: 0,
    bestScore: 0,
    bestWave: 0,
    bestLivesLeft: 0,
    playCount: 0,
    heroicCleared: false,
    ironCleared: false,
  };
}

function applyUnlockChain(mapProgress: Record<MapId, MapProgress>): void {
  mapProgress.map_01.unlocked = true;
  mapProgress.endless.unlocked = true;
  for (const mapId of ALL_MAP_IDS) {
    const prereq = MAPS[mapId].unlockAfter;
    if (prereq && mapProgress[prereq]?.completed) {
      mapProgress[mapId].unlocked = true;
    }
  }
}

/**
 * Normalizes a SavePayload's user identity and backfills any optional expansion fields
 * (16-map mapProgress, `ignis`, `discoveredEnemies`, `unlockedAchievements`, `seenRegions`,
 * `tutorialCompleted`, `heroicCleared`, `ironCleared`) so legacy 6-map / 2-hero DB rows
 * upgrade seamlessly.
 */
function normalizeSavePayload(save: SavePayload, user: AuthenticatedUser): SavePayload {
  const rawMaps = save.profile.mapProgress as Partial<Record<MapId, MapProgress>>;
  const normalizedMapProgress = {} as SavePayload['profile']['mapProgress'];
  for (const mapId of ALL_MAP_IDS) {
    const mp = rawMaps[mapId];
    normalizedMapProgress[mapId] = mp
      ? {
          ...mp,
          mapId,
          unlocked: mapId === 'map_01' || mapId === 'endless' || mp.unlocked || mp.completed,
          heroicCleared: Boolean(mp.heroicCleared),
          ironCleared: Boolean(mp.ironCleared),
        }
      : defaultMapProgress(mapId);
  }
  applyUnlockChain(normalizedMapProgress);

  const discoveredEnemies = uniqueOrdered<EnemyId>(save.profile.discoveredEnemies);
  const unlockedAchievements = uniqueOrdered<AchievementId>(save.profile.unlockedAchievements);
  const seenRegions = uniqueOrdered<RegionId>(save.profile.seenRegions);

  const computedStars = calculateTotalEarnedStars({
    mapProgress: normalizedMapProgress,
    unlockedAchievements,
  });
  const totalStarsEarned = Math.max(save.profile.totalStarsEarned, computedStars);

  const normalizedHeroProgress = {} as SavePayload['profile']['heroProgress'];
  const rawHeroProgress = save.profile.heroProgress as Partial<Record<HeroId, HeroProgress>>;
  for (const heroId of HERO_IDS) {
    const existing = rawHeroProgress[heroId];
    normalizedHeroProgress[heroId] = existing
      ? {
          ...existing,
          heroId,
          unlocked: existing.unlocked || isHeroUnlocked(heroId, totalStarsEarned),
        }
      : defaultHeroProgress(heroId, totalStarsEarned);
  }

  const selectedTowers = normalizeTowerLoadout(save.profile.selectedTowers);

  return {
    ...save,
    profile: {
      ...save.profile,
      playerId: user.id,
      username: user.username,
      isGuest: user.isGuest,
      totalStarsEarned,
      mapProgress: normalizedMapProgress,
      heroProgress: normalizedHeroProgress,
      selectedTowers,
      discoveredEnemies,
      unlockedAchievements,
      seenRegions,
      tutorialCompleted: Boolean(save.profile.tutorialCompleted),
    },
  };
}

/**
 * Safely merges a stale client save with the newer server save without ever losing
 * higher stars, higher wave progress, higher scores, unlocked maps across all 16 stages,
 * hero XP/levels (incl. Ignis), Heroic/Iron clears, bestiary discoveries, achievements,
 * seen regions, language preference, or tutorial completion.
 */
export function mergeSavePayloads(
  rawServerSave: SavePayload,
  rawClientSave: SavePayload,
  user: AuthenticatedUser,
  nowIso: string,
  nextVersion: number,
): { merged: SavePayload; changedFromServer: boolean } {
  const serverSave = normalizeSavePayload(rawServerSave, user);
  const clientSave = normalizeSavePayload(rawClientSave, user);

  const serverTime = parseIsoTimestamp(serverSave.updatedAt);
  const clientTime = parseIsoTimestamp(clientSave.updatedAt);
  const clientIsNewerTimestamp = clientTime > serverTime;

  const mergedMapProgress = {} as SavePayload['profile']['mapProgress'];

  for (const mapId of ALL_MAP_IDS) {
    const s = serverSave.profile.mapProgress[mapId];
    const c = clientSave.profile.mapProgress[mapId];

    const bestStars = Math.max(s.bestStars, c.bestStars) as 0 | 1 | 2 | 3;
    const completed = s.completed || c.completed;
    const unlocked = mapId === 'map_01' || mapId === 'endless' || s.unlocked || c.unlocked || completed;

    mergedMapProgress[mapId] = {
      mapId,
      unlocked,
      completed,
      bestStars,
      bestScore: Math.max(s.bestScore, c.bestScore),
      bestWave: Math.max(s.bestWave, c.bestWave),
      bestLivesLeft: Math.max(s.bestLivesLeft, c.bestLivesLeft),
      playCount: Math.max(s.playCount, c.playCount),
      heroicCleared: Boolean(s.heroicCleared || c.heroicCleared),
      ironCleared: Boolean(s.ironCleared || c.ironCleared),
    };
  }

  // Ensure campaign unlock chain stays consistent across all 16 maps after merge
  applyUnlockChain(mergedMapProgress);

  const mergedDiscoveredEnemies = uniqueOrdered<EnemyId>(
    serverSave.profile.discoveredEnemies,
    clientSave.profile.discoveredEnemies,
  );

  const mergedUnlockedAchievements = uniqueOrdered<AchievementId>(
    serverSave.profile.unlockedAchievements,
    clientSave.profile.unlockedAchievements,
  );

  const mergedSeenRegions = uniqueOrdered<RegionId>(
    serverSave.profile.seenRegions,
    clientSave.profile.seenRegions,
  );

  const computedStars = calculateTotalEarnedStars({
    mapProgress: mergedMapProgress,
    unlockedAchievements: mergedUnlockedAchievements,
  });

  const totalStarsEarned = Math.max(
    computedStars,
    serverSave.profile.totalStarsEarned,
    clientSave.profile.totalStarsEarned,
  );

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
      heroId,
      unlocked: s.unlocked || c.unlocked || isHeroUnlocked(heroId, totalStarsEarned),
      level,
      xp,
    };
  }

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

  const primaryGameplay = clientIsNewerTimestamp
    ? clientSave.profile.gameplay
    : serverSave.profile.gameplay;
  const secondaryGameplay = clientIsNewerTimestamp
    ? serverSave.profile.gameplay
    : clientSave.profile.gameplay;
  const mergedLanguage = primaryGameplay.language ?? secondaryGameplay.language;
  const mergedGameplay: SavePayload['profile']['gameplay'] = mergedLanguage
    ? { ...primaryGameplay, language: mergedLanguage }
    : primaryGameplay;

  const clientHasSelectedTowers =
    Array.isArray(rawClientSave.profile.selectedTowers) &&
    rawClientSave.profile.selectedTowers.length > 0;
  const serverHasSelectedTowers =
    Array.isArray(rawServerSave.profile.selectedTowers) &&
    rawServerSave.profile.selectedTowers.length > 0;

  const mergedSelectedTowers =
    clientIsNewerTimestamp && clientHasSelectedTowers
      ? normalizeTowerLoadout(rawClientSave.profile.selectedTowers)
      : serverHasSelectedTowers
        ? normalizeTowerLoadout(rawServerSave.profile.selectedTowers)
        : clientHasSelectedTowers
          ? normalizeTowerLoadout(rawClientSave.profile.selectedTowers)
          : normalizeTowerLoadout();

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
    gameplay: mergedGameplay,
    selectedTowers: mergedSelectedTowers,
    discoveredEnemies: mergedDiscoveredEnemies,
    unlockedAchievements: mergedUnlockedAchievements,
    seenRegions: mergedSeenRegions,
    tutorialCompleted: Boolean(
      serverSave.profile.tutorialCompleted || clientSave.profile.tutorialCompleted,
    ),
  };

  const changedFromServer =
    JSON.stringify(mergedProfile) !== JSON.stringify(serverSave.profile);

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
      ...normalizeSavePayload(parsed, user),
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
          ...normalizeSavePayload(incomingSave, user),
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
        ...normalizeSavePayload(JSON.parse(existing.payload_json) as SavePayload, user),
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
        ...normalizeSavePayload(incomingSave, user),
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
