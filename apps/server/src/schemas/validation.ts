import { z } from 'zod';
import {
  ALL_MAP_IDS,
  type AchievementId,
  type EnemyId,
  type GameMode,
  type HeroId,
  type MapId,
  type MapProgress,
  type RegionId,
  type SavePayload,
  type TechNodeId,
  type TowerBaseType,
} from '@kingdom-bastion/shared';

export const MAP_IDS = [
  'map_01',
  'map_01_b',
  'map_01_c',
  'map_02_a',
  'map_02',
  'map_02_c',
  'map_03_a',
  'map_03',
  'map_03_c',
  'map_04_a',
  'map_04',
  'map_04_c',
  'map_05_a',
  'map_05_b',
  'map_05',
  'endless',
] as const satisfies readonly MapId[];

export const REGION_IDS = [
  'region_01',
  'region_02',
  'region_03',
  'region_04',
  'region_05',
  'region_rift',
] as const satisfies readonly RegionId[];

export const HERO_IDS = ['sir_roland', 'lyra', 'ignis'] as const satisfies readonly HeroId[];

export const TOWER_BASE_TYPES = [
  'archer',
  'barracks',
  'mage',
  'artillery',
  'frost',
  'tesla',
  'alchemist',
  'sun',
] as const satisfies readonly TowerBaseType[];

export const ENEMY_IDS = [
  'goblin',
  'wolf',
  'orc_knight',
  'golem',
  'dark_acolyte',
  'wraith',
  'harpy',
  'wyvern',
  'shaman',
  'necromancer',
  'boss_warlord',
  'forest_troll',
  'goblin_sapper',
  'bog_stalker',
  'plague_toad',
  'frost_yeti',
  'ice_banshee',
  'magma_hound',
  'ember_brute',
  'obsidian_knight',
  'void_drake',
] as const satisfies readonly EnemyId[];

export const ACHIEVEMENT_IDS = [
  'first_victory',
  'flawless_defender',
  'shatter_master',
  'elemental_tactician',
  'boss_slayer',
  'heroic_champion',
  'iron_will',
  'endless_survivor',
  'unstoppable_streak',
  'grand_architect',
  'pyromancer_awakened',
  'landmark_strategist',
] as const satisfies readonly AchievementId[];

export const GAME_MODES = ['campaign', 'heroic', 'iron'] as const satisfies readonly GameMode[];

export const TECH_NODE_IDS = [
  'archer_t1',
  'archer_t2',
  'archer_t3',
  'barracks_t1',
  'barracks_t2',
  'barracks_t3',
  'mage_t1',
  'mage_t2',
  'mage_t3',
  'artillery_t1',
  'artillery_t2',
  'artillery_t3',
  'hero_spells_t1',
  'hero_spells_t2',
  'hero_spells_t3',
] as const satisfies readonly TechNodeId[];

export const mapIdSchema = z.enum(MAP_IDS);
export const regionIdSchema = z.enum(REGION_IDS);
export const heroIdSchema = z.enum(HERO_IDS);
export const towerBaseTypeSchema = z.enum(TOWER_BASE_TYPES);
export const enemyIdSchema = z.enum(ENEMY_IDS);
export const achievementIdSchema = z.enum(ACHIEVEMENT_IDS);
export const gameModeSchema = z.enum(GAME_MODES);
export const techNodeIdSchema = z.enum(TECH_NODE_IDS);
export const difficultySchema = z.enum(['normal', 'hard']);

export type Difficulty = z.infer<typeof difficultySchema>;

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, underscores, and hyphens');

export const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .max(128, 'Password must be at most 128 characters');

export const guestAuthSchema = z.object({
  deviceId: z.string().trim().min(3, 'deviceId must be at least 3 characters').max(128),
  preferredUsername: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
});

export const registerSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  deviceId: z.string().trim().min(3).max(128).optional(),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(64),
  password: z.string().min(1, 'Password is required').max(128),
});

const starRatingSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

const mapProgressSchema = z.object({
  mapId: mapIdSchema,
  unlocked: z.boolean(),
  completed: z.boolean(),
  bestStars: starRatingSchema,
  bestScore: z.number().int().min(0),
  bestWave: z.number().int().min(0),
  bestLivesLeft: z.number().int().min(0),
  playCount: z.number().int().min(0),
  heroicCleared: z.boolean().optional(),
  ironCleared: z.boolean().optional(),
});

const heroProgressSchema = z.object({
  heroId: heroIdSchema,
  unlocked: z.boolean(),
  level: z.number().int().min(1).max(10),
  xp: z.number().int().min(0),
});

const audioSettingsSchema = z.object({
  masterVolume: z.number().min(0).max(1),
  bgmVolume: z.number().min(0).max(1),
  sfxVolume: z.number().min(0).max(1),
  muted: z.boolean(),
});

const gameplaySettingsSchema = z.object({
  defaultSpeed: z.union([z.literal(1), z.literal(2)]),
  showDamageNumbers: z.boolean(),
  hapticsEnabled: z.boolean(),
  language: z.enum(['en', 'vi']).optional(),
});

const DEFAULT_IGNIS_PROGRESS = {
  heroId: 'ignis' as const,
  unlocked: false,
  level: 1,
  xp: 0,
};

function createDefaultMapProgress(mapId: MapId): MapProgress {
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

export const savePayloadSchema: z.ZodType<SavePayload, z.ZodTypeDef, unknown> = z
  .object({
    version: z.number().int().min(1),
    updatedAt: z.string().min(1),
    deviceId: z.string().trim().min(1).max(128),
    profile: z.object({
      playerId: z.string().min(1),
      username: z.string().min(1).max(64),
      isGuest: z.boolean(),
      selectedHeroId: heroIdSchema,
      totalStarsEarned: z.number().int().min(0),
      totalEnemiesDefeated: z.number().int().min(0),
      totalGamesPlayed: z.number().int().min(0),
      unlockedTechNodes: z.array(techNodeIdSchema),
      mapProgress: z.object({
        // Original 6 maps remain required
        map_01: mapProgressSchema,
        map_02: mapProgressSchema,
        map_03: mapProgressSchema,
        map_04: mapProgressSchema,
        map_05: mapProgressSchema,
        endless: mapProgressSchema,
        // 10 new companion region maps are optional on input for 100% backward compatibility with legacy 6-map payloads
        map_01_b: mapProgressSchema.optional(),
        map_01_c: mapProgressSchema.optional(),
        map_02_a: mapProgressSchema.optional(),
        map_02_c: mapProgressSchema.optional(),
        map_03_a: mapProgressSchema.optional(),
        map_03_c: mapProgressSchema.optional(),
        map_04_a: mapProgressSchema.optional(),
        map_04_c: mapProgressSchema.optional(),
        map_05_a: mapProgressSchema.optional(),
        map_05_b: mapProgressSchema.optional(),
      }),
      heroProgress: z.object({
        sir_roland: heroProgressSchema,
        lyra: heroProgressSchema,
        // Optional on input for 100% backward compatibility with pre-Package-B clients
        ignis: heroProgressSchema.optional(),
      }),
      audio: audioSettingsSchema,
      gameplay: gameplaySettingsSchema,
      selectedTowers: z.array(towerBaseTypeSchema).max(4).optional(),
      discoveredEnemies: z.array(enemyIdSchema).optional(),
      unlockedAchievements: z.array(achievementIdSchema).optional(),
      seenRegions: z.array(regionIdSchema).optional(),
      tutorialCompleted: z.boolean().optional(),
    }),
  })
  .transform((payload): SavePayload => {
    const rawMaps = payload.profile.mapProgress as Partial<Record<MapId, MapProgress>>;
    const fullMapProgress = {} as Record<MapId, MapProgress>;
    for (const mapId of ALL_MAP_IDS) {
      fullMapProgress[mapId] = rawMaps[mapId] ?? createDefaultMapProgress(mapId);
    }

    return {
      ...payload,
      profile: {
        ...payload.profile,
        mapProgress: fullMapProgress,
        heroProgress: {
          sir_roland: payload.profile.heroProgress.sir_roland,
          lyra: payload.profile.heroProgress.lyra,
          ignis: payload.profile.heroProgress.ignis ?? { ...DEFAULT_IGNIS_PROGRESS },
        },
      },
    };
  });

export const saveSyncRequestSchema = z.union([
  z.object({ save: savePayloadSchema }),
  savePayloadSchema.transform((save) => ({ save })),
]);

/**
 * Validates structural types of a leaderboard run submission.
 * Domain/anti-cheat bounds (negative values, impossible scores/gold/duration/waves)
 * are intentionally delegated to `validateSubmittedRun` from `@kingdom-bastion/shared`
 * so tampered runs return HTTP 422 with the canonical anti-cheat reason.
 */
export const submitRunRequestSchema = z.object({
  mapId: mapIdSchema,
  heroId: heroIdSchema,
  mode: gameModeSchema.optional(),
  victory: z.boolean(),
  wavesCleared: z.number(),
  livesRemaining: z.number(),
  score: z.number(),
  enemiesDefeated: z.number(),
  goldEarned: z.number(),
  towersBuilt: z.number(),
  durationSeconds: z.number(),
  clientVersion: z.string().trim().min(1).max(32),
  difficulty: difficultySchema.optional().default('normal'),
});

export const leaderboardParamsSchema = z.object({
  mapId: mapIdSchema,
});

export const leaderboardQuerySchema = z.object({
  difficulty: difficultySchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(50),
});
