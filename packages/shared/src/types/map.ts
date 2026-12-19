import type { EnemyId } from './enemy.js';

export type MapId =
  | 'map_01'
  | 'map_02'
  | 'map_03'
  | 'map_04'
  | 'map_05'
  | 'endless';

export type BiomeTheme =
  | 'emerald_valley'
  | 'misty_marsh'
  | 'frostpeak_pass'
  | 'ashen_caldera'
  | 'obsidian_bastion'
  | 'eternal_siege';

export interface Vec2 {
  x: number;
  y: number;
}

export interface BuildSlot {
  id: string;
  x: number;
  y: number;
}

export interface PathDefinition {
  id: string;
  /** Ordered list of waypoints in 1280x720 logical space from spawn to bastion exit */
  waypoints: Vec2[];
}

export interface WaveGroup {
  enemyId: EnemyId;
  count: number;
  /** Seconds between consecutive spawns in this group */
  interval: number;
  /** Seconds after wave start before this group begins spawning */
  delay: number;
  /** Path ID from map.paths */
  pathId: string;
}

export interface WaveDefinition {
  waveNumber: number;
  /** Optional callout banner for boss/special waves */
  announcement?: string;
  /** Bonus gold granted when player calls this wave early */
  earlyCallBonus: number;
  /** Seconds before next wave auto-starts after previous wave finishes spawning (or prep timer) */
  prepTime: number;
  groups: WaveGroup[];
}

export interface MapDefinition {
  id: MapId;
  order: number;
  name: string;
  subtitle: string;
  biome: BiomeTheme;
  isEndless: boolean;
  /** Recommended difficulty 1..5 */
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** Logical coordinate bounds (always 1280 x 720) */
  width: 1280;
  height: 720;
  /** Background image key in manifest.json */
  backgroundKey: `map.${MapId}`;
  /** Starting gold for this map */
  startingGold: number;
  /** Starting bastion lives (standard 20) */
  startingLives: number;
  /** Default rally point for selected hero at battle start */
  heroSpawn: Vec2;
  /** One or more enemy paths */
  paths: PathDefinition[];
  /** Non-overlapping buildable tower pads */
  buildSlots: BuildSlot[];
  /** Handcrafted waves (for endless mode, waves 1..N serve as opening waves before procedural scaling) */
  waves: WaveDefinition[];
  /** Prerequisite map ID to unlock in campaign (null for map_01) */
  unlockAfter: MapId | null;
}
