import { ENEMIES, calculateDotTickDamage } from '@kingdom-bastion/shared';
import type { SimContext, SimEnemy } from '../entities/types.js';
import { distanceSq } from '../math.js';
import { applyRawDotDamageToEnemy } from './EconomySystem.js';
import { spawnEnemy } from './WaveSystem.js';

export function applySlow(enemy: SimEnemy, factor: number, duration: number): void {
  if (enemy.dead || enemy.leaked || factor <= 0 || duration <= 0) return;
  if (factor >= enemy.slowFactor) {
    enemy.slowFactor = factor;
    enemy.slowRemaining = Math.max(enemy.slowRemaining, duration);
  } else if (enemy.slowRemaining <= 0) {
    enemy.slowFactor = factor;
    enemy.slowRemaining = duration;
  }
}

export function applyStun(enemy: SimEnemy, duration: number): void {
  if (enemy.dead || enemy.leaked || duration <= 0) return;
  // Bosses have 50% stun duration resistance
  const effectiveDuration = enemy.isBoss ? duration * 0.5 : duration;
  enemy.stunRemaining = Math.max(enemy.stunRemaining, effectiveDuration);
}

export function applyPoison(
  enemy: SimEnemy,
  dps: number,
  duration: number,
  sourceId?: string,
): void {
  if (enemy.dead || enemy.leaked || dps <= 0 || duration <= 0) return;
  if (dps >= enemy.poisonDps) {
    enemy.poisonDps = dps;
    enemy.poisonSourceId = sourceId;
  }
  enemy.poisonRemaining = Math.max(enemy.poisonRemaining, duration);
}

export function applyBurn(
  enemy: SimEnemy,
  dps: number,
  duration: number,
  sourceId?: string,
): void {
  if (enemy.dead || enemy.leaked || dps <= 0 || duration <= 0) return;
  if (dps >= enemy.burnDps) {
    enemy.burnDps = dps;
    enemy.burnSourceId = sourceId;
  }
  enemy.burnRemaining = Math.max(enemy.burnRemaining, duration);
}

export function applyHaste(enemy: SimEnemy, multiplier: number, duration: number): void {
  if (enemy.dead || enemy.leaked || multiplier <= 1 || duration <= 0) return;
  enemy.hasteMultiplier = Math.max(enemy.hasteMultiplier, multiplier);
  enemy.hasteRemaining = Math.max(enemy.hasteRemaining, duration);
}

export function applyShred(enemy: SimEnemy, amount: number, duration: number): void {
  if (enemy.dead || enemy.leaked || amount <= 0 || duration <= 0) return;
  enemy.shredAmount = Math.min(0.4, Math.max(enemy.shredAmount, amount));
  enemy.shredRemaining = Math.max(enemy.shredRemaining, duration);
}

export function updateStatusEffectSystem(ctx: SimContext, dt: number): void {
  // 1. Update ground zones & apply zone effects
  for (const zone of ctx.groundZones) {
    zone.remaining -= dt;
    if (zone.remaining <= 0) continue;

    const rSq = zone.radius * zone.radius;
    if (zone.kind === 'burn' && zone.dps > 0) {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked || enemy.isFlying) continue;
        if (distanceSq(zone.x, zone.y, enemy.x, enemy.y) <= rSq) {
          applyBurn(enemy, zone.dps, 1.25, zone.sourceId);
        }
      }
    } else if (zone.kind === 'frost' && zone.slowFactor > 0) {
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked) continue;
        if (distanceSq(zone.x, zone.y, enemy.x, enemy.y) <= rSq) {
          applySlow(enemy, zone.slowFactor, 0.75);
        }
      }
    }
  }
  ctx.groundZones = ctx.groundZones.filter((z) => z.remaining > 0);

  // 2. Tick enemy DOTs, timers, and special abilities
  const newlySummoned: Array<{ enemyId: 'goblin'; pathId: string; dist: number }> = [];

  for (const enemy of ctx.enemies) {
    if (enemy.dead || enemy.leaked) continue;

    // Poison DOT (true damage)
    if (enemy.poisonRemaining > 0 && enemy.poisonDps > 0) {
      const tick = calculateDotTickDamage({
        dps: enemy.poisonDps,
        deltaSeconds: Math.min(dt, enemy.poisonRemaining),
        kind: 'poison',
      });
      applyRawDotDamageToEnemy(
        ctx,
        enemy,
        tick,
        'true',
        enemy.poisonSourceId ?? 'poison',
        enemy.poisonSourceId,
      );
      if (enemy.dead) continue;
      enemy.poisonRemaining = Math.max(0, enemy.poisonRemaining - dt);
      if (enemy.poisonRemaining <= 0) {
        enemy.poisonDps = 0;
        enemy.poisonSourceId = undefined;
      }
    }

    // Burn DOT (magic damage)
    if (enemy.burnRemaining > 0 && enemy.burnDps > 0) {
      const tick = calculateDotTickDamage({
        dps: enemy.burnDps,
        deltaSeconds: Math.min(dt, enemy.burnRemaining),
        kind: 'burn',
        targetMagicResist: enemy.magicResist,
      });
      applyRawDotDamageToEnemy(
        ctx,
        enemy,
        tick,
        'magic',
        enemy.burnSourceId ?? 'burn',
        enemy.burnSourceId,
      );
      if (enemy.dead) continue;
      enemy.burnRemaining = Math.max(0, enemy.burnRemaining - dt);
      if (enemy.burnRemaining <= 0) {
        enemy.burnDps = 0;
        enemy.burnSourceId = undefined;
      }
    }

    // Slow decay
    if (enemy.slowRemaining > 0) {
      enemy.slowRemaining = Math.max(0, enemy.slowRemaining - dt);
      if (enemy.slowRemaining <= 0) {
        enemy.slowFactor = 0;
      }
    }

    // Stun / freeze decay
    if (enemy.stunRemaining > 0) {
      enemy.stunRemaining = Math.max(0, enemy.stunRemaining - dt);
    }

    // Haste decay
    if (enemy.hasteRemaining > 0) {
      enemy.hasteRemaining = Math.max(0, enemy.hasteRemaining - dt);
      if (enemy.hasteRemaining <= 0) {
        enemy.hasteMultiplier = 1;
      }
    }

    // Armor/MR Shred decay (Superconduct)
    if (enemy.shredRemaining > 0) {
      enemy.shredRemaining = Math.max(0, enemy.shredRemaining - dt);
      if (enemy.shredRemaining <= 0) {
        enemy.shredAmount = 0;
      }
    }

    // Cannot cast abilities while stunned
    if (enemy.stunRemaining > 0) continue;

    // Enemy definition abilities (Shaman heal, Necromancer summon, Boss War Cry)
    const def = ENEMIES[enemy.enemyId];
    if (def.ability) {
      enemy.abilityTimer -= dt;
      if (enemy.abilityTimer <= 0) {
        enemy.abilityTimer = def.ability.cooldown;
        const rSq = def.ability.radius * def.ability.radius;

        if (def.ability.kind === 'heal_allies') {
          for (const allyEnemy of ctx.enemies) {
            if (allyEnemy.dead || allyEnemy.leaked) continue;
            if (distanceSq(enemy.x, enemy.y, allyEnemy.x, allyEnemy.y) <= rSq) {
              allyEnemy.hp = Math.min(allyEnemy.maxHp, allyEnemy.hp + def.ability.value);
            }
          }
        } else if (def.ability.kind === 'summon_minions') {
          const maxSummonsPerCaster = 8;
          const remainingBudget = Math.max(0, maxSummonsPerCaster - enemy.summonsSpawned);
          const count = Math.min(def.ability.value, remainingBudget);
          for (let i = 0; i < count; i++) {
            const offset = Math.max(0, enemy.pathDistance + (i === 0 ? 18 : -18));
            newlySummoned.push({
              enemyId: 'goblin',
              pathId: enemy.pathId,
              dist: offset,
            });
            enemy.summonsSpawned += 1;
          }
        } else if (def.ability.kind === 'war_cry_haste') {
          for (const allyEnemy of ctx.enemies) {
            if (allyEnemy.dead || allyEnemy.leaked) continue;
            if (distanceSq(enemy.x, enemy.y, allyEnemy.x, allyEnemy.y) <= rSq) {
              applyHaste(allyEnemy, def.ability.value, 4.0);
            }
          }
          if (enemy.isBoss) {
            ctx.events.emit({
              type: 'BOSS_ABILITY',
              enemyInstanceId: enemy.instanceId,
              ability: 'war_cry',
              position: { x: enemy.x, y: enemy.y },
              radius: def.ability.radius,
            });
          }
        }
      }
    }

    // Boss special abilities: periodic tower stun + vanguard goblin summon
    if (enemy.isBoss) {
      enemy.bossStunTimer -= dt;
      if (enemy.bossStunTimer <= 0) {
        enemy.bossStunTimer = 9.0;
        const stunRangeSq = 240 * 240;
        let nearestTower = null;
        let bestDistSq = stunRangeSq;
        for (const tower of ctx.towers) {
          if (tower.stunnedUntil > ctx.elapsedTime) continue;
          const dSq = distanceSq(enemy.x, enemy.y, tower.x, tower.y);
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            nearestTower = tower;
          }
        }
        if (nearestTower) {
          nearestTower.stunnedUntil = ctx.elapsedTime + 3.0;
          ctx.events.emit({
            type: 'BOSS_ABILITY',
            enemyInstanceId: enemy.instanceId,
            ability: 'tower_stun',
            position: { x: enemy.x, y: enemy.y },
            radius: 240,
            targetTowerId: nearestTower.instanceId,
          });
        }
      }

      enemy.bossSummonTimer -= dt;
      if (enemy.bossSummonTimer <= 0) {
        enemy.bossSummonTimer = 11.0;
        const maxBossSummons = 6;
        const count = Math.min(2, Math.max(0, maxBossSummons - enemy.summonsSpawned));
        if (count > 0) {
          for (let i = 0; i < count; i++) {
            newlySummoned.push({
              enemyId: 'goblin',
              pathId: enemy.pathId,
              dist: Math.max(0, enemy.pathDistance + (i === 0 ? 28 : -20)),
            });
            enemy.summonsSpawned += 1;
          }
          ctx.events.emit({
            type: 'BOSS_ABILITY',
            enemyInstanceId: enemy.instanceId,
            ability: 'summon',
            position: { x: enemy.x, y: enemy.y },
            radius: 90,
          });
        }
      }
    }
  }

  for (const s of newlySummoned) {
    spawnEnemy(ctx, s.enemyId, s.pathId, s.dist, Math.max(1, ctx.wave.currentWave));
  }
}
