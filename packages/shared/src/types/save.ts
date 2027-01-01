import type { AchievementId } from './achievement.js';
import type { EnemyId } from './enemy.js';
import type { HeroId } from './hero.js';
import type { MapId, RegionId } from './map.js';
import type { TechNodeId } from './techTree.js';
import type { TowerBaseType } from './tower.js';

export interface AudioSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export type LanguageCode = 'en' | 'vi';

export interface GameplaySettings {
  defaultSpeed: 1 | 2;
  showDamageNumbers: boolean;
  hapticsEnabled: boolean;
  language?: LanguageCode;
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
  /** Whether Heroic Challenge mode has been cleared on this map */
  heroicCleared?: boolean;
  /** Whether Iron Challenge mode has been cleared on this map */
  ironCleared?: boolean;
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
  /** Selected 4-tower pre-battle loadout (defaults to archer/barracks/mage/artillery) */
  selectedTowers?: TowerBaseType[];
  totalStarsEarned: number;
  totalEnemiesDefeated: number;
  totalGamesPlayed: number;
  unlockedTechNodes: TechNodeId[];
  mapProgress: Record<MapId, MapProgress>;
  heroProgress: Record<HeroId, HeroProgress>;
  audio: AudioSettings;
  gameplay: GameplaySettings;
  /** Bestiary entries discovered in battle */
  discoveredEnemies?: EnemyId[];
  /** Achievement IDs unlocked by this player */
  unlockedAchievements?: AchievementId[];
  /** Regions whose chronicle banner the player has already seen */
  seenRegions?: RegionId[];
  /** Whether the interactive onboarding tutorial has been completed */
  tutorialCompleted?: boolean;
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
