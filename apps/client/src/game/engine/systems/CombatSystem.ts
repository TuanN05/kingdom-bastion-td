import {
  TOWERS,
  calculateSplashMultiplier,
  rollCritical,
} from '@kingdom-bastion/shared';
import type { Vec2 } from '@kingdom-bastion/shared';
import type { RenderProjectileKind } from '../contracts.js';
import type {
  SimContext,
  SimEnemy,
  SimProjectile,
  SimTower,
} from '../entities/types.js';
import { distance, distanceSq } from '../math.js';
import { applyDamageToEnemy } from './EconomySystem.js';
import { teleportEnemyBack } from './MovementSystem.js';
import { applyBurn, applyPoison, applySlow, applyStun } from './StatusEffectSystem.js';
import { isShatterEligible, triggerPostHitSynergies } from './SynergySystem.js';
import {
  getEffectiveSplashRadius,
  getEffectiveTowerAttackRate,
  getEffectiveTowerDamage,
  getEffectiveTowerRange,
  selectTarget,
} from './TargetingSystem.js';

function projectileKindFromKey(key: string | null): RenderProjectileKind {
  switch (key) {
    case 'proj.venom_arrow':
      return 'venom_arrow';
    case 'proj.magic_bolt':
      return 'magic_bolt';
    case 'proj.frost_bolt':
      return 'frost_bolt';
    case 'proj.cannonball':
      return 'cannonball';
    case 'proj.lightning':
      return 'lightning';
    case 'proj.acid_flask':
      return 'acid_flask';
    case 'proj.sun_beam':
      return 'sun_beam';
    case 'proj.arrow':
    default:
      return 'arrow';
  }
}

function fireTowerAtTarget(
  ctx: SimContext,
  tower: SimTower,
  target: SimEnemy,
  shotIndex: number,
): void {
  const def = TOWERS[tower.towerId];
  const baseDamage = getEffectiveTowerDamage(ctx, tower);
  const special = def.special;

  // Compute crit chance (base + archer tech tree bonus)
  let critChance = special?.critChance ?? 0;
  if (def.baseType === 'archer' && ctx.techMods.archerCritChanceAdd > 0) {
    critChance += ctx.techMods.archerCritChanceAdd;
  }
  const isCrit = rollCritical(critChance, ctx.rng());
  const critMultiplier = special?.critMultiplier ?? 2.0;

  tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);

  // Chain Lightning towers: Tesla Coil (artillery_4b) AND Storm Conduit (tesla_1..4b)
  if (special?.chainCount && special.chainCount > 0) {
    const chainCount = special.chainCount;
    const chainRange = special.chainRange ?? 115;
    const chainFalloff = special.chainFalloff ?? 0.85;
    const hitIds = new Set<string>();
    const chainPoints: Vec2[] = [{ x: tower.x, y: tower.y }];

    let current: SimEnemy | null = target;
    let bounceMult = 1;

    for (let bounce = 0; bounce < chainCount && current; bounce++) {
      hitIds.add(current.instanceId);
      chainPoints.push({ x: current.x, y: current.y });

      const burnDps = (special.burnDps ?? 0) + ctx.techMods.artilleryBurnDpsAdd;
      const wasChilledBeforeHit =
        (current.slowRemaining > 0 && current.slowFactor > 0) ||
        current.stunRemaining > 0;
      const wasPoisonedBeforeHit = current.poisonRemaining > 0 && current.poisonDps > 0;
      const wasBurningBeforeHit = current.burnRemaining > 0 && current.burnDps > 0;
      const burnDpsBeforeHit = current.burnDps;
      const burnRemainingBeforeHit = current.burnRemaining;

      const dealt = applyDamageToEnemy(ctx, current, {
        sourceId: tower.instanceId,
        sourceTowerId: tower.instanceId,
        baseDamage,
        damageType: def.damageType,
        armorPierce: special.armorPierce ?? 0,
        isCrit,
        critMultiplier,
        damageMultiplier: bounceMult,
        bonusGoldOnKill: special.bonusGoldOnKill ?? 0,
      });

      triggerPostHitSynergies({
        ctx,
        enemy: current,
        hitDamage: dealt,
        sourceId: tower.instanceId,
        sourceTowerId: tower.instanceId,
        sourceTowerType: tower.towerId,
        wasShatter: false,
        wasChilledBeforeHit,
        wasPoisonedBeforeHit,
        wasBurningBeforeHit,
        burnDpsBeforeHit,
        burnRemainingBeforeHit,
      });

      if (!current.dead) {
        if (burnDps > 0) {
          applyBurn(current, burnDps, 3.0, tower.instanceId);
        }
        if (special.slowFactor && special.slowDuration) {
          applySlow(current, special.slowFactor, special.slowDuration);
        }
      }

      // Find next nearest enemy within chainRange (including flying!)
      let nextTarget: SimEnemy | null = null;
      let bestDistSq = chainRange * chainRange;
      for (const candidate of ctx.enemies) {
        if (candidate.dead || candidate.leaked || hitIds.has(candidate.instanceId)) continue;
        const dSq = distanceSq(current.x, current.y, candidate.x, candidate.y);
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          nextTarget = candidate;
        }
      }

      current = nextTarget;
      bounceMult *= chainFalloff;
    }

    const projId = ctx.nextId('proj');
    const lastPt = chainPoints[chainPoints.length - 1] ?? { x: target.x, y: target.y };
    ctx.projectiles.push({
      instanceId: projId,
      kind: 'lightning',
      sourceId: tower.instanceId,
      sourceTowerId: tower.instanceId,
      targetEnemyId: target.instanceId,
      x: tower.x,
      y: tower.y,
      targetX: lastPt.x,
      targetY: lastPt.y,
      vx: 0,
      vy: 0,
      speed: 0,
      angle: tower.angle,
      damage: 0,
      damageType: def.damageType,
      armorPierce: 0,
      isCrit: false,
      critMultiplier: 1,
      executeChance: 0,
      splashRadius: 0,
      canHitAir: true,
      poisonDps: 0,
      poisonDuration: 0,
      burnDps: 0,
      burnDuration: 0,
      slowFactor: 0,
      slowDuration: 0,
      freezeDuration: 0,
      teleportBackDist: 0,
      visualTtl: 0.22,
      chainPoints,
      done: false,
    });

    ctx.events.emit({
      type: 'PROJECTILE_FIRED',
      projectileId: projId,
      sourceId: tower.instanceId,
      targetId: target.instanceId,
      from: { x: tower.x, y: tower.y },
      to: { x: target.x, y: target.y },
      projectileKey: def.projectileKey ?? 'proj.lightning',
      sfxKey: def.sfxKey,
      towerId: tower.towerId,
      angle: tower.angle,
    });
    return;
  }

  // Standard projectile towers + Tier-4 specials
  const splashRadius = getEffectiveSplashRadius(ctx, tower);
  const baseBurnDps = special?.burnDps ?? 0;
  const techBurnDps =
    def.baseType === 'artillery' ||
    def.baseType === 'tesla' ||
    def.baseType === 'alchemist'
      ? ctx.techMods.artilleryBurnDpsAdd
      : 0;
  const totalBurnDps = baseBurnDps + techBurnDps;
  const burnDuration =
    totalBurnDps > 0 ? (special?.burnDuration ?? 3.0) : 0;

  // Periodic T4 specials:
  // - Arcane Spire (mage_4a): every 4th shot teleports non-boss target back 110px
  const teleportBackDist =
    tower.towerId === 'mage_4a' && shotIndex % 4 === 0 ? 110 : 0;

  // - Frost Sanctum (mage_4b) & Cryo Sovereign (frost_4a): every 3rd shot freezes targets for 1.2s + spawns frost ground zone
  const isFrostFreezeShot =
    (tower.towerId === 'mage_4b' || tower.towerId === 'frost_4a') &&
    shotIndex % 3 === 0;
  const freezeDuration = isFrostFreezeShot ? 1.2 : 0;

  // - Hellfire Mortar (artillery_4a) & Wildfire Chemist (alchemist_4b): leave lingering burn ground zone
  const isBurnZoneTower =
    tower.towerId === 'artillery_4a' || tower.towerId === 'alchemist_4b';
  const spawnZoneKind = isBurnZoneTower
    ? 'burn'
    : isFrostFreezeShot
      ? 'frost'
      : undefined;
  const spawnZoneDuration = isBurnZoneTower
    ? (special?.burnDuration ?? 4.0)
    : isFrostFreezeShot
      ? 2.5
      : undefined;

  const speed = Math.max(120, def.projectileSpeed);
  const dx = target.x - tower.x;
  const dy = target.y - tower.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const projId = ctx.nextId('proj');

  const projectile: SimProjectile = {
    instanceId: projId,
    kind: projectileKindFromKey(def.projectileKey),
    sourceId: tower.instanceId,
    sourceTowerId: tower.instanceId,
    sourceTowerType: tower.towerId,
    // Artillery targets ground position at time of firing; homing towers track target enemy
    targetEnemyId: def.baseType === 'artillery' ? undefined : target.instanceId,
    x: tower.x,
    y: tower.y,
    targetX: target.x,
    targetY: target.y,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    speed,
    angle: Math.atan2(dy, dx),
    damage: baseDamage,
    damageType: def.damageType,
    armorPierce: special?.armorPierce ?? 0,
    isCrit,
    critMultiplier,
    executeChance: special?.executeChance ?? 0,
    bonusGoldOnKill: special?.bonusGoldOnKill ?? 0,
    splashRadius,
    canHitAir: def.canHitAir,
    poisonDps: special?.poisonDps ?? 0,
    poisonDuration: special?.poisonDuration ?? 0,
    burnDps: totalBurnDps,
    burnDuration,
    slowFactor: special?.slowFactor ?? 0,
    slowDuration: special?.slowDuration ?? 0,
    freezeDuration,
    teleportBackDist,
    spawnZoneKind,
    spawnZoneDuration,
    done: false,
  };

  ctx.projectiles.push(projectile);

  ctx.events.emit({
    type: 'PROJECTILE_FIRED',
    projectileId: projId,
    sourceId: tower.instanceId,
    targetId: target.instanceId,
    from: { x: tower.x, y: tower.y },
    to: { x: target.x, y: target.y },
    projectileKey: def.projectileKey ?? 'proj.arrow',
    sfxKey: def.sfxKey,
    towerId: tower.towerId,
    angle: tower.angle,
  });
}

function resolveProjectileImpact(ctx: SimContext, proj: SimProjectile): void {
  const impactX = proj.targetX;
  const impactY = proj.targetY;

  // Spawn ground zone if configured (Hellfire Mortar burn zone, Frost Sanctum frost zone, Meteor burn/crater)
  if (proj.spawnZoneKind && proj.spawnZoneDuration && proj.spawnZoneDuration > 0) {
    ctx.groundZones.push({
      instanceId: ctx.nextId('zone'),
      kind: proj.spawnZoneKind,
      sourceId: proj.sourceId,
      x: impactX,
      y: impactY,
      radius: Math.max(40, proj.splashRadius),
      remaining: proj.spawnZoneDuration,
      duration: proj.spawnZoneDuration,
      dps: proj.spawnZoneKind === 'burn' ? proj.burnDps : 0,
      slowFactor: proj.spawnZoneKind === 'frost' ? proj.slowFactor : 0,
    });
  }

  // Meteor strike also leaves a visual impact crater
  if (proj.kind === 'meteor') {
    ctx.groundZones.push({
      instanceId: ctx.nextId('zone'),
      kind: 'meteor_impact',
      sourceId: proj.sourceId,
      x: impactX,
      y: impactY,
      radius: Math.max(55, proj.splashRadius),
      remaining: 1.0,
      duration: 1.0,
      dps: 0,
      slowFactor: 0,
    });
  }

  // AOE Splash impact
  if (proj.splashRadius > 0) {
    for (const enemy of ctx.enemies) {
      if (enemy.dead || enemy.leaked) continue;
      if (enemy.isFlying && !proj.canHitAir) continue;
      const dist = distance(impactX, impactY, enemy.x, enemy.y);
      if (dist > proj.splashRadius + enemy.radius) continue;

      const effectiveDist = Math.max(0, dist - enemy.radius * 0.5);
      const splashMult = calculateSplashMultiplier(effectiveDist, proj.splashRadius);
      if (splashMult <= 0) continue;

      const wasShatter = isShatterEligible(enemy, proj.sourceTowerType);
      const wasPoisonedBeforeHit = enemy.poisonRemaining > 0 && enemy.poisonDps > 0;
      const wasBurningBeforeHit = enemy.burnRemaining > 0 && enemy.burnDps > 0;
      const burnDpsBeforeHit = enemy.burnDps;
      const burnRemainingBeforeHit = enemy.burnRemaining;

      const dealt = applyDamageToEnemy(ctx, enemy, {
        sourceId: proj.sourceId,
        sourceTowerId: proj.sourceTowerId,
        baseDamage: proj.damage,
        damageType: proj.damageType,
        armorPierce: proj.armorPierce,
        isCrit: proj.isCrit,
        critMultiplier: proj.critMultiplier,
        damageMultiplier: wasShatter ? splashMult * 1.45 : splashMult,
        bonusGoldOnKill: proj.bonusGoldOnKill ?? 0,
        isHeroBasicAttack: Boolean(proj.sourceHeroId),
      });

      triggerPostHitSynergies({
        ctx,
        enemy,
        hitDamage: dealt,
        sourceId: proj.sourceId,
        sourceTowerId: proj.sourceTowerId,
        sourceTowerType: proj.sourceTowerType,
        sourceHeroId: proj.sourceHeroId,
        wasShatter,
        wasPoisonedBeforeHit,
        wasBurningBeforeHit,
        burnDpsBeforeHit,
        burnRemainingBeforeHit,
      });

      if (!enemy.dead) {
        if (proj.poisonDps > 0 && proj.poisonDuration > 0) {
          applyPoison(enemy, proj.poisonDps, proj.poisonDuration, proj.sourceTowerId ?? proj.sourceId);
        }
        if (proj.burnDps > 0 && proj.burnDuration > 0) {
          applyBurn(enemy, proj.burnDps, proj.burnDuration, proj.sourceTowerId ?? proj.sourceId);
        }
        if (proj.slowFactor > 0 && proj.slowDuration > 0) {
          applySlow(enemy, proj.slowFactor, proj.slowDuration);
        }
        if (proj.freezeDuration > 0) {
          applyStun(enemy, proj.freezeDuration);
        }
      }
    }
    return;
  }

  // Single-target impact
  const target = proj.targetEnemyId
    ? ctx.enemies.find((e) => e.instanceId === proj.targetEnemyId && !e.dead && !e.leaked)
    : undefined;

  if (!target) return;

  const executeTriggered =
    proj.executeChance > 0 && !target.isBoss && ctx.rng() < proj.executeChance;

  const wasShatter = isShatterEligible(target, proj.sourceTowerType);
  const wasPoisonedBeforeHit = target.poisonRemaining > 0 && target.poisonDps > 0;
  const wasBurningBeforeHit = target.burnRemaining > 0 && target.burnDps > 0;
  const burnDpsBeforeHit = target.burnDps;
  const burnRemainingBeforeHit = target.burnRemaining;

  const dealt = applyDamageToEnemy(ctx, target, {
    sourceId: proj.sourceId,
    sourceTowerId: proj.sourceTowerId,
    baseDamage: proj.damage,
    damageType: proj.damageType,
    armorPierce: proj.armorPierce,
    isCrit: proj.isCrit,
    critMultiplier: proj.critMultiplier,
    damageMultiplier: wasShatter ? 1.45 : 1,
    bonusGoldOnKill: proj.bonusGoldOnKill ?? 0,
    instantExecute: executeTriggered,
    isHeroBasicAttack: Boolean(proj.sourceHeroId),
  });

  triggerPostHitSynergies({
    ctx,
    enemy: target,
    hitDamage: dealt,
    sourceId: proj.sourceId,
    sourceTowerId: proj.sourceTowerId,
    sourceTowerType: proj.sourceTowerType,
    sourceHeroId: proj.sourceHeroId,
    wasShatter,
    wasPoisonedBeforeHit,
    wasBurningBeforeHit,
    burnDpsBeforeHit,
    burnRemainingBeforeHit,
  });

  if (!target.dead) {
    if (proj.poisonDps > 0 && proj.poisonDuration > 0) {
      applyPoison(target, proj.poisonDps, proj.poisonDuration, proj.sourceTowerId ?? proj.sourceId);
    }
    if (proj.burnDps > 0 && proj.burnDuration > 0) {
      applyBurn(target, proj.burnDps, proj.burnDuration, proj.sourceTowerId ?? proj.sourceId);
    }
    if (proj.slowFactor > 0 && proj.slowDuration > 0) {
      applySlow(target, proj.slowFactor, proj.slowDuration);
    }
    if (proj.freezeDuration > 0) {
      applyStun(target, proj.freezeDuration);
    }
    if (proj.teleportBackDist > 0) {
      teleportEnemyBack(ctx, target, proj.teleportBackDist);
    }
  }
}

export function updateCombatSystem(ctx: SimContext, dt: number): void {
  // 1. Tower firing loop
  for (const tower of ctx.towers) {
    const def = TOWERS[tower.towerId];
    if (def.baseType === 'barracks') continue;

    // Stunned by boss warlord -> cannot attack
    if (tower.stunnedUntil > ctx.elapsedTime) continue;

    if (tower.attackCooldown > 0) {
      tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);
    }
    if (tower.attackCooldown > 0) continue;

    const rate = getEffectiveTowerAttackRate(ctx, tower);
    if (rate <= 0) continue;

    const range = getEffectiveTowerRange(ctx, tower);
    const primary = selectTarget(
      ctx.enemies,
      tower.x,
      tower.y,
      range,
      def.canHitAir,
      tower.priority,
    );

    if (!primary) continue;

    tower.shotsFired += 1;
    const cooldownTotal = 1 / rate;
    tower.attackCooldown = cooldownTotal;
    tower.attackCooldownTotal = cooldownTotal;

    fireTowerAtTarget(ctx, tower, primary, tower.shotsFired);

    // Venom Ranger (archer_4b) multi-shot: fires a second venom arrow at another target in range
    if (tower.towerId === 'archer_4b') {
      const secondary = selectTarget(
        ctx.enemies,
        tower.x,
        tower.y,
        range,
        def.canHitAir,
        tower.priority,
        new Set([primary.instanceId]),
      );
      if (secondary) {
        fireTowerAtTarget(ctx, tower, secondary, tower.shotsFired);
      }
    }
  }

  // 2. Projectile flight & impact
  for (const proj of ctx.projectiles) {
    if (proj.done) continue;

    // Delayed launch (staggered meteors)
    if (proj.delayRemaining && proj.delayRemaining > 0) {
      proj.delayRemaining -= dt;
      continue;
    }

    // Purely visual projectiles (chain lightning arc)
    if (proj.visualTtl !== undefined) {
      proj.visualTtl -= dt;
      if (proj.visualTtl <= 0) {
        proj.done = true;
      }
      continue;
    }

    // Update target coordinates if homing onto living target
    if (proj.targetEnemyId) {
      const target = ctx.enemies.find(
        (e) => e.instanceId === proj.targetEnemyId && !e.dead && !e.leaked,
      );
      if (target) {
        proj.targetX = target.x;
        proj.targetY = target.y;
      }
    }

    const dx = proj.targetX - proj.x;
    const dy = proj.targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = proj.speed * dt;

    if (dist <= step || dist <= 4) {
      proj.x = proj.targetX;
      proj.y = proj.targetY;
      proj.done = true;
      resolveProjectileImpact(ctx, proj);
    } else {
      const nx = dx / dist;
      const ny = dy / dist;
      proj.vx = nx * proj.speed;
      proj.vy = ny * proj.speed;
      proj.angle = Math.atan2(ny, nx);
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
    }
  }

  ctx.projectiles = ctx.projectiles.filter((p) => !p.done);
}
