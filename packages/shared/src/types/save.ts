import type { HeroId } from './hero.js';
import type { MapId } from './map.js';
import type { TechNodeId } from './techTree.js';

export interface AudioSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface GameplaySettings {
  defaultSpeed: 1 | 2;
  showDamageNumbers: boolean;
  hapticsEnabled: boolean;
}

export interface MapProgress {
  mapId: MapId;
  unlocked: boolean;
  completed: boolean;
  /** Best star rating earned (0..3) */
  bestStars: 0 | 1 | 2 | 3;
  bestScore: number;
  /** Best wave reached (especially useful for endless) */
  bestWave: number;
  /** Best remaining lives on victory */
  bestLivesLeft: number;
  playCount: number;
}

export interface HeroProgress {
  heroId: HeroId;
  unlocked: boolean;
  level: number;
  xp: number;
}

export interface PlayerProfile {
  playerId: string;
  username: string;
  isGuest: boolean;
  selectedHeroId: HeroId;
  totalStarsEarned: number;
  totalEnemiesDefeated: number;
  totalGamesPlayed: number;
  unlockedTechNodes: TechNodeId[];
  mapProgress: Record<MapId, MapProgress>;
  heroProgress: Record<HeroId, HeroProgress>;
  audio: AudioSettings;
  gameplay: GameplaySettings;
}

export interface SavePayload {
  /** Monotonically increasing schema version (currently 1) */
  version: number;
  /** ISO-8601 UTC timestamp of last mutation */
  updatedAt: string;
  /** Stable client device identifier */
  deviceId: string;
  profile: PlayerProfile;
}
