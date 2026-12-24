import {
  ENEMIES,
  HEROES,
  calculateDamage,
  calculateSellRefund,
  calculateStarRating,
  getEffectiveTowerCost,
} from '@kingdom-bastion/shared';
import type { DamageType, TowerId } from '@kingdom-bastion/shared';
import type { SubmitRunRequest } from '../contracts.js';
import type { SimContext, SimEnemy } from '../entities/types.js';
import { distance } from '../math.js';

export const CLIENT_VERSION = '1.0.0';

export function getTowerBuildOrUpgradeCost(ctx: SimContext, towerId: TowerId): number {
  return getEffectiveTowerCost(towerId, ctx.unlockedTechNodes);
}

export function getTowerSellRefund(totalInvested: number): number {
  return calculateSellRefund(totalInvested);
}

export function awardGold(ctx: SimContext, amount: number, applyMultiplier = false): number {
  if (amount <= 0) return 0;
  const finalAmount = applyMultiplier
    ? Math.max(1, Math.round(amount * ctx.goldMultiplier))
    : Math.round(amount);
  ctx.gold += finalAmount;
  ctx.goldEarned += finalAmount;
  return finalAmount;
}

export function releaseEnemyEngagement(ctx: SimContext, enemy: SimEnemy): void {
  if (!enemy.engagedById) return;
  if (enemy.engagedById === 'hero') {
    ctx.hero.engagedEnemyIds = ctx.hero.engagedEnemyIds.filter((id) => id !== enemy.instanceId);
  } else {
    const ally = ctx.allies.find((a) => a.instanceId === enemy.engagedById);
    if (ally && ally.targetEnemyId === enemy.instanceId) {
      ally.targetEnemyId = undefined;
    }
  }
  enemy.engagedById = undefined;
}

export function grantHeroXp(ctx: SimContext, xpAmount: number): void {
  const hero = ctx.hero;
  if (hero.isDead || xpAmount <= 0) return;

  const def = HEROES[hero.heroId];
  if (hero.level >= def.maxLevel) return;

  hero.xp += xpAmount;
  while (hero.level < def.maxLevel) {
    const nextStats = def.levels[hero.level]; // 0-indexed, so index === current level is next level
    if (!nextStats || hero.xp < nextStats.xpRequired) {
      break;
    }
    hero.level = nextStats.level;
    const hpBoost = 1 + ctx.techMods.heroHpDamagePct;
    const newMaxHp = Math.round(nextStats.maxHp * hpBoost);
    const hpGain = Math.max(0, newMaxHp - hero.maxHp);
    hero.maxHp = newMaxHp;
    hero.hp = Math.min(hero.maxHp, hero.hp + hpGain);
    hero.damage = Math.round(nextStats.damage * hpBoost);
    hero.armor = nextStats.armor;
    hero.magicResist = nextStats.magicResist;
    hero.attackRate = nextStats.attackRate;
    const upcoming = def.levels[hero.level];
    hero.nextLevelXp = upcoming ? upcoming.xpRequired : nextStats.xpRequired;
  }
}

export interface ApplyDamageOptions {
  sourceId: string;
  sourceTowerId?: string;
  baseDamage: number;
  damageType: DamageType;
  armorPierce?: number;
  isCrit?: boolean;
  critMultiplier?: number;
  damageMultiplier?: number;
  bonusGoldOnKill?: number;
  instantExecute?: boolean;
  /** True when attack came from hero basic attack (accelerates Hero Ultimate CD) */
  isHeroBasicAttack?: boolean;
}

export function applyDamageToEnemy(
  ctx: SimContext,
  enemy: SimEnemy,
  opts: ApplyDamageOptions,
): number {
  if (enemy.dead || enemy.leaked) return 0;

  let finalDamage: number;
  let isCrit = Boolean(opts.isCrit);

  if (opts.instantExecute && !enemy.isBoss) {
    finalDamage = Math.max(1, Math.ceil(enemy.hp));
    isCrit = true;
  } else {
    const shred = enemy.shredRemaining > 0 ? Math.min(0.4, Math.max(0, enemy.shredAmount)) : 0;
    const effectiveArmor = Math.max(0, enemy.armor * (1 - shred));
    const effectiveMagicResist = Math.max(0, enemy.magicResist * (1 - shred));

    const result = calculateDamage({
      baseDamage: opts.baseDamage,
      damageType: opts.damageType,
      targetArmor: effectiveArmor,
      targetMagicResist: effectiveMagicResist,
      armorPierce: opts.armorPierce,
      isCrit,
      critMultiplier: opts.critMultiplier,
      damageMultiplier: opts.damageMultiplier,
    });
    finalDamage = result.finalDamage;
    isCrit = result.isCrit;
  }

  if (finalDamage <= 0) return 0;

  enemy.hp = Math.max(0, enemy.hp - finalDamage);

  // Hero basic attack hit accelerates Hero Ultimate cooldown by 1.2s
  if (opts.isHeroBasicAttack && !ctx.hero.isDead && ctx.hero.skillCooldownRemaining > 0) {
    ctx.hero.skillCooldownRemaining = Math.max(0, ctx.hero.skillCooldownRemaining - 1.2);
  }

  ctx.events.emit({
    type: 'DAMAGE_DEALT',
    targetId: enemy.instanceId,
    sourceId: opts.sourceId,
    amount: finalDamage,
    damageType: opts.damageType,
    isCrit,
    position: { x: enemy.x, y: enemy.y },
  });

  if (enemy.hp <= 0) {
    handleEnemyKilled(
      ctx,
      enemy,
      opts.sourceTowerId,
      opts.bonusGoldOnKill ?? 0,
      Boolean(opts.isHeroBasicAttack),
    );
  }

  return finalDamage;
}

export function applyRawDotDamageToEnemy(
  ctx: SimContext,
  enemy: SimEnemy,
  amount: number,
  damageType: DamageType,
  sourceId: string,
  sourceTowerId?: string,
): number {
  if (enemy.dead || enemy.leaked || amount <= 0) return 0;
  enemy.hp = Math.max(0, enemy.hp - amount);

  if (enemy.hp <= 0) {
    ctx.events.emit({
      type: 'DAMAGE_DEALT',
      targetId: enemy.instanceId,
      sourceId,
      amount: Math.max(1, Math.round(amount)),
      damageType,
      isCrit: false,
      position: { x: enemy.x, y: enemy.y },
    });
    handleEnemyKilled(ctx, enemy, sourceTowerId, 0);
  }

  return amount;
}

export function handleEnemyKilled(
  ctx: SimContext,
  enemy: SimEnemy,
  sourceTowerId?: string,
  bonusGold = 0,
  killedByHero = false,
): void {
  if (enemy.dead) return;
  enemy.dead = true;
  releaseEnemyEngagement(ctx, enemy);

  if (enemy.isBoss) {
    ctx.bossKilled = true;
  }

  if (killedByHero && !ctx.hero.isDead && ctx.hero.skillCooldownRemaining > 0) {
    ctx.hero.skillCooldownRemaining = Math.max(0, ctx.hero.skillCooldownRemaining - 2.5);
  }

  if (sourceTowerId) {
    const tower = ctx.towers.find((t) => t.instanceId === sourceTowerId);
    if (tower) {
      tower.kills += 1;
    }
  }

  const baseReward = Math.max(1, Math.round(enemy.goldReward * ctx.goldMultiplier));
  const totalGold = baseReward + Math.max(0, Math.round(bonusGold));
  ctx.gold += totalGold;
  ctx.goldEarned += totalGold;

  const def = ENEMIES[enemy.enemyId];
  const scoreReward = def ? def.scoreReward : enemy.scoreReward;
  ctx.score += scoreReward;
  ctx.enemiesDefeated += 1;

  // Kill-streak tracking (resets if 3.5s pass without a kill)
  ctx.killStreak += 1;
  ctx.killStreakTimer = 3.5;
  if (ctx.killStreak > ctx.maxKillStreak) {
    ctx.maxKillStreak = ctx.killStreak;
  }

  // Grant XP to Hero (more XP when hero is nearby, partial map-wide share)
  const heroDist = distance(ctx.hero.x, ctx.hero.y, enemy.x, enemy.y);
  const xpGain =
    heroDist <= 340
      ? Math.max(8, Math.round(scoreReward * 0.65))
      : Math.max(4, Math.round(scoreReward * 0.25));
  grantHeroXp(ctx, xpGain);

  ctx.events.emit({
    type: 'ENEMY_KILLED',
    enemyInstanceId: enemy.instanceId,
    enemyId: enemy.enemyId,
    position: { x: enemy.x, y: enemy.y },
    goldReward: totalGold,
    scoreReward,
  });

  // Kill-streak milestones: 10, 25, 50, and every +25 thereafter
  const streak = ctx.killStreak;
  if (streak === 10 || streak === 25 || (streak >= 50 && streak % 25 === 0)) {
    const streakGold = streak === 10 ? 10 : streak === 25 ? 20 : 40;
    const label =
      streak === 10
        ? '10x STREAK!'
        : streak === 25
          ? '25x RAMPAGE!'
          : `${streak}x UNSTOPPABLE!`;
    awardGold(ctx, streakGold, false);
    ctx.events.emit({
      type: 'KILL_STREAK',
      count: streak,
      label,
      bonusGold: streakGold,
      position: { x: enemy.x, y: enemy.y },
    });
  }
}

export function finalizeBattle(ctx: SimContext, victory: boolean): void {
  if (ctx.battleEnded) return;
  ctx.battleEnded = true;
  ctx.victory = victory;
  ctx.paused = false;
  ctx.phase = victory ? 'victory' : 'defeat';

  if (victory) {
    // Award clean, validator-safe victory bonus for remaining lives & cleared waves
    const victoryBonus = ctx.lives * 100 + ctx.wave.wavesCleared * 150;
    ctx.score += victoryBonus;
  }

  const stars: 0 | 1 | 2 | 3 = ctx.map.isEndless
    ? ctx.wave.wavesCleared >= 20
      ? 3
      : ctx.wave.wavesCleared >= 10
        ? 2
        : ctx.wave.wavesCleared >= 5
          ? 1
          : 0
    : ctx.mode === 'heroic' || ctx.mode === 'iron'
      ? victory
        ? 1
        : 0
      : calculateStarRating(ctx.lives, ctx.maxLives, victory);

  ctx.starsAwarded = stars;

  ctx.events.emit({
    type: 'BATTLE_ENDED',
    mapId: ctx.map.id,
    victory,
    stars,
    score: Math.round(ctx.score),
    wavesCleared: ctx.wave.wavesCleared,
    livesRemaining: ctx.lives,
    enemiesDefeated: ctx.enemiesDefeated,
    goldEarned: Math.round(ctx.goldEarned),
    towersBuilt: ctx.towersBuilt,
    durationSeconds: Number(ctx.elapsedTime.toFixed(2)),
  });
}

export function buildRunSummary(ctx: SimContext): SubmitRunRequest {
  return {
    mapId: ctx.map.id,
    mode: ctx.mode,
    heroId: ctx.hero.heroId,
    victory: ctx.victory,
    wavesCleared: ctx.wave.wavesCleared,
    livesRemaining: Math.max(0, ctx.lives),
    score: Math.round(ctx.score),
    enemiesDefeated: ctx.enemiesDefeated,
    goldEarned: Math.round(ctx.goldEarned),
    towersBuilt: ctx.towersBuilt,
    durationSeconds: Number(ctx.elapsedTime.toFixed(2)),
    clientVersion: CLIENT_VERSION,
  };
}
