import type { DamageType } from './tower.js';

export type HeroId = 'sir_roland' | 'lyra' | 'ignis';

export type HeroSkillTargeting = 'self' | 'ground';

export interface HeroLevelStats {
  level: number;
  xpRequired: number;
  maxHp: number;
  damage: number;
  armor: number;
  magicResist: number;
  attackRate: number;
}

export interface HeroSkillSpec {
  id: string;
  name: string;
  description: string;
  cooldown: number;
  radius: number;
  damageMultiplier: number;
  healAmount?: number;
  slowFactor?: number;
  slowDuration?: number;
  burnDps?: number;
  burnDuration?: number;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  description: string;
  combatStyle: 'melee' | 'ranged';
  damageType: DamageType;
  /** Movement speed in logical px/sec */
  moveSpeed: number;
  /** Attack engagement range in logical px */
  attackRange: number;
  /** How many enemies the hero can block simultaneously (0 for ranged) */
  blockCount: number;
  /** Can target flying enemies */
  canHitAir: boolean;
  /** Respawn time in seconds after defeat */
  respawnTime: number;
  /** Passive HP regen per second when out of combat */
  outOfCombatRegen: number;
  /** Total earned stars required to unlock this hero (0 = unlocked by default) */
  unlockStars?: number;
  /** Targeting behavior for the hero's active ultimate skill */
  skillTargeting: HeroSkillTargeting;
  /** Optional AOE splash radius for basic attacks (e.g. Ignis fireballs) */
  splashRadius?: number;
  /** Optional burn DOT applied on basic attacks */
  basicBurnDps?: number;
  basicBurnDuration?: number;
  /** Sprite key in manifest.json */
  assetKey: `hero.${HeroId}`;
  /** Optional projectile key for ranged hero */
  projectileKey: 'proj.magic_bolt' | 'proj.arrow' | 'proj.meteor' | null;
  /** Max level supported */
  maxLevel: 10;
  /** Exact per-level stats for levels 1..10 */
  levels: HeroLevelStats[];
  /** Signature active/ultimate skill */
  skill: HeroSkillSpec;
}
