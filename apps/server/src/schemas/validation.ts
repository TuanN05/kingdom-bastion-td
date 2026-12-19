import { z } from 'zod';
import type { HeroId, MapId, SavePayload, TechNodeId } from '@kingdom-bastion/shared';

export const MAP_IDS = [
  'map_01',
  'map_02',
  'map_03',
  'map_04',
  'map_05',
  'endless',
] as const satisfies readonly MapId[];

export const HERO_IDS = ['sir_roland', 'lyra'] as const satisfies readonly HeroId[];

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
export const heroIdSchema = z.enum(HERO_IDS);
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
});

export const savePayloadSchema: z.ZodType<SavePayload> = z.object({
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
      map_01: mapProgressSchema,
      map_02: mapProgressSchema,
      map_03: mapProgressSchema,
      map_04: mapProgressSchema,
      map_05: mapProgressSchema,
      endless: mapProgressSchema,
    }),
    heroProgress: z.object({
      sir_roland: heroProgressSchema,
      lyra: heroProgressSchema,
    }),
    audio: audioSettingsSchema,
    gameplay: gameplaySettingsSchema,
  }),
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
