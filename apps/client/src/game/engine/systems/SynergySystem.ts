import type { HeroId, TowerId } from '@kingdom-bastion/shared';
import type { SimAlly, SimContext, SimEnemy } from '../entities/types.js';
import { distanceSq } from '../math.js';
import { applyDamageToEnemy } from './EconomySystem.js';
import { applyBurn, applyShred } from './StatusEffectSystem.js';

const SHATTER_RADIUS = 75;
const INFERNO_RADIUS = 70;
const HOLY_RALLY_RADIUS = 180;

function isArtilleryMortar(towerType?: TowerId): boolean {
  return (
    towerType === 'artillery_1' ||
    towerType === 'artillery_2' ||
    towerType === 'artillery_3' ||
    towerType === 'artillery_4a'
  );
}

function isTeslaTower(towerType?: TowerId): boolean {
  return (
    towerType === 'artillery_4b' ||
    towerType === 'tesla_1' ||
    towerType === 'tesla_2' ||
    towerType === 'tesla_3' ||
    towerType === 'tesla_4a' ||
    towerType === 'tesla_4b'
  );
}

function isSunTower(towerType?: TowerId): boolean {
  return (
    towerType === 'sun_1' ||
    towerType === 'sun_2' ||
    towerType === 'sun_3' ||
    towerType === 'sun_4a' ||
    towerType === 'sun_4b'
  );
}

/**
 * Computes pre-hit Shatter eligibility (+45% when Slowed/Stunned enemy is struck
 * by non-Tesla Artillery, Marksman archer_4a, or Rime Lancer frost_4b).
 */
export function isShatterEligible(
  enemy: SimEnemy,
  sourceTowerType?: TowerId,
): boolean {
  const isChilledOrFrozen =
    (enemy.slowRemaining > 0 && enemy.slowFactor > 0) || enemy.stunRemaining > 0;
  if (!isChilledOrFrozen) return false;
  return (
    sourceTowerType === 'archer_4a' ||
    sourceTowerType === 'frost_4b' ||
    isArtilleryMortar(sourceTowerType)
  );
}

/**
 * Triggers post-hit Elemental Synergies:
 * - SHATTER: 75px glacial AOE burst (40% of hit dmg) when Shatter-eligible hit lands
 * - SUPERCONDUCT: Poisoned or Chilled/Frozen enemy hit by Storm Conduit (tesla_*) or Tesla Coil (artillery_4b) -> 40% armor & MR shred for 4s
 * - INFERNO: Burning enemy hit by Arcane Spire (mage_4a), Wildfire Chemist (alchemist_4b), Sun Sanctum (sun_*), Sir Roland, or Ignis -> AoE True Damage detonation & burn spread
 */
export function triggerPostHitSynergies(params: {
  ctx: SimContext;
  enemy: SimEnemy;
  hitDamage: number;
  sourceId: string;
  sourceTowerId?: string;
  sourceTowerType?: TowerId;
  sourceHeroId?: HeroId;
  wasShatter: boolean;
  wasChilledBeforeHit?: boolean;
  wasPoisonedBeforeHit: boolean;
  wasBurningBeforeHit: boolean;
  burnDpsBeforeHit: number;
  burnRemainingBeforeHit: number;
}): void {
  const {
    ctx,
    enemy,
    hitDamage,
    sourceId,
    sourceTowerId,
    sourceTowerType,
    sourceHeroId,
    wasShatter,
    wasChilledBeforeHit = false,
    wasPoisonedBeforeHit,
    wasBurningBeforeHit,
    burnDpsBeforeHit,
    burnRemainingBeforeHit,
  } = params;

  // 1. SHATTER: +45% already baked into hitDamage; now burst 75px AOE ice shatter (40% of hitDamage)
  if (wasShatter && hitDamage > 0) {
    const shatterBonusDmg = Math.max(1, Math.round(hitDamage * (0.45 / 1.45)));
    const shatterSplashDmg = Math.max(1, Math.round(hitDamage * 0.4));
    const rSq = SHATTER_RADIUS * SHATTER_RADIUS;

    for (const other of ctx.enemies) {
      if (other.dead || other.leaked || other.instanceId === enemy.instanceId) continue;
      if (distanceSq(enemy.x, enemy.y, other.x, other.y) <= rSq) {
        applyDamageToEnemy(ctx, other, {
          sourceId: `synergy:shatter:${sourceId}`,
          sourceTowerId,
          baseDamage: shatterSplashDmg,
          damageType: 'magic',
        });
      }
    }

    ctx.synergyCounts.shatter += 1;
    ctx.events.emit({
      type: 'SYNERGY_TRIGGERED',
      synergy: 'shatter',
      position: { x: enemy.x, y: enemy.y },
      bonusDamage: shatterBonusDmg,
    });
  }

  // 2. SUPERCONDUCT: Poisoned or Chilled/Frozen enemy hit by Tesla Coil / Storm Conduit -> 40% Armor & MR shred for 4s
  if ((wasPoisonedBeforeHit || wasChilledBeforeHit) && isTeslaTower(sourceTowerType)) {
    if (!enemy.dead) {
      applyShred(enemy, 0.4, 4.0);
    }
    ctx.synergyCounts.superconduct += 1;
    ctx.events.emit({
      type: 'SYNERGY_TRIGGERED',
      synergy: 'superconduct',
      position: { x: enemy.x, y: enemy.y },
      bonusDamage: 0,
    });
  }

  // 3. INFERNO: Burning enemy hit by mage_4a, alchemist_4b, sun_*, sir_roland, or ignis -> AoE True Damage detonation + burn spread
  const canTriggerInferno =
    sourceTowerType === 'mage_4a' ||
    sourceTowerType === 'alchemist_4b' ||
    isSunTower(sourceTowerType) ||
    sourceHeroId === 'sir_roland' ||
    sourceHeroId === 'ignis';

  if (
    wasBurningBeforeHit &&
    canTriggerInferno &&
    ctx.elapsedTime >= enemy.infernoCooldownUntil
  ) {
    enemy.infernoCooldownUntil = ctx.elapsedTime + 1.5;
    const detonationDmg = Math.max(
      35,
      Math.round(burnDpsBeforeHit * Math.max(1.5, burnRemainingBeforeHit) * 0.75),
    );
    const spreadDps = Math.max(12, burnDpsBeforeHit);
    const rSq = INFERNO_RADIUS * INFERNO_RADIUS;

    for (const target of ctx.enemies) {
      if (target.dead || target.leaked) continue;
      if (distanceSq(enemy.x, enemy.y, target.x, target.y) <= rSq) {
        applyDamageToEnemy(ctx, target, {
          sourceId: `synergy:inferno:${sourceId}`,
          sourceTowerId,
          baseDamage: detonationDmg,
          damageType: 'true',
        });
        if (!target.dead && target.instanceId !== enemy.instanceId) {
          applyBurn(target, spreadDps, 3.0, sourceTowerId ?? sourceId);
        }
      }
    }

    ctx.synergyCounts.inferno += 1;
    ctx.events.emit({
      type: 'SYNERGY_TRIGGERED',
      synergy: 'inferno',
      position: { x: enemy.x, y: enemy.y },
      bonusDamage: detonationDmg,
    });
  }
}

/**
 * Evaluates HOLY RALLY synergy for a Paladin (barracks_4a):
 * Active whenever within 180px of a living Sir Roland, any Mage tower, or any Sun Sanctum.
 */
export function evaluateHolyRallyForAlly(
  ctx: SimContext,
  ally: SimAlly,
  dt: number,
): boolean {
  if (ally.kind !== 'paladin') {
    ally.holyRallyBuffed = false;
    return false;
  }

  const rSq = HOLY_RALLY_RADIUS * HOLY_RALLY_RADIUS;
  let nearSource = false;

  if (
    ctx.hero.heroId === 'sir_roland' &&
    !ctx.hero.isDead &&
    distanceSq(ally.x, ally.y, ctx.hero.x, ctx.hero.y) <= rSq
  ) {
    nearSource = true;
  }

  if (!nearSource) {
    for (const tower of ctx.towers) {
      if (tower.baseType !== 'mage' && tower.baseType !== 'sun') continue;
      if (distanceSq(ally.x, ally.y, tower.x, tower.y) <= rSq) {
        nearSource = true;
        break;
      }
    }
  }

  const wasBuffed = ally.holyRallyBuffed;
  ally.holyRallyBuffed = nearSource;

  if (ally.holyRallyEmitCooldown > 0) {
    ally.holyRallyEmitCooldown = Math.max(0, ally.holyRallyEmitCooldown - dt);
  }

  if (nearSource && (!wasBuffed || (ally.targetEnemyId && ally.holyRallyEmitCooldown <= 0))) {
    ally.holyRallyEmitCooldown = 8.0;
    ctx.synergyCounts.holy_rally += 1;
    ctx.events.emit({
      type: 'SYNERGY_TRIGGERED',
      synergy: 'holy_rally',
      position: { x: ally.x, y: ally.y },
      bonusDamage: 0,
    });
  }

  return nearSource;
}
