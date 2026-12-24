import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TOWERS,
  calculateDamage,
  rollCritical,
} from '@kingdom-bastion/shared';
import type { Vec2 } from '@kingdom-bastion/shared';
import type { RenderAllyKind } from '../contracts.js';
import type { SimAlly, SimContext, SimEnemy, SimTower } from '../entities/types.js';
import { clamp, closestPointOnPaths, distance, distanceSq } from '../math.js';
import { applyDamageToEnemy, releaseEnemyEngagement } from './EconomySystem.js';
import { evaluateHolyRallyForAlly } from './SynergySystem.js';

const SOLDIER_MOVE_SPEED = 115;
const SOLDIER_AGGRO_RADIUS = 85;
const MELEE_ENGAGE_DIST = 22;

const FORMATION_OFFSETS: readonly Vec2[] = [
  { x: 0, y: -16 },
  { x: -18, y: 12 },
  { x: 18, y: 12 },
];

function allyKindFromTower(towerId: SimTower['towerId']): RenderAllyKind {
  const def = TOWERS[towerId];
  const key = def.garrison?.unitAssetKey;
  if (key === 'ally.paladin') return 'paladin';
  if (key === 'ally.assassin') return 'assassin';
  return 'soldier';
}

export function clampRallyPoint(tower: SimTower, requested: Vec2): Vec2 {
  const def = TOWERS[tower.towerId];
  const maxRange = def.range;
  const clampedX = clamp(requested.x, 24, LOGICAL_WIDTH - 24);
  const clampedY = clamp(requested.y, 24, LOGICAL_HEIGHT - 24);
  const dx = clampedX - tower.x;
  const dy = clampedY - tower.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxRange || dist <= 1e-6) {
    return { x: Math.round(clampedX), y: Math.round(clampedY) };
  }
  const scale = maxRange / dist;
  return {
    x: Math.round(tower.x + dx * scale),
    y: Math.round(tower.y + dy * scale),
  };
}

export function computeDefaultRallyPoint(ctx: SimContext, tower: SimTower): Vec2 {
  const nearestOnRoad = closestPointOnPaths(tower.x, tower.y, ctx.compiledPaths);
  return clampRallyPoint(tower, nearestOnRoad);
}

function getEffectiveRespawnTime(ctx: SimContext, baseRespawn: number): number {
  return Math.max(2, baseRespawn * (1 + ctx.techMods.barracksRespawnPct));
}

function createGarrisonSoldier(
  ctx: SimContext,
  tower: SimTower,
  slotIndex: number,
  spawnAtTower = false,
): SimAlly {
  const def = TOWERS[tower.towerId];
  const garrison = def.garrison!;
  const rally = tower.rallyPoint ?? computeDefaultRallyPoint(ctx, tower);
  const offset = FORMATION_OFFSETS[slotIndex % FORMATION_OFFSETS.length];

  const maxHp = Math.round(garrison.unitHp * (1 + ctx.techMods.barracksHpPct));
  const armor = clamp(garrison.unitArmor + ctx.techMods.barracksArmorAdd, 0, 0.85);

  return {
    instanceId: ctx.nextId('ally'),
    kind: allyKindFromTower(tower.towerId),
    x: spawnAtTower ? tower.x : rally.x + offset.x,
    y: spawnAtTower ? tower.y : rally.y + offset.y,
    hp: maxHp,
    maxHp,
    damage: garrison.unitDamage,
    armor,
    dodgeChance: garrison.unitDodge ?? 0,
    critChance: def.special?.critChance ?? 0,
    critMultiplier: def.special?.critMultiplier ?? 2.0,
    bonusGoldOnKill: def.special?.bonusGoldOnKill ?? 0,
    attackCooldown: garrison.unitAttackCooldown,
    attackTimer: 0,
    rallyX: rally.x,
    rallyY: rally.y,
    slotOffsetX: offset.x,
    slotOffsetY: offset.y,
    towerInstanceId: tower.instanceId,
    selfHealTimer: 4.5,
    holyRallyBuffed: false,
    holyRallyEmitCooldown: 0,
    outOfCombatTimer: 0,
    dead: false,
  };
}

export function initializeBarracksGarrison(ctx: SimContext, tower: SimTower): void {
  const def = TOWERS[tower.towerId];
  if (def.baseType !== 'barracks' || !def.garrison) return;

  tower.rallyPoint = computeDefaultRallyPoint(ctx, tower);
  tower.soldierRespawnTimers = [];

  for (let i = 0; i < def.garrison.unitCount; i++) {
    ctx.allies.push(createGarrisonSoldier(ctx, tower, i, false));
  }
}

export function syncBarracksAfterUpgrade(ctx: SimContext, tower: SimTower): void {
  const def = TOWERS[tower.towerId];
  if (def.baseType !== 'barracks' || !def.garrison) return;

  const garrison = def.garrison;
  const newMaxHp = Math.round(garrison.unitHp * (1 + ctx.techMods.barracksHpPct));
  const newArmor = clamp(garrison.unitArmor + ctx.techMods.barracksArmorAdd, 0, 0.85);
  const newKind = allyKindFromTower(tower.towerId);

  const existing = ctx.allies.filter(
    (a) => !a.dead && a.towerInstanceId === tower.instanceId,
  );
  for (const ally of existing) {
    const ratio = ally.maxHp > 0 ? ally.hp / ally.maxHp : 1;
    ally.kind = newKind;
    ally.maxHp = newMaxHp;
    ally.hp = Math.min(newMaxHp, Math.max(1, Math.round(newMaxHp * Math.max(ratio, 0.65))));
    ally.damage = garrison.unitDamage;
    ally.armor = newArmor;
    ally.dodgeChance = garrison.unitDodge ?? 0;
    ally.critChance = def.special?.critChance ?? 0;
    ally.critMultiplier = def.special?.critMultiplier ?? 2.0;
    ally.bonusGoldOnKill = def.special?.bonusGoldOnKill ?? 0;
    ally.attackCooldown = garrison.unitAttackCooldown;
  }

  // Ensure rally point stays valid for upgraded range
  if (tower.rallyPoint) {
    tower.rallyPoint = clampRallyPoint(tower, tower.rallyPoint);
    for (const ally of existing) {
      ally.rallyX = tower.rallyPoint.x;
      ally.rallyY = tower.rallyPoint.y;
    }
  }
}

export function removeBarracksGarrison(ctx: SimContext, towerInstanceId: string): void {
  for (const ally of ctx.allies) {
    if (ally.towerInstanceId !== towerInstanceId) continue;
    ally.dead = true;
    if (ally.targetEnemyId) {
      const enemy = ctx.enemies.find((e) => e.instanceId === ally.targetEnemyId);
      if (enemy && enemy.engagedById === ally.instanceId) {
        releaseEnemyEngagement(ctx, enemy);
      }
    }
  }
  ctx.allies = ctx.allies.filter((a) => !a.dead);
}

export function setBarracksRallyPoint(
  ctx: SimContext,
  tower: SimTower,
  requested: Vec2,
): boolean {
  const def = TOWERS[tower.towerId];
  if (def.baseType !== 'barracks') return false;

  const clamped = clampRallyPoint(tower, requested);
  tower.rallyPoint = clamped;

  for (const ally of ctx.allies) {
    if (ally.dead || ally.towerInstanceId !== tower.instanceId) continue;
    ally.rallyX = clamped.x;
    ally.rallyY = clamped.y;
    // Disengage current enemy if moving to a new rally point far away
    if (ally.targetEnemyId) {
      const enemy = ctx.enemies.find((e) => e.instanceId === ally.targetEnemyId);
      if (enemy && distance(clamped.x, clamped.y, enemy.x, enemy.y) > SOLDIER_AGGRO_RADIUS) {
        releaseEnemyEngagement(ctx, enemy);
      }
    }
  }

  return true;
}

function findEngageableEnemy(ctx: SimContext, ally: SimAlly): SimEnemy | null {
  let best: SimEnemy | null = null;
  let bestDistSq = SOLDIER_AGGRO_RADIUS * SOLDIER_AGGRO_RADIUS;

  for (const enemy of ctx.enemies) {
    if (enemy.dead || enemy.leaked) continue;
    if (enemy.isFlying || enemy.isUnblockable) continue;
    if (enemy.engagedById && enemy.engagedById !== ally.instanceId) continue;

    const dSq = distanceSq(ally.rallyX, ally.rallyY, enemy.x, enemy.y);
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = enemy;
    }
  }

  return best;
}

export function updateBarracksSystem(ctx: SimContext, dt: number): void {
  // 1. Tick respawn timers for barracks towers
  for (const tower of ctx.towers) {
    const def = TOWERS[tower.towerId];
    if (def.baseType !== 'barracks' || !def.garrison) continue;

    const livingCount = ctx.allies.filter(
      (a) => !a.dead && a.towerInstanceId === tower.instanceId,
    ).length;

    // Queue respawn timers if somehow missing
    const missing = def.garrison.unitCount - livingCount - tower.soldierRespawnTimers.length;
    for (let i = 0; i < missing; i++) {
      tower.soldierRespawnTimers.push(getEffectiveRespawnTime(ctx, def.garrison.respawnTime));
    }

    const remainingTimers: number[] = [];
    for (let i = 0; i < tower.soldierRespawnTimers.length; i++) {
      const next = tower.soldierRespawnTimers[i] - dt;
      if (next <= 0) {
        const slotIdx = (livingCount + i) % def.garrison.unitCount;
        ctx.allies.push(createGarrisonSoldier(ctx, tower, slotIdx, true));
      } else {
        remainingTimers.push(next);
      }
    }
    tower.soldierRespawnTimers = remainingTimers;
  }

  // 2. Update all allies (barracks soldiers + temporary militia)
  for (const ally of ctx.allies) {
    if (ally.dead) continue;

    // Temporary spell militia TTL
    if (ally.ttl !== undefined) {
      ally.ttl -= dt;
      if (ally.ttl <= 0) {
        ally.dead = true;
        if (ally.targetEnemyId) {
          const e = ctx.enemies.find((en) => en.instanceId === ally.targetEnemyId);
          if (e && e.engagedById === ally.instanceId) {
            releaseEnemyEngagement(ctx, e);
          }
        }
        continue;
      }
    }

    // Evaluate HOLY RALLY synergy aura for Paladins near Sir Roland or Mage towers
    const holyRallyActive = evaluateHolyRallyForAlly(ctx, ally, dt);

    // Paladin Keep (barracks_4a): periodic self-healing Holy Light even in combat! (2x with Holy Rally)
    if (ally.kind === 'paladin' && ally.hp < ally.maxHp) {
      ally.selfHealTimer -= dt;
      if (ally.selfHealTimer <= 0) {
        ally.selfHealTimer = 4.5;
        const healAmount = holyRallyActive ? 64 : 32;
        ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
      }
    }

    // Validate current target
    let target: SimEnemy | undefined;
    if (ally.targetEnemyId) {
      target = ctx.enemies.find(
        (e) =>
          e.instanceId === ally.targetEnemyId &&
          !e.dead &&
          !e.leaked &&
          !e.isFlying &&
          !e.isUnblockable,
      );
      if (!target) {
        ally.targetEnemyId = undefined;
      }
    }

    // Acquire a new unengaged ground enemy near rally point
    if (!target) {
      const candidate = findEngageableEnemy(ctx, ally);
      if (candidate) {
        target = candidate;
        ally.targetEnemyId = candidate.instanceId;
        candidate.engagedById = ally.instanceId;
      }
    }

    if (target) {
      ally.outOfCombatTimer = 0;
      const desiredX = target.x + (ally.x >= target.x ? 14 : -14);
      const desiredY = target.y;
      const dist = distance(ally.x, ally.y, desiredX, desiredY);

      if (dist > MELEE_ENGAGE_DIST * 0.6) {
        const step = Math.min(dist, SOLDIER_MOVE_SPEED * dt);
        ally.x += ((desiredX - ally.x) / dist) * step;
        ally.y += ((desiredY - ally.y) / dist) * step;
      } else {
        // Melee combat exchange
        ally.attackTimer -= dt;
        if (ally.attackTimer <= 0) {
          ally.attackTimer = ally.attackCooldown;
          const isCrit = rollCritical(ally.critChance, ctx.rng());
          ctx.events.emit({
            type: 'MELEE_STRIKE',
            attackerId: ally.instanceId,
            attackerKind: 'ally',
            from: { x: ally.x, y: ally.y },
            to: { x: target.x, y: target.y },
            isCrit,
          });
          applyDamageToEnemy(ctx, target, {
            sourceId: ally.instanceId,
            sourceTowerId: ally.towerInstanceId,
            baseDamage: ally.damage,
            damageType: 'physical',
            isCrit,
            critMultiplier: ally.critMultiplier,
            bonusGoldOnKill: ally.bonusGoldOnKill,
          });
        }

        // Enemy strikes back if alive and not stunned
        if (!target.dead && target.stunRemaining <= 0 && target.meleeDamage > 0) {
          target.meleeTimer -= dt;
          if (target.meleeTimer <= 0) {
            target.meleeTimer = target.meleeCooldown;
            ctx.events.emit({
              type: 'MELEE_STRIKE',
              attackerId: target.instanceId,
              attackerKind: 'enemy',
              from: { x: target.x, y: target.y },
              to: { x: ally.x, y: ally.y },
              isBoss: target.isBoss,
            });
            // Assassin dodge check
            const dodged = ally.dodgeChance > 0 && ctx.rng() < ally.dodgeChance;
            if (!dodged) {
              const effectiveArmor = ally.holyRallyBuffed
                ? Math.min(0.85, ally.armor + 0.25)
                : ally.armor;
              const incoming = calculateDamage({
                baseDamage: target.meleeDamage,
                damageType: 'physical',
                targetArmor: effectiveArmor,
                targetMagicResist: 0,
              });
              ally.hp = Math.max(0, ally.hp - incoming.finalDamage);
              if (ally.hp <= 0) {
                ally.dead = true;
                releaseEnemyEngagement(ctx, target);
                // Queue respawn if owned by barracks
                if (ally.towerInstanceId) {
                  const ownerTower = ctx.towers.find(
                    (t) => t.instanceId === ally.towerInstanceId,
                  );
                  if (ownerTower) {
                    const def = TOWERS[ownerTower.towerId];
                    if (def.garrison) {
                      ownerTower.soldierRespawnTimers.push(
                        getEffectiveRespawnTime(ctx, def.garrison.respawnTime),
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
    } else {
      // Return to rally formation & regenerate out of combat
      const homeX = ally.rallyX + ally.slotOffsetX;
      const homeY = ally.rallyY + ally.slotOffsetY;
      const dist = distance(ally.x, ally.y, homeX, homeY);
      if (dist > 2) {
        const step = Math.min(dist, SOLDIER_MOVE_SPEED * dt);
        ally.x += ((homeX - ally.x) / dist) * step;
        ally.y += ((homeY - ally.y) / dist) * step;
      }

      ally.outOfCombatTimer += dt;
      if (ally.outOfCombatTimer >= 2.5 && ally.hp < ally.maxHp) {
        const baseRegen = ally.kind === 'paladin' ? 24 : 12;
        const regenRate = ally.holyRallyBuffed ? baseRegen * 2 : baseRegen;
        ally.hp = Math.min(ally.maxHp, ally.hp + regenRate * dt);
      }
    }
  }

  ctx.allies = ctx.allies.filter((a) => !a.dead);
}
