import { create } from 'zustand';
import {
  calculateSpentStars,
  canUnlockTechNode,
  createDefaultSavePayload,
  MAP_LIST,
  MAPS,
  SAVE_SCHEMA_VERSION,
  type AudioSettings,
  type BattleEndedEvent,
  type GameplaySettings,
  type HeroId,
  type MapId,
  type RemoteConfigDTO,
  type SavePayload,
  type SubmitRunRequestDTO,
  type TechNodeId,
} from '@kingdom-bastion/shared';
import {
  createLocalPlayerId,
  getOrCreateDeviceId,
  haptics,
  mergeSavePayloads,
  syncManager,
} from '../platform';

export type BattleDifficulty = 'normal' | 'hard';

const INITIAL_FALLBACK_SAVE: SavePayload = createDefaultSavePayload({
  playerId: 'guest_boot',
  username: 'Commander',
  isGuest: true,
  deviceId: 'dev_boot',
});

interface ProfileStoreState {
  save: SavePayload;
  hydrated: boolean;
  selectedDifficulty: BattleDifficulty;
  remoteConfig: RemoteConfigDTO | null;

  hydrate: () => Promise<SavePayload>;
  setSaveFromRemote: (remoteSave: SavePayload) => Promise<void>;
  bindUserIdentity: (identity: { playerId: string; username: string; isGuest: boolean }) => Promise<void>;
  selectHero: (heroId: HeroId) => void;
  setDifficulty: (difficulty: BattleDifficulty) => void;
  unlockTechNode: (nodeId: TechNodeId) => boolean;
  resetTechTree: () => void;
  updateAudioSettings: (partial: Partial<AudioSettings>) => void;
  updateGameplaySettings: (partial: Partial<GameplaySettings>) => void;
  recordBattleResult: (
    result: BattleEndedEvent,
    runSummary?: SubmitRunRequestDTO,
  ) => Promise<void>;
  setRemoteConfig: (config: RemoteConfigDTO | null) => void;
  getAvailableStars: () => number;
  getSpentStars: () => number;
}

function recalculateTotalStars(save: SavePayload): number {
  let stars = 0;
  for (const mapDef of MAP_LIST) {
    if (!mapDef.isEndless) {
      stars += save.profile.mapProgress[mapDef.id]?.bestStars ?? 0;
    }
  }
  return stars;
}

function mutateAndPersist(
  set: (partial: Partial<ProfileStoreState>) => void,
  get: () => ProfileStoreState,
  mutator: (current: SavePayload) => SavePayload,
): SavePayload {
  const next = mutator(get().save);
  const stamped: SavePayload = {
    ...next,
    version: Math.max(next.version + 1, SAVE_SCHEMA_VERSION),
    updatedAt: new Date().toISOString(),
  };
  set({ save: stamped });
  void syncManager.saveAndSync(stamped, (merged) => {
    set({ save: merged });
  });
  return stamped;
}

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  save: INITIAL_FALLBACK_SAVE,
  hydrated: false,
  selectedDifficulty: 'normal',
  remoteConfig: null,

  hydrate: async () => {
    const deviceId = await getOrCreateDeviceId();
    const existing = await syncManager.loadLocalSave();
    const cachedConfig = await syncManager.loadCachedRemoteConfig();

    const save = existing
      ? { ...existing, deviceId: existing.deviceId || deviceId }
      : createDefaultSavePayload({
          playerId: createLocalPlayerId(),
          username: `Knight-${deviceId.slice(-4).toUpperCase()}`,
          isGuest: true,
          deviceId,
        });

    if (!existing) {
      await syncManager.persistLocalSave(save);
    }

    haptics.setEnabled(save.profile.gameplay.hapticsEnabled);
    set({ save, hydrated: true, remoteConfig: cachedConfig });
    return save;
  },

  setSaveFromRemote: async (remoteSave) => {
    const merged = mergeSavePayloads(get().save, remoteSave);
    haptics.setEnabled(merged.profile.gameplay.hapticsEnabled);
    set({ save: merged });
    await syncManager.persistLocalSave(merged);
  },

  bindUserIdentity: async ({ playerId, username, isGuest }) => {
    const current = get().save;
    const updated: SavePayload = {
      ...current,
      updatedAt: new Date().toISOString(),
      profile: {
        ...current.profile,
        playerId,
        username,
        isGuest,
      },
    };
    set({ save: updated });
    await syncManager.persistLocalSave(updated);
  },

  selectHero: (heroId) => {
    haptics.impactLight();
    mutateAndPersist(set, get, (current) => ({
      ...current,
      profile: {
        ...current.profile,
        selectedHeroId: heroId,
      },
    }));
  },

  setDifficulty: (difficulty) => {
    haptics.impactLight();
    set({ selectedDifficulty: difficulty });
  },

  unlockTechNode: (nodeId) => {
    const current = get().save;
    if (
      !canUnlockTechNode(
        nodeId,
        current.profile.unlockedTechNodes,
        current.profile.totalStarsEarned,
      )
    ) {
      return false;
    }

    haptics.impactMedium();
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        unlockedTechNodes: [...save.profile.unlockedTechNodes, nodeId],
      },
    }));
    return true;
  },

  resetTechTree: () => {
    if (get().save.profile.unlockedTechNodes.length === 0) return;
    haptics.impactMedium();
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        unlockedTechNodes: [],
      },
    }));
  },

  updateAudioSettings: (partial) => {
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        audio: {
          ...save.profile.audio,
          ...partial,
        },
      },
    }));
  },

  updateGameplaySettings: (partial) => {
    if (typeof partial.hapticsEnabled === 'boolean') {
      haptics.setEnabled(partial.hapticsEnabled);
    }
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        gameplay: {
          ...save.profile.gameplay,
          ...partial,
        },
      },
    }));
  },

  recordBattleResult: async (result, _runSummary) => {
    mutateAndPersist(set, get, (save) => {
      const mapId: MapId = result.mapId;
      const prevMap = save.profile.mapProgress[mapId] ?? {
        mapId,
        unlocked: true,
        completed: false,
        bestStars: 0 as const,
        bestScore: 0,
        bestWave: 0,
        bestLivesLeft: 0,
        playCount: 0,
      };

      const nextMapProgress = {
        ...save.profile.mapProgress,
        [mapId]: {
          ...prevMap,
          unlocked: true,
          completed: prevMap.completed || result.victory,
          bestStars: Math.max(prevMap.bestStars, result.stars) as 0 | 1 | 2 | 3,
          bestScore: Math.max(prevMap.bestScore, result.score),
          bestWave: Math.max(prevMap.bestWave, result.wavesCleared),
          bestLivesLeft: result.victory
            ? Math.max(prevMap.bestLivesLeft, result.livesRemaining)
            : prevMap.bestLivesLeft,
          playCount: prevMap.playCount + 1,
        },
      };

      // Unlock any downstream maps whose prerequisite was just completed
      if (result.victory) {
        for (const mapDef of MAP_LIST) {
          if (mapDef.unlockAfter === mapId) {
            const target = nextMapProgress[mapDef.id];
            if (target) {
              nextMapProgress[mapDef.id] = {
                ...target,
                unlocked: true,
              };
            }
          }
        }
      }

      // Grant hero progression XP based on battle performance
      const heroId = save.profile.selectedHeroId;
      const prevHero = save.profile.heroProgress[heroId];
      const earnedXp = Math.max(25, Math.round(result.enemiesDefeated * 3 + result.wavesCleared * 18));
      const newXp = (prevHero?.xp ?? 0) + earnedXp;
      const newLevel = Math.min(10, Math.max(prevHero?.level ?? 1, 1 + Math.floor(newXp / 250)));

      const updatedSave: SavePayload = {
        ...save,
        profile: {
          ...save.profile,
          totalEnemiesDefeated: save.profile.totalEnemiesDefeated + result.enemiesDefeated,
          totalGamesPlayed: save.profile.totalGamesPlayed + 1,
          mapProgress: nextMapProgress,
          heroProgress: {
            ...save.profile.heroProgress,
            [heroId]: {
              heroId,
              unlocked: true,
              level: newLevel,
              xp: newXp,
            },
          },
        },
      };

      updatedSave.profile.totalStarsEarned = Math.max(
        recalculateTotalStars(updatedSave),
        save.profile.totalStarsEarned,
      );

      // Ensure map_01 is always unlocked
      if (MAPS.map_01) {
        updatedSave.profile.mapProgress.map_01.unlocked = true;
      }

      return updatedSave;
    });
  },

  setRemoteConfig: (config) => {
    set({ remoteConfig: config });
  },

  getAvailableStars: () => {
    const { save } = get();
    const spent = calculateSpentStars(save.profile.unlockedTechNodes);
    return Math.max(0, save.profile.totalStarsEarned - spent);
  },

  getSpentStars: () => {
    return calculateSpentStars(get().save.profile.unlockedTechNodes);
  },
}));
