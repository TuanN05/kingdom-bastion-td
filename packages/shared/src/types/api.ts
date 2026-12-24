import type { HeroId } from './hero.js';
import type { GameMode, MapId } from './map.js';
import type { SavePayload } from './save.js';

export interface AuthUserDTO {
  id: string;
  username: string;
  isGuest: boolean;
  createdAt: string;
}

export interface GuestAuthRequestDTO {
  deviceId: string;
  preferredUsername?: string;
}

export interface RegisterRequestDTO {
  username: string;
  password: string;
  deviceId?: string;
}

export interface LoginRequestDTO {
  username: string;
  password: string;
}

export interface AuthResponseDTO {
  token: string;
  user: AuthUserDTO;
}

export interface SaveSyncRequestDTO {
  save: SavePayload;
}

export interface SaveSyncResponseDTO {
  status: 'accepted' | 'merged' | 'server_newer';
  save: SavePayload;
  syncedAt: string;
}

export interface SubmitRunRequestDTO {
  mapId: MapId;
  heroId: HeroId;
  mode?: GameMode;
  victory: boolean;
  wavesCleared: number;
  livesRemaining: number;
  score: number;
  enemiesDefeated: number;
  goldEarned: number;
  towersBuilt: number;
  durationSeconds: number;
  clientVersion: string;
}

export type SubmitRunRequest = SubmitRunRequestDTO;

export interface SubmitRunResponseDTO {
  accepted: boolean;
  reason?: string;
  rank?: number;
  personalBest?: boolean;
  starsAwarded: 0 | 1 | 2 | 3;
}

export interface LeaderboardEntryDTO {
  rank: number;
  userId: string;
  username: string;
  mapId: MapId;
  heroId: HeroId;
  score: number;
  wavesCleared: number;
  stars: 0 | 1 | 2 | 3;
  achievedAt: string;
}

export interface LeaderboardResponseDTO {
  mapId: MapId;
  entries: LeaderboardEntryDTO[];
  totalEntries: number;
  playerEntry?: LeaderboardEntryDTO | null;
}

export interface RemoteConfigDTO {
  configVersion: string;
  maintenanceMode: boolean;
  minClientVersion: string;
  dailyChallengeMapId: MapId;
  featureFlags: {
    endlessModeEnabled: boolean;
    cloudSyncEnabled: boolean;
    leaderboardEnabled: boolean;
  };
  balanceOverrides?: {
    goldMultiplier?: number;
    enemyHpMultiplier?: number;
  };
}

export interface ApiErrorDTO {
  error: string;
  message: string;
  statusCode: number;
}
