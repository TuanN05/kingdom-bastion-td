import type { RegionId } from './map.js';

export type EnemyId =
  | 'goblin'
  | 'wolf'
  | 'orc_knight'
  | 'golem'
  | 'dark_acolyte'
  | 'wraith'
  | 'harpy'
  | 'wyvern'
  | 'shaman'
  | 'necromancer'
  | 'boss_warlord'
  | 'forest_troll'
  | 'goblin_sapper'
  | 'bog_stalker'
  | 'plague_toad'
  | 'frost_yeti'
  | 'ice_banshee'
  | 'magma_hound'
  | 'ember_brute'
  | 'obsidian_knight'
  | 'void_drake';

export type EnemyTrait =
  | 'swarm'
  | 'fast'
  | 'armored'
  | 'magic_resistant'
  | 'flying'
  | 'healer'
  | 'summoner'
  | 'boss'
  | 'unblockable';

export interface EnemyAbility {
  kind: 'heal_allies' | 'summon_minions' | 'war_cry_haste';
  cooldown: number;
  radius: number;
  /** Heal amount, or minion count, or speed multiplier */
  value: number;
  /** For summon_minions */
  summonEnemyId?: EnemyId;
}

export interface EnemyDefinition {
  id: EnemyId;
  name: string;
  description: string;
  maxHp: number;
  /** Movement speed in logical px/sec */
  speed: number;
  /** Physical damage reduction fraction (0..0.9) */
  armor: number;
  /** Magic damage reduction fraction (0..0.9) */
  magicResist: number;
  /** Melee damage against blocking soldiers/heroes */
  meleeDamage: number;
  /** Melee attack cooldown in seconds */
  meleeCooldown: number;
  /** Gold awarded when defeated */
  goldReward: number;
  /** Score awarded when defeated */
  scoreReward: number;
  /** Lives lost if enemy reaches the bastion exit */
  livesCost: number;
  /** Visual radius for collision & AOE in logical px */
  radius: number;
  traits: EnemyTrait[];
  ability?: EnemyAbility;
  /** Optional home region for signature biome enemies */
  nativeRegion?: RegionId;
  /** Sprite key in manifest.json */
  assetKey: `enemy.${EnemyId}`;
}
