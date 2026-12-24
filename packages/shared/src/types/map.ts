import type { EnemyId } from './enemy.js';
import type { HeroId } from './hero.js';
import type { TowerBaseType } from './tower.js';

export type RegionId =
  | 'region_01'
  | 'region_02'
  | 'region_03'
  | 'region_04'
  | 'region_05'
  | 'region_rift';

export type MapId =
  | 'map_01'
  | 'map_01_b'
  | 'map_01_c'
  | 'map_02_a'
  | 'map_02'
  | 'map_02_c'
  | 'map_03_a'
  | 'map_03'
  | 'map_03_c'
  | 'map_04_a'
  | 'map_04'
  | 'map_04_c'
  | 'map_05_a'
  | 'map_05_b'
  | 'map_05'
  | 'endless';

export type GameMode = 'campaign' | 'heroic' | 'iron';

export type BiomeTheme =
  | 'emerald_valley'
  | 'misty_marsh'
  | 'frostpeak_pass'
  | 'ashen_caldera'
  | 'obsidian_bastion'
  | 'eternal_siege';

export type MapLandmarkKind =
  | 'scout_windmill'
  | 'bog_snare'
  | 'avalanche'
  | 'magma_geyser'
  | 'royal_ballista';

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

export interface MapLandmarkDefinition {
  id: string;
  kind: MapLandmarkKind;
  name: string;
  description: string;
  /** Landmark interactive pad coordinates in 1280x720 space */
  x: number;
  y: number;
  /** Target point where the landmark effect strikes/applies */
  targetPos: Vec2;
  /** Effect radius in logical px */
  radius: number;
  /** Gold cost to trigger (0 for free cooldown landmarks) */
  cost: number;
  /** Cooldown in seconds between activations */
  cooldown: number;
  /** Active effect duration in seconds */
  duration: number;
  /** Optional automatic periodic activation interval in seconds (e.g. magma_geyser) */
  autoInterval?: number;
}

export interface RegionDefinition {
  id: RegionId;
  /** 1..5 for campaign regions, 6 for the Shattered Rift */
  order: number;
  /** 'I'..'V' or '∞' */
  romanNumeral: string;
  biome: BiomeTheme;
  isEndless: boolean;
  name: string;
  /** Short, punchy calamity/expedition heading */
  eventTitle: string;
  /** 2-3 evocative fantasy sentences describing the expedition event */
  chronicle: string;
  /** 1 sentence describing the Elder Seal / hero milestone upon clearing */
  milestoneNote: string;
  /** 0..100 continent crest pin position */
  worldMapPos: Vec2;
  /** Ordered stages inside this region */
  mapIds: MapId[];
  unlockAfterRegion: RegionId | null;
  heroHighlightId?: HeroId;
}

export interface MapDefinition {
  id: MapId;
  order: number;
  regionId: RegionId;
  /** 1, 2, or 3 within its region; 1 for endless */
  stageNumber: number;
  /** '1-1'..'5-3' or '∞' */
  stageCode: string;
  name: string;
  subtitle: string;
  /** 1 crisp expedition journal sentence explaining why the battle happens here */
  storyDispatch: string;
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
  /** Prerequisite map ID to unlock in campaign (null for map_01 and endless) */
  unlockAfter: MapId | null;
  /** Optional interactive tactical map landmark */
  landmark?: MapLandmarkDefinition;
  /** Restricted tower base types allowed in Iron Challenge mode */
  ironAllowedTowers?: TowerBaseType[];
  /** Normalized 0..100 continent world map coordinates */
  worldMapPos?: Vec2;
  /** Normalized 0..100 zoomed-in Region Expedition Map coordinates */
  regionPos: Vec2;
}
