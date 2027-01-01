import { create } from 'zustand';
import {
  calculateSpentStars,
  calculateTotalEarnedStars,
  canUnlockTechNode,
  createDefaultSavePayload,
  isHeroUnlocked,
  MAP_LIST,
  MAPS,
  normalizeTowerLoadout,
  SAVE_SCHEMA_VERSION,
  type AchievementId,
  type AudioSettings,
  type BattleEndedEvent,
  type EnemyId,
  type GameMode,
  type GameplaySettings,
  type HeroId,
  type LanguageCode,
  type MapId,
  type RegionId,
  type RemoteConfigDTO,
  type SavePayload,
  type SubmitRunRequestDTO,
  type TechNodeId,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import type { BattleAchievementStats } from '../game/engine';
import { setCurrentLanguage } from '../i18n';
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

function syncDocumentLanguage(language: LanguageCode): void {
  const normalized: LanguageCode = language === 'vi' ? 'vi' : 'en';
  setCurrentLanguage(normalized);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
  }
}

function normalizeSave(raw: SavePayload): SavePayload {
  const mapProgress = { ...raw.profile.mapProgress };
  for (const mapDef of MAP_LIST) {
    const existing = mapProgress[mapDef.id];
    mapProgress[mapDef.id] = {
      mapId: mapDef.id,
      unlocked: Boolean(existing?.unlocked || mapDef.id === 'map_01' || mapDef.isEndless),
      completed: existing?.completed ?? false,
      bestStars: existing?.bestStars ?? 0,
      bestScore: existing?.bestScore ?? 0,
      bestWave: existing?.bestWave ?? 0,
      bestLivesLeft: existing?.bestLivesLeft ?? 0,
      playCount: existing?.playCount ?? 0,
      heroicCleared: existing?.heroicCleared ?? false,
      ironCleared: existing?.ironCleared ?? false,
    };
  }

  // Propagate sequential campaign unlock chain across all 16 maps
  for (const mapDef of MAP_LIST) {
    if (mapDef.unlockAfter && mapProgress[mapDef.unlockAfter]?.completed) {
      mapProgress[mapDef.id].unlocked = true;
    }
  }

  const discoveredEnemies = raw.profile.discoveredEnemies ?? [];
  const unlockedAchievements = raw.profile.unlockedAchievements ?? [];
  const seenRegions = Array.from(new Set<RegionId>(raw.profile.seenRegions ?? []));
  const totalStarsEarned = Math.max(
    calculateTotalEarnedStars({ mapProgress, unlockedAchievements }),
    raw.profile.totalStarsEarned ?? 0,
  );

  const heroProgress = {
    sir_roland: raw.profile.heroProgress?.sir_roland ?? {
      heroId: 'sir_roland' as const,
      unlocked: true,
      level: 1,
      xp: 0,
    },
    lyra: raw.profile.heroProgress?.lyra ?? {
      heroId: 'lyra' as const,
      unlocked: true,
      level: 1,
      xp: 0,
    },
    ignis: raw.profile.heroProgress?.ignis ?? {
      heroId: 'ignis' as const,
      unlocked: isHeroUnlocked('ignis', totalStarsEarned),
      level: 1,
      xp: 0,
    },
  };
  heroProgress.ignis.unlocked =
    heroProgress.ignis.unlocked || isHeroUnlocked('ignis', totalStarsEarned);

  return {
    ...raw,
    profile: {
      ...raw.profile,
      totalStarsEarned,
      selectedTowers: normalizeTowerLoadout(raw.profile.selectedTowers),
      mapProgress,
      heroProgress,
      discoveredEnemies,
      unlockedAchievements,
      seenRegions,
      tutorialCompleted: Boolean(raw.profile.tutorialCompleted),
      gameplay: {
        ...raw.profile.gameplay,
        language: raw.profile.gameplay?.language === 'vi' ? 'vi' : 'en',
      },
    },
  };
}

interface ProfileStoreState {
  save: SavePayload;
  hydrated: boolean;
  selectedDifficulty: BattleDifficulty;
  selectedGameMode: GameMode;
  remoteConfig: RemoteConfigDTO | null;
  achievementToastQueue: AchievementId[];

  hydrate: () => Promise<SavePayload>;
  setSaveFromRemote: (remoteSave: SavePayload) => Promise<void>;
  bindUserIdentity: (identity: { playerId: string; username: string; isGuest: boolean }) => Promise<void>;
  selectHero: (heroId: HeroId) => void;
  setSelectedTowers: (towers: TowerBaseType[]) => void;
  setDifficulty: (difficulty: BattleDifficulty) => void;
  setGameMode: (mode: GameMode) => void;
  unlockTechNode: (nodeId: TechNodeId) => boolean;
  resetTechTree: () => void;
  updateAudioSettings: (partial: Partial<AudioSettings>) => void;
  updateGameplaySettings: (partial: Partial<GameplaySettings>) => void;
  setLanguage: (language: LanguageCode) => void;
  recordDiscoveredEnemy: (enemyId: EnemyId) => void;
  markRegionSeen: (regionId: RegionId) => void;
  completeTutorial: () => void;
  dismissAchievementToast: () => void;
  recordBattleResult: (
    result: BattleEndedEvent,
    runSummary?: SubmitRunRequestDTO,
    achievementStats?: BattleAchievementStats,
    mode?: GameMode,
  ) => Promise<AchievementId[]>;
  setRemoteConfig: (config: RemoteConfigDTO | null) => void;
  getAvailableStars: () => number;
  getSpentStars: () => number;
}

function mutateAndPersist(
  set: (partial: Partial<ProfileStoreState>) => void,
  get: () => ProfileStoreState,
  mutator: (current: SavePayload) => SavePayload,
): SavePayload {
  const next = normalizeSave(mutator(get().save));
  const stamped: SavePayload = {
    ...next,
    version: Math.max(next.version + 1, SAVE_SCHEMA_VERSION),
    updatedAt: new Date().toISOString(),
  };
  set({ save: stamped });
  void syncManager.saveAndSync(stamped, (merged) => {
    set({ save: normalizeSave(merged) });
  });
  return stamped;
}

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  save: INITIAL_FALLBACK_SAVE,
  hydrated: false,
  selectedDifficulty: 'normal',
  selectedGameMode: 'campaign',
  remoteConfig: null,
  achievementToastQueue: [],

  hydrate: async () => {
    const deviceId = await getOrCreateDeviceId();
    const existing = await syncManager.loadLocalSave();
    const cachedConfig = await syncManager.loadCachedRemoteConfig();

    const save = normalizeSave(
      existing
        ? { ...existing, deviceId: existing.deviceId || deviceId }
        : createDefaultSavePayload({
            playerId: createLocalPlayerId(),
            username: `Knight-${deviceId.slice(-4).toUpperCase()}`,
            isGuest: true,
            deviceId,
          }),
    );

    if (!existing) {
      await syncManager.persistLocalSave(save);
    }

    haptics.setEnabled(save.profile.gameplay.hapticsEnabled);
    syncDocumentLanguage(save.profile.gameplay.language ?? 'en');
    set({ save, hydrated: true, remoteConfig: cachedConfig });
    return save;
  },

  setSaveFromRemote: async (remoteSave) => {
    const merged = normalizeSave(mergeSavePayloads(get().save, remoteSave));
    haptics.setEnabled(merged.profile.gameplay.hapticsEnabled);
    syncDocumentLanguage(merged.profile.gameplay.language ?? 'en');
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
    const current = get().save;
    if (!isHeroUnlocked(heroId, current.profile.totalStarsEarned)) {
      haptics.notifyWarning();
      return;
    }
    haptics.impactLight();
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        selectedHeroId: heroId,
      },
    }));
  },

  setSelectedTowers: (towers) => {
    const normalized = normalizeTowerLoadout(towers);
    haptics.impactMedium();
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        selectedTowers: normalized,
      },
    }));
  },

  setDifficulty: (difficulty) => {
    haptics.impactLight();
    set({ selectedDifficulty: difficulty });
  },

  setGameMode: (mode) => {
    haptics.impactLight();
    set({ selectedGameMode: mode });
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
    if (partial.language) {
      syncDocumentLanguage(partial.language);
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

  setLanguage: (language) => {
    haptics.impactLight();
    syncDocumentLanguage(language);
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        gameplay: {
          ...save.profile.gameplay,
          language,
        },
      },
    }));
  },

  recordDiscoveredEnemy: (enemyId) => {
    const existing = get().save.profile.discoveredEnemies ?? [];
    if (existing.includes(enemyId)) return;
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        discoveredEnemies: Array.from(
          new Set<EnemyId>([...(save.profile.discoveredEnemies ?? []), enemyId]),
        ),
      },
    }));
  },

  markRegionSeen: (regionId) => {
    const existing = get().save.profile.seenRegions ?? [];
    if (existing.includes(regionId)) return;
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        seenRegions: Array.from(new Set<RegionId>([...(save.profile.seenRegions ?? []), regionId])),
      },
    }));
  },

  completeTutorial: () => {
    if (get().save.profile.tutorialCompleted) return;
    mutateAndPersist(set, get, (save) => ({
      ...save,
      profile: {
        ...save.profile,
        tutorialCompleted: true,
      },
    }));
  },

  dismissAchievementToast: () => {
    set((state) => ({
      achievementToastQueue: state.achievementToastQueue.slice(1),
    }));
  },

  recordBattleResult: async (result, runSummary, achievementStats, explicitMode) => {
    const newlyUnlocked: AchievementId[] = [];
    const mode: GameMode = explicitMode ?? runSummary?.mode ?? get().selectedGameMode ?? 'campaign';

    mutateAndPersist(set, get, (save) => {
      const mapId: MapId = result.mapId;
      const mapDef = MAPS[mapId];
      const prevMap = save.profile.mapProgress[mapId] ?? {
        mapId,
        unlocked: true,
        completed: false,
        bestStars: 0 as const,
        bestScore: 0,
        bestWave: 0,
        bestLivesLeft: 0,
        playCount: 0,
        heroicCleared: false,
        ironCleared: false,
      };

      const nextMapProgress = {
        ...save.profile.mapProgress,
        [mapId]: {
          ...prevMap,
          unlocked: true,
          completed: prevMap.completed || result.victory,
          bestStars:
            mode === 'campaign'
              ? (Math.max(prevMap.bestStars, result.stars) as 0 | 1 | 2 | 3)
              : prevMap.bestStars,
          bestScore: Math.max(prevMap.bestScore, result.score),
          bestWave: Math.max(prevMap.bestWave, result.wavesCleared),
          bestLivesLeft: result.victory
            ? Math.max(prevMap.bestLivesLeft, result.livesRemaining)
            : prevMap.bestLivesLeft,
          playCount: prevMap.playCount + 1,
          heroicCleared: Boolean(prevMap.heroicCleared || (result.victory && mode === 'heroic')),
          ironCleared: Boolean(prevMap.ironCleared || (result.victory && mode === 'iron')),
        },
      };

      // Unlock any downstream maps whose prerequisite was just completed
      if (result.victory) {
        for (const candidate of MAP_LIST) {
          if (candidate.unlockAfter === mapId) {
            const target = nextMapProgress[candidate.id];
            if (target) {
              nextMapProgress[candidate.id] = {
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

      // Merge discovered enemies
      const discoveredEnemies = Array.from(
        new Set<EnemyId>([
          ...(save.profile.discoveredEnemies ?? []),
          ...(achievementStats?.discoveredEnemies ?? []),
        ]),
      );

      // Evaluate all 12 achievements
      const achievementSet = new Set<AchievementId>(save.profile.unlockedAchievements ?? []);
      const grantAchievement = (id: AchievementId, condition: boolean) => {
        if (condition && !achievementSet.has(id)) {
          achievementSet.add(id);
          newlyUnlocked.push(id);
        }
      };

      const synergyCounts = achievementStats?.synergyCounts;
      const distinctSynergies = synergyCounts
        ? Object.values(synergyCounts).filter((count) => count > 0).length
        : 0;

      grantAchievement('first_victory', result.victory && !mapDef.isEndless);
      grantAchievement(
        'flawless_defender',
        result.victory &&
          !mapDef.isEndless &&
          mode === 'campaign' &&
          result.livesRemaining >= mapDef.startingLives,
      );
      grantAchievement('shatter_master', (synergyCounts?.shatter ?? 0) >= 10);
      grantAchievement('elemental_tactician', distinctSynergies >= 3);
      grantAchievement(
        'boss_slayer',
        Boolean(achievementStats?.bossKilled) || (result.victory && mapId === 'map_05'),
      );
      grantAchievement('heroic_champion', result.victory && mode === 'heroic');
      grantAchievement('iron_will', result.victory && mode === 'iron');
      grantAchievement('endless_survivor', mapId === 'endless' && result.wavesCleared >= 15);
      grantAchievement('unstoppable_streak', (achievementStats?.maxKillStreak ?? 0) >= 10);
      grantAchievement('grand_architect', (achievementStats?.t4TowersBuilt ?? 0) >= 4);
      grantAchievement(
        'landmark_strategist',
        (achievementStats?.landmarkActivations ?? 0) >= 3,
      );

      // Compute provisional stars to check Ignis unlock (6★) -> pyromancer_awakened
      const provisionalStars = Math.max(
        calculateTotalEarnedStars({
          mapProgress: nextMapProgress,
          unlockedAchievements: Array.from(achievementSet),
        }),
        save.profile.totalStarsEarned,
      );
      grantAchievement('pyromancer_awakened', provisionalStars >= 6);

      const finalAchievements = Array.from(achievementSet);
      const totalStarsEarned = Math.max(
        calculateTotalEarnedStars({
          mapProgress: nextMapProgress,
          unlockedAchievements: finalAchievements,
        }),
        save.profile.totalStarsEarned,
      );

      const updatedHeroProgress = {
        ...save.profile.heroProgress,
        [heroId]: {
          heroId,
          unlocked: true,
          level: newLevel,
          xp: newXp,
        },
      };
      if (updatedHeroProgress.ignis && isHeroUnlocked('ignis', totalStarsEarned)) {
        updatedHeroProgress.ignis = {
          ...updatedHeroProgress.ignis,
          unlocked: true,
        };
      }

      const updatedSave: SavePayload = {
        ...save,
        profile: {
          ...save.profile,
          totalStarsEarned,
          totalEnemiesDefeated: save.profile.totalEnemiesDefeated + result.enemiesDefeated,
          totalGamesPlayed: save.profile.totalGamesPlayed + 1,
          mapProgress: nextMapProgress,
          heroProgress: updatedHeroProgress,
          discoveredEnemies,
          unlockedAchievements: finalAchievements,
        },
      };

      if (MAPS.map_01) {
        updatedSave.profile.mapProgress.map_01.unlocked = true;
      }

      return updatedSave;
    });

    if (newlyUnlocked.length > 0) {
      haptics.notifySuccess();
      set((state) => ({
        achievementToastQueue: [...state.achievementToastQueue, ...newlyUnlocked],
      }));
    }

    return newlyUnlocked;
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
