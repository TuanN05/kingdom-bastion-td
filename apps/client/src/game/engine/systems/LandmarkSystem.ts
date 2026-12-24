import type { LandmarkSnapshot, MapLandmarkDefinition } from '@kingdom-bastion/shared';
import type { SimContext, SimLandmarkState } from '../entities/types.js';
import { distanceSq } from '../math.js';
import { applyDamageToEnemy } from './EconomySystem.js';
import { teleportEnemyBack } from './MovementSystem.js';
import { applyBurn, applySlow, applyStun } from './StatusEffectSystem.js';

export function createInitialLandmark(
  def: MapLandmarkDefinition | undefined,
): SimLandmarkState | null {
  if (!def) return null;
  return {
    def,
    cooldownRemaining: 0,
    activeRemaining: 0,
    autoTimer: def.autoInterval ?? 0,
  };
}

function executeLandmarkEffect(ctx: SimContext, lm: SimLandmarkState): void {
  const { def } = lm;
  const rSq = def.radius * def.radius;

  switch (def.kind) {
    case 'scout_windmill': {
      // Buff is applied dynamically in TargetingSystem.getEffectiveTowerRange while activeRemaining > 0
      break;
    }
    case 'bog_snare': {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked || enemy.isFlying) continue;
        if (distanceSq(def.targetPos.x, def.targetPos.y, enemy.x, enemy.y) <= rSq) {
          applySlow(enemy, 0.6, 6.0);
        }
      }
      break;
    }
    case 'avalanche': {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked) continue;
        if (distanceSq(def.targetPos.x, def.targetPos.y, enemy.x, enemy.y) <= rSq) {
          applyDamageToEnemy(ctx, enemy, {
            sourceId: `landmark:${def.id}`,
            baseDamage: 90,
            damageType: 'true',
          });
          if (!enemy.dead) {
            applyStun(enemy, 2.2);
            teleportEnemyBack(ctx, enemy, 60);
          }
        }
      }
      ctx.groundZones.push({
        instanceId: ctx.nextId('zone'),
        kind: 'frost',
        sourceId: `landmark:${def.id}`,
        x: def.targetPos.x,
        y: def.targetPos.y,
        radius: def.radius,
        remaining: Math.max(2.5, def.duration),
        duration: Math.max(2.5, def.duration),
        dps: 0,
        slowFactor: 0.4,
      });
      break;
    }
    case 'magma_geyser': {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked) continue;
        if (distanceSq(def.targetPos.x, def.targetPos.y, enemy.x, enemy.y) <= rSq) {
          applyDamageToEnemy(ctx, enemy, {
            sourceId: `landmark:${def.id}`,
            baseDamage: 110,
            damageType: 'magic',
          });
          if (!enemy.dead) {
            applyBurn(enemy, 22, 4.0, `landmark:${def.id}`);
          }
        }
      }
      ctx.groundZones.push({
        instanceId: ctx.nextId('zone'),
        kind: 'burn',
        sourceId: `landmark:${def.id}`,
        x: def.targetPos.x,
        y: def.targetPos.y,
        radius: def.radius,
        remaining: Math.max(4.0, def.duration),
        duration: Math.max(4.0, def.duration),
        dps: 22,
        slowFactor: 0,
      });
      break;
    }
    case 'royal_ballista': {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked) continue;
        if (
          Math.abs(enemy.y - def.targetPos.y) <= 65 &&
          enemy.x <= def.targetPos.x
        ) {
          applyDamageToEnemy(ctx, enemy, {
            sourceId: `landmark:${def.id}`,
            baseDamage: 380,
            damageType: 'physical',
            armorPierce: 0.7,
          });
        }
      }
      break;
    }
  }

  ctx.events.emit({
    type: 'LANDMARK_ACTIVATED',
    landmarkId: def.id,
    kind: def.kind,
    position: { x: def.x, y: def.y },
    targetPos: { x: def.targetPos.x, y: def.targetPos.y },
    radius: def.radius,
  });
}

export function activateLandmarkAction(ctx: SimContext): boolean {
  if (ctx.battleEnded || ctx.paused) return false;
  const lm = ctx.landmark;
  if (!lm) return false;
  if (lm.cooldownRemaining > 0) return false;
  if (ctx.gold < lm.def.cost) return false;

  ctx.gold -= lm.def.cost;
  lm.cooldownRemaining = lm.def.cooldown;
  lm.activeRemaining = lm.def.duration;
  if (lm.def.autoInterval) {
    lm.autoTimer = lm.def.autoInterval;
  }
  ctx.landmarkActivations += 1;

  executeLandmarkEffect(ctx, lm);
  return true;
}

export function updateLandmarkSystem(ctx: SimContext, dt: number): void {
  const lm = ctx.landmark;
  if (!lm) return;

  if (lm.cooldownRemaining > 0) {
    lm.cooldownRemaining = Math.max(0, lm.cooldownRemaining - dt);
  }
  if (lm.activeRemaining > 0) {
    lm.activeRemaining = Math.max(0, lm.activeRemaining - dt);
  }

  // Periodic automatic activation (e.g. Map 04 Magma Geyser every 18s during active wave)
  if (lm.def.autoInterval && lm.def.autoInterval > 0 && ctx.phase === 'wave_active') {
    lm.autoTimer -= dt;
    if (lm.autoTimer <= 0) {
      lm.autoTimer = lm.def.autoInterval;
      lm.activeRemaining = Math.max(lm.activeRemaining, lm.def.duration);
      executeLandmarkEffect(ctx, lm);
    }
  }
}

export function getLandmarkSnapshot(ctx: SimContext): LandmarkSnapshot | null {
  const lm = ctx.landmark;
  if (!lm) return null;
  const { def } = lm;
  return {
    id: def.id,
    kind: def.kind,
    name: def.name,
    description: def.description,
    x: def.x,
    y: def.y,
    cost: def.cost,
    ready: lm.cooldownRemaining <= 0 && ctx.gold >= def.cost,
    cooldownRemaining: Number(lm.cooldownRemaining.toFixed(2)),
    cooldownTotal: def.cooldown,
    activeRemaining: Number(lm.activeRemaining.toFixed(2)),
    autoCountdown:
      def.autoInterval && def.autoInterval > 0
        ? Number(Math.max(0, lm.autoTimer).toFixed(2))
        : undefined,
  };
}
