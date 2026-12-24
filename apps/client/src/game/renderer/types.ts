import type { BiomeTheme } from '@kingdom-bastion/shared';
import type { GameEngine } from '../engine';
import type { AudioManager } from '../audio';

export type InteractionMode =
  | 'default'
  | 'move_hero'
  | 'set_rally'
  | 'cast_meteor'
  | 'cast_reinforcements'
  | 'cast_hero_ult';

export interface PhaserHostCallbacks {
  onSlotClick(slotId: string, screenX: number, screenY: number): void;
  onTowerClick(towerInstanceId: string, screenX: number, screenY: number): void;
  onGroundClick(worldX: number, worldY: number): void;
  onHeroClick(): void;
  onLandmarkClick?(): void;
}

export interface BattleSceneBridge {
  engine: GameEngine;
  audio: AudioManager;
  callbacks: PhaserHostCallbacks;
  getInteractionMode: () => InteractionMode;
  getPreviewRadius: () => number;
  resetInteractionMode: () => void;
  getSelectedTowerId: () => string | null;
  getSelectedSlotId: () => string | null;
  getUpgradePreviewRange: () => number | null;
  getShowDamageNumbers: () => boolean;
}

export interface SpritesheetAnimSpec {
  start: number;
  end: number;
  frameRate: number;
  repeat: number;
}

export interface SpritesheetSpec {
  url: string;
  frameWidth: number;
  frameHeight: number;
  anims: Record<string, SpritesheetAnimSpec>;
}

export function sheetTextureKey(assetKey: string): string {
  return `sheet:${assetKey}`;
}

export function unitAnimKey(assetKey: string, animName: string): string {
  return `sheet:${assetKey}:${animName}`;
}

export interface BiomePalette {
  ground: number;
  groundAccent: number;
  roadFill: number;
  roadBorder: number;
  roadCenter: number;
  portalColor: number;
  portalCore: number;
  ambientGlow: number;
}

export const BIOME_PALETTES: Record<BiomeTheme, BiomePalette> = {
  emerald_valley: {
    ground: 0x355e3b,
    groundAccent: 0x4a7c44,
    roadFill: 0xc2a475,
    roadBorder: 0x7d623c,
    roadCenter: 0xdfd0ad,
    portalColor: 0xd946ef,
    portalCore: 0xf5d0fe,
    ambientGlow: 0x86efac,
  },
  misty_marsh: {
    ground: 0x26443d,
    groundAccent: 0x365c53,
    roadFill: 0x8a8268,
    roadBorder: 0x4f4a3b,
    roadCenter: 0xb0a78a,
    portalColor: 0x22c55e,
    portalCore: 0xbbf7d0,
    ambientGlow: 0x5eead4,
  },
  frostpeak_pass: {
    ground: 0x3f5b78,
    groundAccent: 0x5d82a3,
    roadFill: 0xaab9c9,
    roadBorder: 0x5a6e82,
    roadCenter: 0xdbeafe,
    portalColor: 0x38bdf8,
    portalCore: 0xe0f2fe,
    ambientGlow: 0x93c5fd,
  },
  ashen_caldera: {
    ground: 0x3b2824,
    groundAccent: 0x57372d,
    roadFill: 0x695954,
    roadBorder: 0x382d2a,
    roadCenter: 0x9c7c6f,
    portalColor: 0xf97316,
    portalCore: 0xfed7aa,
    ambientGlow: 0xfb923c,
  },
  obsidian_bastion: {
    ground: 0x241d2e,
    groundAccent: 0x382c47,
    roadFill: 0x595169,
    roadBorder: 0x2c2638,
    roadCenter: 0x85789c,
    portalColor: 0xef4444,
    portalCore: 0xfecaca,
    ambientGlow: 0xc084fc,
  },
  eternal_siege: {
    ground: 0x2c2b3c,
    groundAccent: 0x413f59,
    roadFill: 0x8a7d6c,
    roadBorder: 0x4d4338,
    roadCenter: 0xbda98e,
    portalColor: 0xf43f5e,
    portalCore: 0xffe4e6,
    ambientGlow: 0xfbbf24,
  },
};
