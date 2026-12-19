import { ENEMIES } from '../data/enemies.data.js';
import { HEROES } from '../data/heroes.data.js';
import { MAPS, generateEndlessWave } from '../data/maps/index.js';
import type { SubmitRunRequestDTO } from '../types/api.js';
import { calculateStarRating } from './economy.js';

export interface RunValidationResult {
  valid: boolean;
  reason?: string;
  starsAwarded: 0 | 1 | 2 | 3;
}

/**
 * Deterministic server-side / shared sanity validator for submitted battle results.
 * Rejects tampered scores, impossible wave counts, invalid lives, negative durations,
 * and excessive gold/kill claims while allowing generous headroom for necromancer summons
 * and shadow guild plunder.
 */
export function validateSubmittedRun(run: SubmitRunRequestDTO): RunValidationResult {
  const map = MAPS[run.mapId];
  if (!map) {
    return { valid: false, reason: 'Unknown mapId', starsAwarded: 0 };
  }

  if (!HEROES[run.heroId]) {
    return { valid: false, reason: 'Unknown heroId', starsAwarded: 0 };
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

  if (run.livesRemaining > map.startingLives) {
    return { valid: false, reason: 'livesRemaining exceeds map startingLives', starsAwarded: 0 };
  }

  if (!map.isEndless) {
    if (run.wavesCleared > map.waves.length) {
      return { valid: false, reason: 'wavesCleared exceeds total map waves', starsAwarded: 0 };
    }
    if (run.victory && run.wavesCleared < map.waves.length) {
      return { valid: false, reason: 'Victory requires clearing all campaign waves', starsAwarded: 0 };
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

  // Minimum plausible duration (even at 2x speed, each cleared wave takes >= 4 real seconds)
  const minPlausibleSeconds = run.wavesCleared > 0 ? Math.max(3, run.wavesCleared * 3.5) : 0;
  if (run.durationSeconds < minPlausibleSeconds) {
    return { valid: false, reason: 'Run duration impossibly short for wavesCleared', starsAwarded: 0 };
  }

  // Compute generous upper bounds for enemies, gold, and score across cleared waves (+1 for active wave)
  const wavesToCount = map.isEndless
    ? Math.max(1, run.wavesCleared + (run.victory ? 0 : 1))
    : Math.min(map.waves.length, run.wavesCleared + (run.victory ? 0 : 1));

  let baseEnemyCount = 0;
  let baseScoreTotal = 0;
  let baseGoldTotal = map.startingGold + 60; // +60 for max tech tree starting gold
  let necromancerCount = 0;

  for (let w = 1; w <= wavesToCount; w++) {
    const waveDef = map.isEndless ? generateEndlessWave(w) : map.waves[w - 1];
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

  // Allow generous score bonus from remaining lives, remaining gold, speed/early calls, and summons
  const maxSummonScore = necromancerCount * 10 * ENEMIES.goblin.scoreReward;
  const livesAndWaveBonusCap = map.startingLives * 250 + wavesToCount * 400 + 2500;
  const maxPlausibleScore = Math.ceil((baseScoreTotal + maxSummonScore) * 1.6 + livesAndWaveBonusCap);
  if (run.score > maxPlausibleScore) {
    return { valid: false, reason: 'Score exceeds plausible maximum for cleared waves', starsAwarded: 0 };
  }

  // Allow Shadow Guild bonus gold (+4/kill) + necromancer summons + 35% margin
  const maxPlausibleGold = Math.ceil(
    (baseGoldTotal + maxPlausibleEnemies * 6 + necromancerCount * 10 * ENEMIES.goblin.goldReward) * 1.35 + 500,
  );
  if (run.goldEarned > maxPlausibleGold) {
    return { valid: false, reason: 'goldEarned exceeds plausible maximum', starsAwarded: 0 };
  }

  const starsAwarded = map.isEndless
    ? (run.wavesCleared >= 20 ? 3 : run.wavesCleared >= 10 ? 2 : run.wavesCleared >= 5 ? 1 : 0)
    : calculateStarRating(run.livesRemaining, map.startingLives, run.victory);

  return {
    valid: true,
    starsAwarded,
  };
}
