import {
  HEROES,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  calculateDamage,
} from '@kingdom-bastion/shared';
import type { HeroId, Vec2 } from '@kingdom-bastion/shared';
import type { SimContext, SimEnemy, SimHero } from '../entities/types.js';
import { clamp, distance, distanceSq } from '../math.js';
import { applyDamageToEnemy, releaseEnemyEngagement } from './EconomySystem.js';
import { teleportEnemyBack } from './MovementSystem.js';
import { applyBurn, applySlow, applyStun } from './StatusEffectSystem.js';
import { triggerPostHitSynergies } from './SynergySystem.js';
import { selectTarget } from './TargetingSystem.js';

export function createInitialHero(
  heroId: HeroId,
  spawn: Vec2,
  heroHpDamagePct: number,
): SimHero {
  const def = HEROES[heroId];
  const lvl1 = def.levels[0];
  const lvl2 = def.levels[1];
  const boost = 1 + heroHpDamagePct;
  const maxHp = Math.round(lvl1.maxHp * boost);

  return {
    heroId,
    x: spawn.x,
    y: spawn.y,
    targetX: spawn.x,
    targetY: spawn.y,
    hp: maxHp,
    maxHp,
    damage: Math.round(lvl1.damage * boost),
    armor: lvl1.armor,
    magicResist: lvl1.magicResist,
    attackRate: lvl1.attackRate,
    attackRange: def.attackRange,
    moveSpeed: def.moveSpeed,
    blockCount: def.blockCount,
    canHitAir: def.canHitAir,
    combatStyle: def.combatStyle,
    damageType: def.damageType,
    splashRadius: def.splashRadius ?? 0,
    basicBurnDps: def.basicBurnDps ?? 0,
    basicBurnDuration: def.basicBurnDuration ?? 0,
    level: 1,
    xp: 0,
    nextLevelXp: lvl2 ? lvl2.xpRequired : 0,
    isDead: false,
    respawnRemaining: 0,
    attackTimer: 0,
    attackingTimer: 0,
    skillCooldownRemaining: 0,
    skillCooldownTotal: def.skill.cooldown,
    outOfCombatTimer: 0,
    facingRight: true,
    engagedEnemyIds: [],
  };
}

export function commandMoveHero(ctx: SimContext, pos: Vec2): boolean {
  if (ctx.battleEnded) return false;
  const hero = ctx.hero;
  const tx = clamp(pos.x, 24, LOGICAL_WIDTH - 24);
  const ty = clamp(pos.y, 24, LOGICAL_HEIGHT - 24);

  hero.targetX = tx;
  hero.targetY = ty;
  if (Math.abs(tx - hero.x) > 1) {
    hero.facingRight = tx >= hero.x;
  }

  // Release melee engagements if ordered to move away
  if (distance(hero.x, hero.y, tx, ty) > 16) {
    for (const enemyId of [...hero.engagedEnemyIds]) {
      const enemy = ctx.enemies.find((e) => e.instanceId === enemyId);
      if (enemy) {
        releaseEnemyEngagement(ctx, enemy);
      }
    }
    hero.engagedEnemyIds = [];
  }

  ctx.events.emit({
    type: 'HERO_MOVED',
    heroId: hero.heroId,
    target: { x: tx, y: ty },
  });

  return true;
}

function findNearestLivingEnemyPos(ctx: SimContext, x: number, y: number): Vec2 {
  let best: SimEnemy | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const enemy of ctx.enemies) {
    if (enemy.dead || enemy.leaked) continue;
    const dSq = distanceSq(x, y, enemy.x, enemy.y);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = enemy;
    }
  }
  return best ? { x: best.x, y: best.y } : { x, y };
}

export function castHeroUltimateAction(ctx: SimContext, targetPos?: Vec2): boolean {
  if (ctx.battleEnded || ctx.paused) return false;
  const hero = ctx.hero;
  if (hero.isDead || hero.skillCooldownRemaining > 0) return false;

  const def = HEROES[hero.heroId];
  const skill = def.skill;

  hero.skillCooldownRemaining = hero.skillCooldownTotal;
  hero.attackingTimer = 0.4;
  hero.outOfCombatTimer = 0;

  let center: Vec2;
  if (def.skillTargeting === 'self') {
    center = { x: hero.x, y: hero.y };
  } else if (targetPos) {
    center = {
      x: clamp(targetPos.x, 24, LOGICAL_WIDTH - 24),
      y: clamp(targetPos.y, 24, LOGICAL_HEIGHT - 24),
    };
  } else {
    center = findNearestLivingEnemyPos(ctx, hero.x, hero.y);
  }

  if (Math.abs(center.x - hero.x) > 2) {
    hero.facingRight = center.x >= hero.x;
  }

  const skillRadiusSq = skill.radius * skill.radius;
  const ultDamage = Math.round(hero.damage * skill.damageMultiplier);

  ctx.events.emit({
    type: 'HERO_SKILL_USED',
    heroId: hero.heroId,
    skillName: skill.name,
    position: { x: center.x, y: center.y },
    radius: skill.radius,
  });

  if (hero.heroId === 'sir_roland') {
    // Bastion Slam: AoE damage + 2.5s stun + 40px knockback + slow + self-heal
    for (const enemy of ctx.enemies) {
      if (enemy.dead || enemy.leaked || enemy.isFlying) continue;
      if (distanceSq(center.x, center.y, enemy.x, enemy.y) <= skillRadiusSq) {
        const wasBurning = enemy.burnRemaining > 0 && enemy.burnDps > 0;
        const burnDps = enemy.burnDps;
        const burnRem = enemy.burnRemaining;

        const dealt = applyDamageToEnemy(ctx, enemy, {
          sourceId: `hero_ult:${hero.heroId}`,
          baseDamage: ultDamage,
          damageType: hero.damageType,
        });

        triggerPostHitSynergies({
          ctx,
          enemy,
          hitDamage: dealt,
          sourceId: `hero_ult:${hero.heroId}`,
          sourceHeroId: hero.heroId,
          wasShatter: false,
          wasPoisonedBeforeHit: false,
          wasBurningBeforeHit: wasBurning,
          burnDpsBeforeHit: burnDps,
          burnRemainingBeforeHit: burnRem,
        });

        if (!enemy.dead) {
          applyStun(enemy, 2.5);
          teleportEnemyBack(ctx, enemy, 40);
          if (skill.slowFactor && skill.slowDuration) {
            applySlow(enemy, skill.slowFactor, skill.slowDuration);
          }
        }
      }
    }
    if (skill.healAmount) {
      hero.hp = Math.min(hero.maxHp, hero.hp + skill.healAmount);
    }
  } else if (hero.heroId === 'lyra') {
    // Starfall Volley: heavy magic AoE + slow (hits air + ground)
    for (const enemy of ctx.enemies) {
      if (enemy.dead || enemy.leaked) continue;
      if (distanceSq(center.x, center.y, enemy.x, enemy.y) <= skillRadiusSq) {
        applyDamageToEnemy(ctx, enemy, {
          sourceId: `hero_ult:${hero.heroId}`,
          baseDamage: ultDamage,
          damageType: hero.damageType,
        });
        if (!enemy.dead && skill.slowFactor && skill.slowDuration) {
          applySlow(enemy, skill.slowFactor, skill.slowDuration);
        }
      }
    }
  } else if (hero.heroId === 'ignis') {
    // Phoenix Nova: massive 3.4x magic AoE + burn + lingering 'burn' ground zone
    const burnDps = skill.burnDps ?? 24;
    const burnDuration = skill.burnDuration ?? 4.0;

    for (const enemy of ctx.enemies) {
      if (enemy.dead || enemy.leaked) continue;
      if (distanceSq(center.x, center.y, enemy.x, enemy.y) <= skillRadiusSq) {
        const wasBurning = enemy.burnRemaining > 0 && enemy.burnDps > 0;
        const prevBurnDps = enemy.burnDps;
        const prevBurnRem = enemy.burnRemaining;

        const dealt = applyDamageToEnemy(ctx, enemy, {
          sourceId: `hero_ult:${hero.heroId}`,
          baseDamage: ultDamage,
          damageType: hero.damageType,
        });

        triggerPostHitSynergies({
          ctx,
          enemy,
          hitDamage: dealt,
          sourceId: `hero_ult:${hero.heroId}`,
          sourceHeroId: hero.heroId,
          wasShatter: false,
          wasPoisonedBeforeHit: false,
          wasBurningBeforeHit: wasBurning,
          burnDpsBeforeHit: prevBurnDps,
          burnRemainingBeforeHit: prevBurnRem,
        });

        if (!enemy.dead) {
          applyBurn(enemy, burnDps, burnDuration, `hero:${hero.heroId}`);
        }
      }
    }

    ctx.groundZones.push({
      instanceId: ctx.nextId('zone'),
      kind: 'burn',
      sourceId: `hero:${hero.heroId}`,
      x: center.x,
      y: center.y,
      radius: skill.radius,
      remaining: burnDuration,
      duration: burnDuration,
      dps: burnDps,
      slowFactor: 0,
    });
  }

  return true;
}

function killHero(ctx: SimContext): void {
  const hero = ctx.hero;
  if (hero.isDead) return;
  const def = HEROES[hero.heroId];

  hero.isDead = true;
  hero.hp = 0;
  hero.respawnRemaining = def.respawnTime;
  hero.attackingTimer = 0;

  for (const enemyId of [...hero.engagedEnemyIds]) {
    const enemy = ctx.enemies.find((e) => e.instanceId === enemyId);
    if (enemy) {
      releaseEnemyEngagement(ctx, enemy);
    }
  }
  hero.engagedEnemyIds = [];

  ctx.events.emit({
    type: 'HERO_DIED',
    heroId: hero.heroId,
    respawnTime: def.respawnTime,
  });
}

function performHeroMeleeAttack(ctx: SimContext, hero: SimHero, target: SimEnemy): void {
  const wasBurning = target.burnRemaining > 0 && target.burnDps > 0;
  const burnDps = target.burnDps;
  const burnRem = target.burnRemaining;

  ctx.events.emit({
    type: 'MELEE_STRIKE',
    attackerId: `hero:${hero.heroId}`,
    attackerKind: 'hero',
    from: { x: hero.x, y: hero.y },
    to: { x: target.x, y: target.y },
  });

  const dealt = applyDamageToEnemy(ctx, target, {
    sourceId: `hero:${hero.heroId}`,
    baseDamage: hero.damage,
    damageType: hero.damageType,
    isHeroBasicAttack: true,
  });

  triggerPostHitSynergies({
    ctx,
    enemy: target,
    hitDamage: dealt,
    sourceId: `hero:${hero.heroId}`,
    sourceHeroId: hero.heroId,
    wasShatter: false,
    wasPoisonedBeforeHit: false,
    wasBurningBeforeHit: wasBurning,
    burnDpsBeforeHit: burnDps,
    burnRemainingBeforeHit: burnRem,
  });
}

export function updateHeroSystem(ctx: SimContext, dt: number): void {
  const hero = ctx.hero;
  const def = HEROES[hero.heroId];

  // Handle respawn countdown when dead
  if (hero.isDead) {
    hero.respawnRemaining = Math.max(0, hero.respawnRemaining - dt);
    if (hero.respawnRemaining <= 0) {
      hero.isDead = false;
      hero.hp = hero.maxHp;
      hero.x = hero.targetX;
      hero.y = hero.targetY;
      hero.attackTimer = 0;
      hero.skillCooldownRemaining = 0;
      hero.outOfCombatTimer = 0;
      ctx.events.emit({
        type: 'HERO_RESPAWNED',
        heroId: hero.heroId,
        position: { x: hero.x, y: hero.y },
      });
    }
    return;
  }

  if (hero.attackTimer > 0) {
    hero.attackTimer = Math.max(0, hero.attackTimer - dt);
  }
  if (hero.attackingTimer > 0) {
    hero.attackingTimer = Math.max(0, hero.attackingTimer - dt);
  }
  if (hero.skillCooldownRemaining > 0) {
    hero.skillCooldownRemaining = Math.max(0, hero.skillCooldownRemaining - dt);
  }

  // 1. Move toward player-set target destination
  const distToTarget = distance(hero.x, hero.y, hero.targetX, hero.targetY);
  if (distToTarget > 0.5) {
    const step = hero.moveSpeed * dt;
    if (distToTarget <= step) {
      hero.x = hero.targetX;
      hero.y = hero.targetY;
    } else {
      const nx = (hero.targetX - hero.x) / distToTarget;
      const ny = (hero.targetY - hero.y) / distToTarget;
      hero.x += nx * step;
      hero.y += ny * step;
      if (Math.abs(nx) > 0.05) {
        hero.facingRight = nx >= 0;
      }
      hero.outOfCombatTimer += dt;
      return;
    }
  }

  // 2. Prune dead/leaked engaged enemies
  hero.engagedEnemyIds = hero.engagedEnemyIds.filter((id) => {
    const e = ctx.enemies.find((en) => en.instanceId === id);
    return Boolean(e && !e.dead && !e.leaked && e.engagedById === 'hero');
  });

  // 3. Melee hero (Sir Roland): engage up to blockCount nearby ground enemies
  if (hero.combatStyle === 'melee' && hero.blockCount > 0) {
    const engageRadius = Math.max(68, hero.attackRange + 28);
    const engageRadiusSq = engageRadius * engageRadius;
    if (hero.engagedEnemyIds.length < hero.blockCount) {
      for (const enemy of ctx.enemies) {
        if (hero.engagedEnemyIds.length >= hero.blockCount) break;
        if (enemy.dead || enemy.leaked || enemy.isFlying || enemy.isUnblockable) continue;
        if (enemy.engagedById) continue;
        if (distanceSq(hero.x, hero.y, enemy.x, enemy.y) <= engageRadiusSq) {
          enemy.engagedById = 'hero';
          hero.engagedEnemyIds.push(enemy.instanceId);
        }
      }
    }

    const engagedEnemies: SimEnemy[] = hero.engagedEnemyIds
      .map((id) => ctx.enemies.find((e) => e.instanceId === id))
      .filter((e): e is SimEnemy => Boolean(e && !e.dead && !e.leaked));

    if (engagedEnemies.length > 0) {
      hero.outOfCombatTimer = 0;
      const primary = engagedEnemies[0];
      hero.facingRight = primary.x >= hero.x;

      if (hero.attackTimer <= 0) {
        hero.attackTimer = 1 / Math.max(0.2, hero.attackRate);
        hero.attackingTimer = 0.25;
        performHeroMeleeAttack(ctx, hero, primary);
      }

      // Engaged enemies counter-attack Sir Roland
      for (const enemy of engagedEnemies) {
        if (enemy.dead || enemy.stunRemaining > 0 || enemy.meleeDamage <= 0) continue;
        enemy.meleeTimer -= dt;
        if (enemy.meleeTimer <= 0) {
          enemy.meleeTimer = enemy.meleeCooldown;
          ctx.events.emit({
            type: 'MELEE_STRIKE',
            attackerId: enemy.instanceId,
            attackerKind: 'enemy',
            from: { x: enemy.x, y: enemy.y },
            to: { x: hero.x, y: hero.y },
            isBoss: enemy.isBoss,
          });
          const incoming = calculateDamage({
            baseDamage: enemy.meleeDamage,
            damageType: 'physical',
            targetArmor: hero.armor,
            targetMagicResist: hero.magicResist,
          });
          hero.hp = Math.max(0, hero.hp - incoming.finalDamage);
          if (hero.hp <= 0) {
            killHero(ctx);
            return;
          }
        }
      }
      return;
    }
  }

  // 4. Ranged heroes (Lyra, Ignis) or Melee hero attacking nearby enemy in attackRange
  const target = selectTarget(
    ctx.enemies,
    hero.x,
    hero.y,
    hero.attackRange,
    hero.canHitAir,
    'first',
  );

  if (target) {
    hero.outOfCombatTimer = 0;
    hero.facingRight = target.x >= hero.x;

    if (hero.attackTimer <= 0) {
      hero.attackTimer = 1 / Math.max(0.2, hero.attackRate);
      hero.attackingTimer = 0.25;

      if (hero.combatStyle === 'ranged') {
        const isIgnis = hero.heroId === 'ignis';
        const speed = isIgnis ? 480 : 580;
        const dx = target.x - hero.x;
        const dy = target.y - hero.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const angle = Math.atan2(dy, dx);
        const projId = ctx.nextId('proj');
        const projKind = isIgnis
          ? 'fireball'
          : def.projectileKey === 'proj.arrow'
            ? 'arrow'
            : 'magic_bolt';
        const projectileKey = isIgnis
          ? 'proj.fireball'
          : (def.projectileKey ?? 'proj.magic_bolt');

        ctx.projectiles.push({
          instanceId: projId,
          kind: projKind,
          sourceId: `hero:${hero.heroId}`,
          sourceHeroId: hero.heroId,
          targetEnemyId: target.instanceId,
          x: hero.x,
          y: hero.y,
          targetX: target.x,
          targetY: target.y,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          speed,
          angle,
          damage: hero.damage,
          damageType: hero.damageType,
          armorPierce: 0,
          isCrit: false,
          critMultiplier: 1,
          executeChance: 0,
          splashRadius: hero.splashRadius,
          canHitAir: hero.canHitAir,
          poisonDps: 0,
          poisonDuration: 0,
          burnDps: hero.basicBurnDps,
          burnDuration: hero.basicBurnDuration,
          slowFactor: 0,
          slowDuration: 0,
          freezeDuration: 0,
          teleportBackDist: 0,
          done: false,
        });
        ctx.events.emit({
          type: 'PROJECTILE_FIRED',
          projectileId: projId,
          sourceId: `hero:${hero.heroId}`,
          targetId: target.instanceId,
          from: { x: hero.x, y: hero.y },
          to: { x: target.x, y: target.y },
          projectileKey,
          sfxKey: 'sfx.magic',
          angle,
        });
      } else {
        performHeroMeleeAttack(ctx, hero, target);
      }
    }
  } else {
    // Out-of-combat HP regeneration
    hero.outOfCombatTimer += dt;
    if (hero.outOfCombatTimer >= 2.5 && hero.hp < hero.maxHp) {
      hero.hp = Math.min(hero.maxHp, hero.hp + def.outOfCombatRegen * dt);
    }
  }
}
