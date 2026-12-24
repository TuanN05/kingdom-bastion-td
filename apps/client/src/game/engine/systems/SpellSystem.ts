import { LOGICAL_HEIGHT, LOGICAL_WIDTH, SPELLS } from '@kingdom-bastion/shared';
import type { SpellId, Vec2 } from '@kingdom-bastion/shared';
import type { SimContext, SimSpellCooldown } from '../entities/types.js';
import { clamp } from '../math.js';

export function createInitialSpells(
  spellCooldownPct: number,
): Record<SpellId, SimSpellCooldown> {
  const cdMult = Math.max(0.3, 1 + spellCooldownPct);
  const reinfCd = Number((SPELLS.reinforcements.cooldown * cdMult).toFixed(2));
  const meteorCd = Number((SPELLS.meteor_strike.cooldown * cdMult).toFixed(2));

  return {
    reinforcements: {
      spellId: 'reinforcements',
      cooldownRemaining: 0,
      cooldownTotal: reinfCd,
    },
    meteor_strike: {
      spellId: 'meteor_strike',
      cooldownRemaining: 0,
      cooldownTotal: meteorCd,
    },
  };
}

export function updateSpellSystem(ctx: SimContext, dt: number): void {
  for (const state of Object.values(ctx.spells)) {
    if (state.cooldownRemaining > 0) {
      state.cooldownRemaining = Math.max(0, state.cooldownRemaining - dt);
    }
  }
}

export function castSpellAction(
  ctx: SimContext,
  spellId: SpellId,
  targetPos: Vec2,
): boolean {
  if (ctx.battleEnded || ctx.paused) return false;
  const def = SPELLS[spellId];
  const state = ctx.spells[spellId];
  if (!def || !state || state.cooldownRemaining > 0) return false;

  const tx = clamp(targetPos.x, 24, LOGICAL_WIDTH - 24);
  const ty = clamp(targetPos.y, 24, LOGICAL_HEIGHT - 24);

  state.cooldownRemaining = state.cooldownTotal;

  if (spellId === 'reinforcements' && def.summon) {
    const spec = def.summon;
    const offsets: Vec2[] = [
      { x: -16, y: 0 },
      { x: 16, y: 0 },
    ];
    const hpBoost = 1 + ctx.techMods.barracksHpPct * 0.5;
    const maxHp = Math.round(spec.unitHp * hpBoost);

    for (let i = 0; i < spec.unitCount; i++) {
      const offset = offsets[i % offsets.length];
      ctx.allies.push({
        instanceId: ctx.nextId('militia'),
        kind: 'militia',
        x: clamp(tx + offset.x, 20, LOGICAL_WIDTH - 20),
        y: clamp(ty + offset.y, 20, LOGICAL_HEIGHT - 20),
        hp: maxHp,
        maxHp,
        damage: spec.unitDamage,
        armor: spec.unitArmor,
        dodgeChance: 0,
        critChance: 0,
        critMultiplier: 1,
        bonusGoldOnKill: 0,
        attackCooldown: spec.unitAttackCooldown,
        attackTimer: 0,
        rallyX: tx,
        rallyY: ty,
        slotOffsetX: offset.x,
        slotOffsetY: offset.y,
        ttl: spec.duration,
        selfHealTimer: 0,
        holyRallyBuffed: false,
        holyRallyEmitCooldown: 0,
        outOfCombatTimer: 0,
        dead: false,
      });
    }
  } else if (spellId === 'meteor_strike' && def.damage) {
    const spec = def.damage;
    const count = Math.max(1, spec.meteorCount);
    const damagePerMeteor = Math.round(spec.damage / count);
    const scatterOffsets: Vec2[] = [
      { x: 0, y: 0 },
      { x: -24, y: -14 },
      { x: 24, y: 14 },
    ];

    for (let i = 0; i < count; i++) {
      const off = scatterOffsets[i % scatterOffsets.length];
      const impactX = clamp(tx + off.x, 24, LOGICAL_WIDTH - 24);
      const impactY = clamp(ty + off.y, 24, LOGICAL_HEIGHT - 24);
      const startX = impactX - 95;
      const startY = impactY - 260;
      const dx = impactX - startX;
      const dy = impactY - startY;
      const dist = Math.hypot(dx, dy);
      const travelTime = 0.42;
      const speed = dist / travelTime;

      ctx.projectiles.push({
        instanceId: ctx.nextId('meteor'),
        kind: 'meteor',
        sourceId: 'spell:meteor_strike',
        x: startX,
        y: startY,
        targetX: impactX,
        targetY: impactY,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        speed,
        angle: Math.atan2(dy, dx),
        damage: damagePerMeteor,
        damageType: spec.damageType,
        armorPierce: 0,
        isCrit: false,
        critMultiplier: 1,
        executeChance: 0,
        splashRadius: spec.radius,
        canHitAir: true,
        poisonDps: 0,
        poisonDuration: 0,
        burnDps: spec.burnDps,
        burnDuration: spec.burnDuration,
        slowFactor: 0,
        slowDuration: 0,
        freezeDuration: 0,
        teleportBackDist: 0,
        // Final meteor leaves lingering burn zone
        spawnZoneKind: i === count - 1 ? 'burn' : undefined,
        spawnZoneDuration: i === count - 1 ? spec.burnDuration : undefined,
        delayRemaining: i * 0.16,
        done: false,
      });
    }
  }

  ctx.events.emit({
    type: 'SPELL_CAST',
    spellId,
    target: { x: tx, y: ty },
    radius: def.targetRadius,
  });

  return true;
}
