import { TOWERS } from '@kingdom-bastion/shared';
import type { TargetPriority } from '@kingdom-bastion/shared';
import type { SimContext, SimEnemy, SimTower } from '../entities/types.js';
import { distanceSq } from '../math.js';

export function getEffectiveTowerRange(ctx: SimContext, tower: SimTower): number {
  const def = TOWERS[tower.towerId];
  let range = def.range;
  if (def.baseType === 'archer' && ctx.techMods.archerRangePct > 0) {
    range *= 1 + ctx.techMods.archerRangePct;
  }
  // Scout Windmill landmark buff: +18% range for towers within 260px while active
  if (
    ctx.landmark &&
    ctx.landmark.def.kind === 'scout_windmill' &&
    ctx.landmark.activeRemaining > 0 &&
    distanceSq(tower.x, tower.y, ctx.landmark.def.x, ctx.landmark.def.y) <= 260 * 260
  ) {
    range *= 1.18;
  }
  return Math.round(range);
}

export function getEffectiveTowerDamage(ctx: SimContext, tower: SimTower): number {
  const def = TOWERS[tower.towerId];
  let dmg = def.damage;
  if (def.baseType === 'archer' && ctx.techMods.archerDamagePct > 0) {
    dmg *= 1 + ctx.techMods.archerDamagePct;
  } else if (
    (def.baseType === 'mage' || def.baseType === 'frost' || def.baseType === 'sun') &&
    ctx.techMods.mageDamagePct > 0
  ) {
    dmg *= 1 + ctx.techMods.mageDamagePct;
  } else if (
    (def.baseType === 'artillery' ||
      def.baseType === 'tesla' ||
      def.baseType === 'alchemist') &&
    ctx.techMods.artilleryDamagePct > 0
  ) {
    dmg *= 1 + ctx.techMods.artilleryDamagePct;
  }
  return Math.round(dmg);
}

export function getEffectiveTowerAttackRate(ctx: SimContext, tower: SimTower): number {
  const def = TOWERS[tower.towerId];
  let rate = def.attackRate;
  if (
    (def.baseType === 'mage' || def.baseType === 'frost' || def.baseType === 'sun') &&
    ctx.techMods.mageAttackRatePct > 0
  ) {
    rate *= 1 + ctx.techMods.mageAttackRatePct;
  }
  return rate;
}

export function getEffectiveSplashRadius(ctx: SimContext, tower: SimTower): number {
  const def = TOWERS[tower.towerId];
  const baseSplash = def.special?.splashRadius ?? 0;
  if (baseSplash <= 0) return 0;
  if (
    (def.baseType === 'artillery' ||
      def.baseType === 'tesla' ||
      def.baseType === 'alchemist') &&
    ctx.techMods.artillerySplashPct > 0
  ) {
    return Math.round(baseSplash * (1 + ctx.techMods.artillerySplashPct));
  }
  return baseSplash;
}

export function getEnemiesInRange(
  enemies: readonly SimEnemy[],
  x: number,
  y: number,
  range: number,
  canHitAir: boolean,
): SimEnemy[] {
  const rangeSq = range * range;
  const result: SimEnemy[] = [];
  for (const enemy of enemies) {
    if (enemy.dead || enemy.leaked) continue;
    if (enemy.isFlying && !canHitAir) continue;
    if (distanceSq(x, y, enemy.x, enemy.y) <= rangeSq) {
      result.push(enemy);
    }
  }
  return result;
}

export function compareEnemyByPriority(
  a: SimEnemy,
  b: SimEnemy,
  priority: TargetPriority,
  originX: number,
  originY: number,
): number {
  switch (priority) {
    case 'first':
      return b.pathProgress - a.pathProgress;
    case 'last':
      return a.pathProgress - b.pathProgress;
    case 'strong':
      if (b.hp !== a.hp) return b.hp - a.hp;
      return b.pathProgress - a.pathProgress;
    case 'close': {
      const da = distanceSq(originX, originY, a.x, a.y);
      const db = distanceSq(originX, originY, b.x, b.y);
      return da - db;
    }
  }
}

export function selectTarget(
  enemies: readonly SimEnemy[],
  originX: number,
  originY: number,
  range: number,
  canHitAir: boolean,
  priority: TargetPriority,
  excludeIds?: Set<string>,
): SimEnemy | null {
  const candidates = getEnemiesInRange(enemies, originX, originY, range, canHitAir);
  let best: SimEnemy | null = null;

  for (const enemy of candidates) {
    if (excludeIds?.has(enemy.instanceId)) continue;
    if (!best) {
      best = enemy;
      continue;
    }
    if (compareEnemyByPriority(enemy, best, priority, originX, originY) < 0) {
      best = enemy;
    }
  }

  return best;
}
