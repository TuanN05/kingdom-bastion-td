import {
  calculateSpentStars,
  calculateTotalEarnedStars,
  isHeroUnlocked,
  MAP_LIST,
  normalizeTowerLoadout,
  SAVE_SCHEMA_VERSION,
  type AchievementId,
  type EnemyId,
  type HeroId,
  type MapId,
  type RegionId,
  type RemoteConfigDTO,
  type SavePayload,
  type SubmitRunRequestDTO,
  type SubmitRunResponseDTO,
} from '@kingdom-bastion/shared';
import { apiClient, ApiRequestError } from './apiClient';
import { storage } from './storage';

const LOCAL_SAVE_KEY = 'player_save';
const PENDING_SAVE_KEY = 'pending_cloud_save';
const PENDING_RUNS_KEY = 'pending_leaderboard_runs';
const REMOTE_CONFIG_KEY = 'cached_remote_config';

export type SyncStatus = 'synced' | 'syncing' | 'pending' | 'offline';

export interface SyncStateSnapshot {
  status: SyncStatus;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncListener = (state: SyncStateSnapshot) => void;

/**
 * Deterministic conflict resolution between local and remote saves.
 * Never loses higher star counts, best scores, best waves, or unlocked maps.
 */
export function mergeSavePayloads(local: SavePayload, remote: SavePayload): SavePayload {
  const localTime = Date.parse(local.updatedAt) || 0;
  const remoteTime = Date.parse(remote.updatedAt) || 0;
  const primary = localTime >= remoteTime ? local : remote;
  const secondary = primary === local ? remote : local;

  const mergedMapProgress = { ...primary.profile.mapProgress };

  for (const mapDef of MAP_LIST) {
    const id: MapId = mapDef.id;
    const a = local.profile.mapProgress[id];
    const b = remote.profile.mapProgress[id];
    const bestStars = Math.max(a?.bestStars ?? 0, b?.bestStars ?? 0) as 0 | 1 | 2 | 3;
    const unlocked = Boolean(
      a?.unlocked || b?.unlocked || id === 'map_01' || mapDef.isEndless,
    );
    const completed = Boolean(a?.completed || b?.completed);

    mergedMapProgress[id] = {
      mapId: id,
      unlocked,
      completed,
      bestStars,
      bestScore: Math.max(a?.bestScore ?? 0, b?.bestScore ?? 0),
      bestWave: Math.max(a?.bestWave ?? 0, b?.bestWave ?? 0),
      bestLivesLeft: Math.max(a?.bestLivesLeft ?? 0, b?.bestLivesLeft ?? 0),
      playCount: Math.max(a?.playCount ?? 0, b?.playCount ?? 0),
      heroicCleared: Boolean(a?.heroicCleared || b?.heroicCleared),
      ironCleared: Boolean(a?.ironCleared || b?.ironCleared),
    };
  }

  // Ensure sequential campaign unlocks stay consistent with completed maps
  for (const mapDef of MAP_LIST) {
    if (mapDef.unlockAfter && mergedMapProgress[mapDef.unlockAfter]?.completed) {
      mergedMapProgress[mapDef.id].unlocked = true;
    }
  }

  const discoveredEnemies = Array.from(
    new Set<EnemyId>([
      ...(local.profile.discoveredEnemies ?? []),
      ...(remote.profile.discoveredEnemies ?? []),
    ]),
  );

  const unlockedAchievements = Array.from(
    new Set<AchievementId>([
      ...(local.profile.unlockedAchievements ?? []),
      ...(remote.profile.unlockedAchievements ?? []),
    ]),
  );

  const seenRegions = Array.from(
    new Set<RegionId>([
      ...(local.profile.seenRegions ?? []),
      ...(remote.profile.seenRegions ?? []),
    ]),
  );

  const recalculatedStars = calculateTotalEarnedStars({
    mapProgress: mergedMapProgress,
    unlockedAchievements,
  });

  const totalStarsEarned = Math.max(
    recalculatedStars,
    local.profile.totalStarsEarned,
    remote.profile.totalStarsEarned,
  );

  const heroIds: HeroId[] = ['sir_roland', 'lyra', 'ignis'];
  const mergedHeroProgress = { ...primary.profile.heroProgress };
  for (const heroId of heroIds) {
    const a = local.profile.heroProgress[heroId];
    const b = remote.profile.heroProgress[heroId];
    mergedHeroProgress[heroId] = {
      heroId,
      unlocked: Boolean(
        a?.unlocked || b?.unlocked || isHeroUnlocked(heroId, totalStarsEarned),
      ),
      level: Math.max(a?.level ?? 1, b?.level ?? 1),
      xp: Math.max(a?.xp ?? 0, b?.xp ?? 0),
    };
  }

  // Validate tech nodes against totalStarsEarned
  let unlockedTechNodes = [...primary.profile.unlockedTechNodes];
  if (calculateSpentStars(unlockedTechNodes) > totalStarsEarned) {
    unlockedTechNodes = [...secondary.profile.unlockedTechNodes];
    if (calculateSpentStars(unlockedTechNodes) > totalStarsEarned) {
      unlockedTechNodes = [];
    }
  }

  return {
    version: Math.max(local.version, remote.version, SAVE_SCHEMA_VERSION),
    updatedAt: new Date(Math.max(localTime, remoteTime, Date.now())).toISOString(),
    deviceId: local.deviceId || remote.deviceId,
    profile: {
      ...primary.profile,
      playerId: remote.profile.isGuest ? primary.profile.playerId : remote.profile.playerId,
      username: remote.profile.isGuest ? primary.profile.username : remote.profile.username,
      isGuest: local.profile.isGuest && remote.profile.isGuest,
      totalStarsEarned,
      totalEnemiesDefeated: Math.max(
        local.profile.totalEnemiesDefeated,
        remote.profile.totalEnemiesDefeated,
      ),
      totalGamesPlayed: Math.max(
        local.profile.totalGamesPlayed,
        remote.profile.totalGamesPlayed,
      ),
      unlockedTechNodes,
      selectedTowers: normalizeTowerLoadout(
        primary.profile.selectedTowers ?? secondary.profile.selectedTowers,
      ),
      mapProgress: mergedMapProgress,
      heroProgress: mergedHeroProgress,
      audio: primary.profile.audio,
      gameplay: {
        ...primary.profile.gameplay,
        language:
          primary.profile.gameplay.language ??
          secondary.profile.gameplay.language ??
          'en',
      },
      discoveredEnemies,
      unlockedAchievements,
      seenRegions,
      tutorialCompleted: Boolean(
        local.profile.tutorialCompleted || remote.profile.tutorialCompleted,
      ),
    },
  };
}

class SyncManager {
  private listeners = new Set<SyncListener>();
  private state: SyncStateSnapshot = {
    status: typeof navigator !== 'undefined' && navigator.onLine ? 'synced' : 'offline',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
  private flushing = false;
  private onlineHookAttached = false;

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): SyncStateSnapshot {
    return this.state;
  }

  private emit(partial: Partial<SyncStateSnapshot>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  attachNetworkListeners(): void {
    if (this.onlineHookAttached || typeof window === 'undefined') return;
    this.onlineHookAttached = true;

    window.addEventListener('online', () => {
      void this.flushQueue();
    });

    window.addEventListener('offline', () => {
      this.emit({ status: 'offline', lastError: 'Device offline' });
    });
  }

  async loadLocalSave(): Promise<SavePayload | null> {
    return storage.getJson<SavePayload>(LOCAL_SAVE_KEY);
  }

  async persistLocalSave(save: SavePayload): Promise<void> {
    await storage.setJson(LOCAL_SAVE_KEY, save);
  }

  async loadCachedRemoteConfig(): Promise<RemoteConfigDTO | null> {
    return storage.getJson<RemoteConfigDTO>(REMOTE_CONFIG_KEY);
  }

  async fetchRemoteConfig(): Promise<RemoteConfigDTO | null> {
    try {
      const config = await apiClient.getRemoteConfig();
      if (config) {
        await storage.setJson(REMOTE_CONFIG_KEY, config);
      }
      return config;
    } catch {
      return this.loadCachedRemoteConfig();
    }
  }

  async refreshPendingCount(): Promise<number> {
    const pendingSave = await storage.getJson<SavePayload>(PENDING_SAVE_KEY);
    const pendingRuns = (await storage.getJson<SubmitRunRequestDTO[]>(PENDING_RUNS_KEY)) ?? [];
    const count = (pendingSave ? 1 : 0) + pendingRuns.length;
    this.emit({
      pendingCount: count,
      status:
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'offline'
          : count > 0
            ? 'pending'
            : this.state.status === 'offline'
              ? 'offline'
              : 'synced',
    });
    return count;
  }

  /**
   * Always persists locally first, then attempts cloud upload or queues for retry.
   */
  async saveAndSync(
    save: SavePayload,
    onMerged?: (merged: SavePayload) => void,
  ): Promise<SavePayload> {
    await this.persistLocalSave(save);

    if (!apiClient.getToken() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      await storage.setJson(PENDING_SAVE_KEY, save);
      await this.refreshPendingCount();
      this.emit({ status: 'offline' });
      return save;
    }

    this.emit({ status: 'syncing', lastError: null });
    try {
      const response = await apiClient.putSave(save);
      const finalSave = response.conflict
        ? mergeSavePayloads(save, response.save)
        : response.save;

      await this.persistLocalSave(finalSave);
      await storage.removeItem(PENDING_SAVE_KEY);

      if (response.conflict && onMerged) {
        onMerged(finalSave);
      }

      const pendingRuns = (await storage.getJson<SubmitRunRequestDTO[]>(PENDING_RUNS_KEY)) ?? [];
      this.emit({
        status: pendingRuns.length > 0 ? 'pending' : 'synced',
        pendingCount: pendingRuns.length,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      return finalSave;
    } catch (err) {
      await storage.setJson(PENDING_SAVE_KEY, save);
      const count = await this.refreshPendingCount();
      const isOffline = err instanceof ApiRequestError ? err.isNetworkError : true;
      this.emit({
        status: isOffline ? 'offline' : 'pending',
        pendingCount: count,
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
      return save;
    }
  }

  /**
   * Pulls server save, merges cleanly with local save, and uploads merged result if local was ahead.
   */
  async pullAndMergeSave(localSave: SavePayload): Promise<SavePayload> {
    if (!apiClient.getToken()) {
      this.emit({ status: 'offline' });
      return localSave;
    }

    this.emit({ status: 'syncing', lastError: null });
    try {
      const remoteSave = await apiClient.getSave();
      if (!remoteSave) {
        return await this.saveAndSync(localSave);
      }

      const merged = mergeSavePayloads(localSave, remoteSave);
      await this.persistLocalSave(merged);

      // Push back if local contributed improvements
      const needsPush =
        merged.profile.totalStarsEarned > remoteSave.profile.totalStarsEarned ||
        merged.profile.totalGamesPlayed > remoteSave.profile.totalGamesPlayed ||
        Date.parse(localSave.updatedAt) > Date.parse(remoteSave.updatedAt);

      if (needsPush) {
        await apiClient.putSave(merged).catch(async () => {
          await storage.setJson(PENDING_SAVE_KEY, merged);
        });
      } else {
        await storage.removeItem(PENDING_SAVE_KEY);
      }

      const pendingCount = await this.refreshPendingCount();
      this.emit({
        status: pendingCount > 0 ? 'pending' : 'synced',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      return merged;
    } catch (err) {
      const isOffline = err instanceof ApiRequestError ? err.isNetworkError : true;
      this.emit({
        status: isOffline ? 'offline' : 'pending',
        lastError: err instanceof Error ? err.message : 'Unable to fetch cloud save',
      });
      return localSave;
    }
  }

  /**
   * Submits battle run to leaderboard immediately, or queues offline for automatic retry.
   */
  async submitRunOrQueue(run: SubmitRunRequestDTO): Promise<{
    submitted: boolean;
    queued: boolean;
    response: SubmitRunResponseDTO | null;
  }> {
    if (!apiClient.getToken() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      await this.enqueueRun(run);
      return { submitted: false, queued: true, response: null };
    }

    try {
      const response = await apiClient.submitRun(run);
      this.emit({
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      return { submitted: true, queued: false, response };
    } catch (err) {
      // Only queue on network/5xx errors; anti-cheat 422 should not retry forever
      if (err instanceof ApiRequestError && !err.isNetworkError && err.statusCode >= 400 && err.statusCode < 500) {
        return {
          submitted: false,
          queued: false,
          response: {
            accepted: false,
            reason: err.message,
            starsAwarded: 0,
          },
        };
      }
      await this.enqueueRun(run);
      this.emit({
        status: 'offline',
        lastError: err instanceof Error ? err.message : 'Queued run offline',
      });
      return { submitted: false, queued: true, response: null };
    }
  }

  private async enqueueRun(run: SubmitRunRequestDTO): Promise<void> {
    const queue = (await storage.getJson<SubmitRunRequestDTO[]>(PENDING_RUNS_KEY)) ?? [];
    // Cap offline queue to 25 most recent runs
    const updated = [...queue, run].slice(-25);
    await storage.setJson(PENDING_RUNS_KEY, updated);
    await this.refreshPendingCount();
  }

  /**
   * Flushes any pending cloud save and queued leaderboard runs.
   */
  async flushQueue(onMerged?: (merged: SavePayload) => void): Promise<boolean> {
    if (this.flushing) return false;
    if (!apiClient.getToken()) {
      this.emit({ status: 'offline' });
      return false;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.emit({ status: 'offline' });
      return false;
    }

    this.flushing = true;
    this.emit({ status: 'syncing', lastError: null });

    try {
      const pendingSave = await storage.getJson<SavePayload>(PENDING_SAVE_KEY);
      if (pendingSave) {
        const res = await apiClient.putSave(pendingSave);
        const finalSave = res.conflict
          ? mergeSavePayloads(pendingSave, res.save)
          : res.save;
        await this.persistLocalSave(finalSave);
        await storage.removeItem(PENDING_SAVE_KEY);
        if (res.conflict && onMerged) {
          onMerged(finalSave);
        }
      }

      const pendingRuns = (await storage.getJson<SubmitRunRequestDTO[]>(PENDING_RUNS_KEY)) ?? [];
      if (pendingRuns.length > 0) {
        const remaining: SubmitRunRequestDTO[] = [];
        for (let i = 0; i < pendingRuns.length; i++) {
          const run = pendingRuns[i];
          try {
            await apiClient.submitRun(run);
          } catch (err) {
            if (err instanceof ApiRequestError && !err.isNetworkError && err.statusCode >= 400 && err.statusCode < 500) {
              // Drop invalid/rejected payload so it doesn't poison queue
              continue;
            }
            remaining.push(...pendingRuns.slice(i));
            throw err;
          }
        }
        if (remaining.length > 0) {
          await storage.setJson(PENDING_RUNS_KEY, remaining);
        } else {
          await storage.removeItem(PENDING_RUNS_KEY);
        }
      }

      const count = await this.refreshPendingCount();
      this.emit({
        status: count > 0 ? 'pending' : 'synced',
        pendingCount: count,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      return true;
    } catch (err) {
      const isOffline = err instanceof ApiRequestError ? err.isNetworkError : true;
      await this.refreshPendingCount();
      this.emit({
        status: isOffline ? 'offline' : 'pending',
        lastError: err instanceof Error ? err.message : 'Unable to sync',
      });
      return false;
    } finally {
      this.flushing = false;
    }
  }
}

export const syncManager = new SyncManager();
