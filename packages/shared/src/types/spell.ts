import type { DamageType } from './tower.js';

export type SpellId = 'reinforcements' | 'meteor_strike';

export interface SpellSummonSpec {
  unitCount: number;
  unitHp: number;
  unitDamage: number;
  unitArmor: number;
  unitAttackCooldown: number;
  duration: number;
  unitAssetKey: 'ally.militia';
}

export interface SpellDamageSpec {
  damage: number;
  damageType: DamageType;
  radius: number;
  meteorCount: number;
  burnDps: number;
  burnDuration: number;
}

export interface SpellDefinition {
  id: SpellId;
  name: string;
  description: string;
  /** Cooldown in seconds */
  cooldown: number;
  /** Cast targeting preview radius in logical px */
  targetRadius: number;
  /** Icon asset key in manifest.json */
  iconKey: `icon.${SpellId}`;
  /** Sound key in audio-manifest.json */
  sfxKey: 'sfx.reinforcements' | 'sfx.meteor';
  /** Optional summon spec (for reinforcements) */
  summon?: SpellSummonSpec;
  /** Optional damage spec (for meteor_strike) */
  damage?: SpellDamageSpec;
}
