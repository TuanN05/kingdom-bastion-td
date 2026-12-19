import type { DamageType } from '../types/tower.js';

export interface DamageInput {
  baseDamage: number;
  damageType: DamageType;
  targetArmor: number;
  targetMagicResist: number;
  /** Fraction of target armor/magic-resist ignored (0..1) */
  armorPierce?: number;
  /** Whether this hit is a critical strike */
  isCrit?: boolean;
  /** Critical strike multiplier (default 2.0) */
  critMultiplier?: number;
  /** Additional flat multiplier (e.g. splash falloff or chain lightning falloff) */
  damageMultiplier?: number;
}

export interface DamageResult {
  finalDamage: number;
  mitigatedFraction: number;
  isCrit: boolean;
}

export const MAX_MITIGATION = 0.85;
export const MIN_DAMAGE_FLOOR = 1;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes deterministic final damage after physical armor, magic resistance,
 * armor/resist pierce, critical hits, and falloff multipliers.
 * True damage bypasses all armor and magic resistance.
 */
export function calculateDamage(input: DamageInput): DamageResult {
  const safeBase = Math.max(0, input.baseDamage);
  if (safeBase === 0) {
    return { finalDamage: 0, mitigatedFraction: 0, isCrit: false };
  }

  const isCrit = Boolean(input.isCrit);
  const critMult = isCrit ? Math.max(1, input.critMultiplier ?? 2.0) : 1;
  const extraMult = Math.max(0, input.damageMultiplier ?? 1);
  const pierce = clamp(input.armorPierce ?? 0, 0, 1);

  let effectiveMitigation = 0;
  if (input.damageType === 'physical') {
    const rawArmor = clamp(input.targetArmor, 0, MAX_MITIGATION);
    effectiveMitigation = clamp(rawArmor * (1 - pierce), 0, MAX_MITIGATION);
  } else if (input.damageType === 'magic') {
    const rawResist = clamp(input.targetMagicResist, 0, MAX_MITIGATION);
    effectiveMitigation = clamp(rawResist * (1 - pierce), 0, MAX_MITIGATION);
  } else {
    // 'true' damage bypasses all resistances
    effectiveMitigation = 0;
  }

  const rawDamage = safeBase * critMult * extraMult * (1 - effectiveMitigation);
  const finalDamage = Math.max(MIN_DAMAGE_FLOOR, Math.round(rawDamage));

  return {
    finalDamage,
    mitigatedFraction: Number(effectiveMitigation.toFixed(4)),
    isCrit,
  };
}

/**
 * Evaluates a critical strike given a deterministic or random roll in [0, 1).
 */
export function rollCritical(critChance: number, roll: number): boolean {
  const clampedChance = clamp(critChance, 0, 1);
  return clampedChance > 0 && roll < clampedChance;
}

/**
 * Computes Damage-over-Time tick damage for poison (true) or burn (magic).
 */
export function calculateDotTickDamage(params: {
  dps: number;
  deltaSeconds: number;
  kind: 'poison' | 'burn';
  targetMagicResist?: number;
}): number {
  if (params.dps <= 0 || params.deltaSeconds <= 0) return 0;
  const raw = params.dps * params.deltaSeconds;
  if (params.kind === 'poison') {
    // Poison deals true damage
    return raw;
  }
  const resist = clamp(params.targetMagicResist ?? 0, 0, MAX_MITIGATION);
  return raw * (1 - resist);
}

/**
 * Computes effective enemy movement speed under a slow debuff.
 * Slows never reduce movement speed below 25% of base speed.
 */
export function calculateSlowedSpeed(
  baseSpeed: number,
  slowFactor: number,
  hasteMultiplier = 1,
): number {
  const clampedSlow = clamp(slowFactor, 0, 0.75);
  const clampedHaste = Math.max(0.25, hasteMultiplier);
  return Math.max(8, Number((baseSpeed * (1 - clampedSlow) * clampedHaste).toFixed(2)));
}

/**
 * Computes splash damage falloff based on distance from impact epicenter.
 * Center gets 100%, outer edge retains 50%.
 */
export function calculateSplashMultiplier(distance: number, splashRadius: number): number {
  if (splashRadius <= 0 || distance > splashRadius) return 0;
  if (distance <= 0) return 1;
  const ratio = clamp(distance / splashRadius, 0, 1);
  return Number((1 - 0.5 * ratio).toFixed(3));
}
