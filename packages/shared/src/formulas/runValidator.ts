import { ENEMIES } from '../data/enemies.data.js';
import { HEROES } from '../data/heroes.data.js';
import { MAPS, generateEndlessWave } from '../data/maps/index.js';
import type { SubmitRunRequestDTO } from '../types/api.js';
import type { GameMode } from '../types/map.js';
import { calculateStarRating } from './economy.js';
import { getModeWaves } from './modes.js';

export interface RunValidationResult {
  valid: boolean;
  reason?: string;
  starsAwarded: 0 | 1 | 2 | 3;
}

const VALID_MODES: ReadonlySet<GameMode> = new Set(['campaign', 'heroic', 'iron']);

/**
 * Deterministic server-side / shared sanity validator for submitted battle results.
 * Supports Campaign, Heroic Challenge, Iron Challenge, and Endless modes.
 * Rejects tampered scores, impossible wave counts, invalid lives, negative durations,
 * and excessive gold/kill claims while allowing generous headroom for necromancer summons,
 * kill-streak gold bonuses, and shadow guild plunder.
 */
export function validateSubmittedRun(run: SubmitRunRequestDTO): RunValidationResult {
  const map = MAPS[run.mapId];
  if (!map) {
    return { valid: false, reason: 'Unknown mapId', starsAwarded: 0 };
  }

  if (!HEROES[run.heroId]) {
    return { valid: false, reason: 'Unknown heroId', starsAwarded: 0 };
  }

  const mode: GameMode = run.mode ?? 'campaign';
  if (!VALID_MODES.has(mode)) {
    return { valid: false, reason: 'Invalid game mode', starsAwarded: 0 };
  }

  if (
    !Number.isFinite(run.score) ||
    !Number.isFinite(run.wavesCleared) ||
    !Number.isFinite(run.livesRemaining) ||
    !Number.isFinite(run.enemiesDefeated) ||
    !Number.isFinite(run.goldEarned) ||
    !Number.isFinite(run.towersBuilt) ||
    !Number.isFinite(run.durationSeconds)
  ) {
    return { valid: false, reason: 'Non-finite numeric fields in run submission', starsAwarded: 0 };
  }

  if (
    run.score < 0 ||
    run.wavesCleared < 0 ||
    run.livesRemaining < 0 ||
    run.enemiesDefeated < 0 ||
    run.goldEarned < 0 ||
    run.towersBuilt < 0 ||
    run.durationSeconds < 0
  ) {
    return { valid: false, reason: 'Negative values are not allowed', starsAwarded: 0 };
  }

  const modeCfg = getModeWaves(map, mode);

  if (run.livesRemaining > modeCfg.startingLives) {
    return { valid: false, reason: 'livesRemaining exceeds mode startingLives', starsAwarded: 0 };
  }

  if (!map.isEndless) {
    if (run.wavesCleared > modeCfg.waves.length) {
      return { valid: false, reason: 'wavesCleared exceeds total mode waves', starsAwarded: 0 };
    }
    if (run.victory && run.wavesCleared < modeCfg.waves.length) {
      return { valid: false, reason: 'Victory requires clearing all waves', starsAwarded: 0 };
    }
    if (run.victory && run.livesRemaining <= 0) {
      return { valid: false, reason: 'Victory requires at least 1 life remaining', starsAwarded: 0 };
    }
  } else {
    // Endless cap sanity check (prevents absurd overflow values)
    if (run.wavesCleared > 500) {
      return { valid: false, reason: 'Endless wavesCleared exceeds sanity limit', starsAwarded: 0 };
    }
  }

  // Minimum plausible duration (even at 2x-3x speed, each cleared wave takes >= 3.5s)
  const minPlausibleSeconds = run.wavesCleared > 0 ? Math.max(3, run.wavesCleared * 3.5) : 0;
  if (run.durationSeconds < minPlausibleSeconds) {
    return { valid: false, reason: 'Run duration impossibly short for wavesCleared', starsAwarded: 0 };
  }

  // Compute generous upper bounds for enemies, gold, and score across cleared waves (+1 for active wave)
  const wavesToCount = map.isEndless
    ? Math.max(1, run.wavesCleared + (run.victory ? 0 : 1))
    : Math.min(modeCfg.waves.length, run.wavesCleared + (run.victory ? 0 : 1));

  let baseEnemyCount = 0;
  let baseScoreTotal = 0;
  let baseGoldTotal = modeCfg.startingGold + 60; // +60 for max tech tree starting gold
  let necromancerCount = 0;

  for (let w = 1; w <= wavesToCount; w++) {
    const waveDef = map.isEndless ? generateEndlessWave(w) : modeCfg.waves[w - 1];
    if (!waveDef) continue;
    baseGoldTotal += waveDef.earlyCallBonus;
    for (const group of waveDef.groups) {
      const enemy = ENEMIES[group.enemyId];
      if (!enemy) continue;
      baseEnemyCount += group.count;
      baseScoreTotal += enemy.scoreReward * group.count;
      baseGoldTotal += enemy.goldReward * group.count;
      if (group.enemyId === 'necromancer') {
        necromancerCount += group.count;
      }
    }
  }

  // Allow up to 10 summoned goblins per necromancer + 25% buffer
  const maxPlausibleEnemies = Math.ceil((baseEnemyCount + necromancerCount * 10) * 1.25) + 10;
  if (run.enemiesDefeated > maxPlausibleEnemies) {
    return { valid: false, reason: 'enemiesDefeated exceeds plausible wave maximum', starsAwarded: 0 };
  }

  // Allow generous score bonus from remaining lives, remaining gold, speed/early calls, synergies, and summons
  const maxSummonScore = necromancerCount * 10 * ENEMIES.goblin.scoreReward;
  const livesAndWaveBonusCap = map.startingLives * 250 + wavesToCount * 500 + 3000;
  const maxPlausibleScore = Math.ceil((baseScoreTotal + maxSummonScore) * 1.65 + livesAndWaveBonusCap);
  if (run.score > maxPlausibleScore) {
    return { valid: false, reason: 'Score exceeds plausible maximum for cleared waves', starsAwarded: 0 };
  }

  // Allow Shadow Guild bonus gold (+4/kill) + kill streak gold + necromancer summons + 40% margin
  const maxPlausibleGold = Math.ceil(
    (baseGoldTotal + maxPlausibleEnemies * 8 + necromancerCount * 10 * ENEMIES.goblin.goldReward) * 1.4 + 600,
  );
  if (run.goldEarned > maxPlausibleGold) {
    return { valid: false, reason: 'goldEarned exceeds plausible maximum', starsAwarded: 0 };
  }

  let starsAwarded: 0 | 1 | 2 | 3;
  if (map.isEndless) {
    starsAwarded = run.wavesCleared >= 20 ? 3 : run.wavesCleared >= 10 ? 2 : run.wavesCleared >= 5 ? 1 : 0;
  } else if (mode === 'heroic' || mode === 'iron') {
    starsAwarded = run.victory ? 1 : 0;
  } else {
    starsAwarded = calculateStarRating(run.livesRemaining, modeCfg.startingLives, run.victory);
  }

  return {
    valid: true,
    starsAwarded,
  };
}
