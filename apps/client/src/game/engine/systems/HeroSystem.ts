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
import { applySlow } from './StatusEffectSystem.js';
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

      // Auto-cast signature Bastion Slam when ready
      if (hero.skillCooldownRemaining <= 0) {
        hero.skillCooldownRemaining = def.skill.cooldown;
        hero.attackingTimer = 0.35;
        ctx.events.emit({
          type: 'HERO_SKILL_USED',
          heroId: hero.heroId,
          skillName: def.skill.name,
          position: { x: hero.x, y: hero.y },
          radius: def.skill.radius,
        });
        const skillRadiusSq = def.skill.radius * def.skill.radius;
        for (const enemy of ctx.enemies) {
          if (enemy.dead || enemy.leaked || enemy.isFlying) continue;
          if (distanceSq(hero.x, hero.y, enemy.x, enemy.y) <= skillRadiusSq) {
            applyDamageToEnemy(ctx, enemy, {
              sourceId: `hero:${hero.heroId}`,
              baseDamage: Math.round(hero.damage * def.skill.damageMultiplier),
              damageType: hero.damageType,
            });
            if (!enemy.dead && def.skill.slowFactor && def.skill.slowDuration) {
              applySlow(enemy, def.skill.slowFactor, def.skill.slowDuration);
            }
          }
        }
        if (def.skill.healAmount) {
          hero.hp = Math.min(hero.maxHp, hero.hp + def.skill.healAmount);
        }
      } else if (hero.attackTimer <= 0) {
        hero.attackTimer = 1 / Math.max(0.2, hero.attackRate);
        hero.attackingTimer = 0.25;
        ctx.events.emit({
          type: 'MELEE_STRIKE',
          attackerId: `hero:${hero.heroId}`,
          attackerKind: 'hero',
          from: { x: hero.x, y: hero.y },
          to: { x: primary.x, y: primary.y },
        });
        applyDamageToEnemy(ctx, primary, {
          sourceId: `hero:${hero.heroId}`,
          baseDamage: hero.damage,
          damageType: hero.damageType,
        });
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

  // 4. Ranged hero (Lyra) or Melee hero attacking nearby enemy in attackRange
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

    // Auto-cast signature skill (Starfall Volley for Lyra) when ready
    if (hero.combatStyle === 'ranged' && hero.skillCooldownRemaining <= 0) {
      hero.skillCooldownRemaining = def.skill.cooldown;
      hero.attackingTimer = 0.35;
      ctx.events.emit({
        type: 'HERO_SKILL_USED',
        heroId: hero.heroId,
        skillName: def.skill.name,
        position: { x: target.x, y: target.y },
        radius: def.skill.radius,
      });
      const skillRadiusSq = def.skill.radius * def.skill.radius;
      for (const enemy of ctx.enemies) {
        if (enemy.dead || enemy.leaked) continue;
        if (distanceSq(target.x, target.y, enemy.x, enemy.y) <= skillRadiusSq) {
          applyDamageToEnemy(ctx, enemy, {
            sourceId: `hero:${hero.heroId}`,
            baseDamage: Math.round(hero.damage * def.skill.damageMultiplier),
            damageType: hero.damageType,
          });
          if (!enemy.dead && def.skill.slowFactor && def.skill.slowDuration) {
            applySlow(enemy, def.skill.slowFactor, def.skill.slowDuration);
          }
        }
      }
      return;
    }

    if (hero.attackTimer <= 0) {
      hero.attackTimer = 1 / Math.max(0.2, hero.attackRate);
      hero.attackingTimer = 0.25;

      if (hero.combatStyle === 'ranged') {
        const speed = 580;
        const dx = target.x - hero.x;
        const dy = target.y - hero.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const projId = ctx.nextId('proj');
        ctx.projectiles.push({
          instanceId: projId,
          kind: def.projectileKey === 'proj.arrow' ? 'arrow' : 'magic_bolt',
          sourceId: `hero:${hero.heroId}`,
          targetEnemyId: target.instanceId,
          x: hero.x,
          y: hero.y,
          targetX: target.x,
          targetY: target.y,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          speed,
          angle: Math.atan2(dy, dx),
          damage: hero.damage,
          damageType: hero.damageType,
          armorPierce: 0,
          isCrit: false,
          critMultiplier: 1,
          executeChance: 0,
          splashRadius: 0,
          canHitAir: hero.canHitAir,
          poisonDps: 0,
          poisonDuration: 0,
          burnDps: 0,
          burnDuration: 0,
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
          projectileKey: def.projectileKey ?? 'proj.magic_bolt',
          sfxKey: 'sfx.magic',
          angle: Math.atan2(dy, dx),
        });
      } else {
        ctx.events.emit({
          type: 'MELEE_STRIKE',
          attackerId: `hero:${hero.heroId}`,
          attackerKind: 'hero',
          from: { x: hero.x, y: hero.y },
          to: { x: target.x, y: target.y },
        });
        applyDamageToEnemy(ctx, target, {
          sourceId: `hero:${hero.heroId}`,
          baseDamage: hero.damage,
          damageType: hero.damageType,
        });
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
