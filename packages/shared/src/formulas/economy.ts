import { ACHIEVEMENTS } from '../data/achievements.data.js';
import { HEROES } from '../data/heroes.data.js';
import { MAPS } from '../data/maps/index.js';
import { SELL_REFUND_RATIO, TOWERS } from '../data/towers.data.js';
import { TECH_TREE } from '../data/techTree.data.js';
import type { HeroId } from '../types/hero.js';
import type { GameMode, MapId } from '../types/map.js';
import type { PlayerProfile, SavePayload } from '../types/save.js';
import type { TechEffectKey, TechNodeId } from '../types/techTree.js';
import type { TowerDefinition, TowerId } from '../types/tower.js';
import { getModeWaves } from './modes.js';

export const SAVE_SCHEMA_VERSION = 1;

export interface TechModifiers {
  archerRangePct: number;
  archerDamagePct: number;
  archerCritChanceAdd: number;
  barracksHpPct: number;
  barracksRespawnPct: number;
  barracksArmorAdd: number;
  mageDamagePct: number;
  mageAttackRatePct: number;
  mageCostDiscountPct: number;
  artillerySplashPct: number;
  artilleryDamagePct: number;
  artilleryBurnDpsAdd: number;
  heroHpDamagePct: number;
  spellCooldownPct: number;
  startingGoldAdd: number;
}

/**
 * Aggregates all unlocked tech tree node bonuses into a flat modifier object.
 */
export function computeTechModifiers(unlockedNodes: readonly TechNodeId[]): TechModifiers {
  const effectTotals: Partial<Record<TechEffectKey, number>> = {};
  const seen = new Set<TechNodeId>();

  for (const nodeId of unlockedNodes) {
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    const node = TECH_TREE[nodeId];
    if (!node) continue;
    effectTotals[node.effectKey] = (effectTotals[node.effectKey] ?? 0) + node.effectValue;
  }

  return {
    archerRangePct: effectTotals.archer_range_pct ?? 0,
    archerDamagePct: effectTotals.archer_damage_pct ?? 0,
    archerCritChanceAdd: effectTotals.archer_crit_chance_add ?? 0,
    barracksHpPct: effectTotals.barracks_hp_pct ?? 0,
    barracksRespawnPct: effectTotals.barracks_respawn_pct ?? 0,
    barracksArmorAdd: effectTotals.barracks_armor_add ?? 0,
    mageDamagePct: effectTotals.mage_damage_pct ?? 0,
    mageAttackRatePct: effectTotals.mage_attack_rate_pct ?? 0,
    mageCostDiscountPct: effectTotals.mage_cost_discount_pct ?? 0,
    artillerySplashPct: effectTotals.artillery_splash_pct ?? 0,
    artilleryDamagePct: effectTotals.artillery_damage_pct ?? 0,
    artilleryBurnDpsAdd: effectTotals.artillery_burn_dps_add ?? 0,
    heroHpDamagePct: effectTotals.hero_hp_damage_pct ?? 0,
    spellCooldownPct: effectTotals.spell_cooldown_pct ?? 0,
    startingGoldAdd: effectTotals.starting_gold_add ?? 0,
  };
}

/**
 * Returns the build or upgrade cost of a tower after tech tree discounts (e.g. Mage Guild Patronage).
 */
export function getEffectiveTowerCost(
  towerId: TowerId,
  unlockedNodes: readonly TechNodeId[] = [],
): number {
  const def = TOWERS[towerId];
  const mods = computeTechModifiers(unlockedNodes);
  if (def.baseType === 'mage' && mods.mageCostDiscountPct > 0) {
    return Math.round(def.cost * (1 - mods.mageCostDiscountPct));
  }
  return def.cost;
}

/**
 * Calculates total cumulative gold invested along the upgrade chain up to `towerId`.
 */
export function getTowerTotalInvestedCost(
  towerId: TowerId,
  unlockedNodes: readonly TechNodeId[] = [],
): number {
  let total = 0;
  let current: TowerId | null = towerId;
  const visited = new Set<TowerId>();

  while (current !== null) {
    if (visited.has(current)) break;
    visited.add(current);
    const def: TowerDefinition = TOWERS[current];
    total += getEffectiveTowerCost(current, unlockedNodes);
    current = def.parentId;
  }

  return total;
}

/**
 * Calculates 75% sell refund from total invested gold (rounded down to integer gold).
 */
export function calculateSellRefund(totalInvestedGold: number): number {
  if (totalInvestedGold <= 0) return 0;
  return Math.floor(totalInvestedGold * SELL_REFUND_RATIO);
}

/**
 * Calculates early wave call bonus gold proportional to remaining prep time.
 * Calling immediately grants 100% of `baseBonus`; calling right before auto-start grants at least 1 gold if time > 0.
 */
export function calculateEarlyCallBonus(
  baseBonus: number,
  remainingPrepSeconds: number,
  totalPrepSeconds: number,
): number {
  if (baseBonus <= 0 || remainingPrepSeconds <= 0 || totalPrepSeconds <= 0) {
    return 0;
  }
  const ratio = Math.min(1, Math.max(0, remainingPrepSeconds / totalPrepSeconds));
  return Math.max(1, Math.round(baseBonus * ratio));
}

/**
 * Calculates campaign star rating on victory:
 * - Defeat / 0 lives -> 0 stars
 * - 3 stars: >= 18 / 20 lives remaining (or >= 90% of maxLives)
 * - 2 stars: >= 10 / 20 lives remaining (or >= 50% of maxLives)
 * - 1 star:  >= 1 life remaining
 */
export function calculateStarRating(
  livesRemaining: number,
  maxLives = 20,
  victory = true,
): 0 | 1 | 2 | 3 {
  if (!victory || livesRemaining <= 0 || maxLives <= 0) {
    return 0;
  }
  if (maxLives === 20) {
    if (livesRemaining >= 18) return 3;
    if (livesRemaining >= 10) return 2;
    return 1;
  }
  const ratio = livesRemaining / maxLives;
  if (ratio >= 0.9) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

/**
 * Computes total stars spent on unlocked tech tree nodes.
 */
export function calculateSpentStars(unlockedNodes: readonly TechNodeId[]): number {
  const unique = new Set(unlockedNodes);
  let spent = 0;
  for (const id of unique) {
    const node = TECH_TREE[id];
    if (node) spent += node.starCost;
  }
  return spent;
}

/**
 * Checks if a tech node can be unlocked given currently unlocked nodes and available stars.
 */
export function canUnlockTechNode(
  nodeId: TechNodeId,
  unlockedNodes: readonly TechNodeId[],
  totalStarsEarned: number,
): boolean {
  const node = TECH_TREE[nodeId];
  if (!node) return false;
  if (unlockedNodes.includes(nodeId)) return false;
  if (node.requires !== null && !unlockedNodes.includes(node.requires)) return false;
  const available = totalStarsEarned - calculateSpentStars(unlockedNodes);
  return available >= node.starCost;
}

/**
 * Computes total earnable & spendable stars across campaign ratings (0..3 per map),
 * Heroic Challenge clears (+1 each), Iron Challenge clears (+1 each), and unlocked achievements (+1 each).
 */
export function calculateTotalEarnedStars(
  profile: Pick<PlayerProfile, 'mapProgress' | 'unlockedAchievements'>,
): number {
  let total = 0;

  for (const progress of Object.values(profile.mapProgress)) {
    if (!progress) continue;
    total += progress.bestStars ?? 0;
    if (progress.heroicCleared) total += 1;
    if (progress.ironCleared) total += 1;
  }

  const seenAchievements = new Set(profile.unlockedAchievements ?? []);
  for (const achId of seenAchievements) {
    const def = ACHIEVEMENTS[achId];
    if (def) {
      total += def.starReward;
    }
  }

  return total;
}

/**
 * Checks whether a hero is unlocked given the player's total earned stars.
 */
export function isHeroUnlocked(heroId: HeroId, totalStarsEarned: number): boolean {
  const def = HEROES[heroId];
  if (!def) return false;
  return totalStarsEarned >= (def.unlockStars ?? 0);
}

/**
 * Computes starting gold for a battle including game mode scaling and tech tree bonuses.
 */
export function getBattleStartingGold(
  mapId: MapId,
  unlockedNodes: readonly TechNodeId[] = [],
  mode: GameMode = 'campaign',
): number {
  const map = MAPS[mapId];
  const modeCfg = getModeWaves(map, mode);
  const mods = computeTechModifiers(unlockedNodes);
  return modeCfg.startingGold + mods.startingGoldAdd;
}

/**
 * Creates a clean default SavePayload for new players (guest or registered).
 */
export function createDefaultSavePayload(params: {
  playerId: string;
  username: string;
  isGuest: boolean;
  deviceId: string;
  nowIso?: string;
}): SavePayload {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const mapIds: MapId[] = ['map_01', 'map_02', 'map_03', 'map_04', 'map_05', 'endless'];

  const mapProgress = {} as SavePayload['profile']['mapProgress'];
  for (const mapId of mapIds) {
    mapProgress[mapId] = {
      mapId,
      unlocked: mapId === 'map_01',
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

  return {
    version: SAVE_SCHEMA_VERSION,
    updatedAt: nowIso,
    deviceId: params.deviceId,
    profile: {
      playerId: params.playerId,
      username: params.username,
      isGuest: params.isGuest,
      selectedHeroId: 'sir_roland',
      totalStarsEarned: 0,
      totalEnemiesDefeated: 0,
      totalGamesPlayed: 0,
      unlockedTechNodes: [],
      mapProgress,
      heroProgress: {
        sir_roland: { heroId: 'sir_roland', unlocked: true, level: 1, xp: 0 },
        lyra: { heroId: 'lyra', unlocked: true, level: 1, xp: 0 },
        ignis: { heroId: 'ignis', unlocked: false, level: 1, xp: 0 },
      },
      audio: {
        masterVolume: 0.85,
        bgmVolume: 0.65,
        sfxVolume: 0.9,
        muted: false,
      },
      gameplay: {
        defaultSpeed: 1,
        showDamageNumbers: true,
        hapticsEnabled: true,
        language: 'en',
      },
      discoveredEnemies: [],
      unlockedAchievements: [],
      tutorialCompleted: false,
    },
  };
}
