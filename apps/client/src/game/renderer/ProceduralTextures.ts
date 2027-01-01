import Phaser from 'phaser';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAPS,
  TOWERS,
  ENEMIES,
  HEROES,
  type MapId,
  type TowerId,
  type EnemyId,
  type HeroId,
} from '@kingdom-bastion/shared';
import { BIOME_PALETTES } from './types';

/**
 * Generates reusable procedural VFX textures and stylized fantasy fallback
 * textures for any manifest asset key that is missing or failed to load.
 * Guarantees the renderer NEVER displays Phaser's green missing-texture box.
 */
export function ensureVfxTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('vfx.circle')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(16, 16, 15);
    g.generateTexture('vfx.circle', 32, 32);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.soft_glow')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 0.14);
    g.fillCircle(32, 32, 32);
    g.fillStyle(0xffffff, 0.28);
    g.fillCircle(32, 32, 22);
    g.fillStyle(0xffffff, 0.65);
    g.fillCircle(32, 32, 12);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(32, 32, 6);
    g.generateTexture('vfx.soft_glow', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.ring')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.lineStyle(5, 0xffffff, 1);
    g.strokeCircle(32, 32, 27);
    g.lineStyle(2, 0xffffff, 0.45);
    g.strokeCircle(32, 32, 21);
    g.generateTexture('vfx.ring', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.spark')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(16, 2);
    g.lineTo(20, 12);
    g.lineTo(30, 16);
    g.lineTo(20, 20);
    g.lineTo(16, 30);
    g.lineTo(12, 20);
    g.lineTo(2, 16);
    g.lineTo(12, 12);
    g.closePath();
    g.fillPath();
    g.generateTexture('vfx.spark', 32, 32);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.smoke')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(20, 20, 16);
    g.fillStyle(0xffffff, 0.35);
    g.fillCircle(14, 16, 11);
    g.fillCircle(26, 22, 10);
    g.generateTexture('vfx.smoke', 40, 40);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.shadow')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 0.42);
    g.fillEllipse(32, 16, 56, 22);
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(32, 16, 64, 28);
    g.generateTexture('vfx.shadow', 64, 32);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.flag')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    // Pole
    g.fillStyle(0x78350f, 1);
    g.fillRect(14, 8, 4, 36);
    // Pole finial
    g.fillStyle(0xfbbf24, 1);
    g.fillCircle(16, 8, 4);
    // Pennant
    g.fillStyle(0x2563eb, 1);
    g.beginPath();
    g.moveTo(18, 10);
    g.lineTo(42, 17);
    g.lineTo(18, 25);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.5, 0xfef08a, 1);
    g.strokePath();
    // Base ring
    g.lineStyle(2, 0x60a5fa, 0.9);
    g.strokeEllipse(16, 42, 22, 10);
    g.generateTexture('vfx.flag', 48, 48);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.coin')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xb45309, 1);
    g.fillCircle(12, 12, 10);
    g.fillStyle(0xfbbf24, 1);
    g.fillCircle(12, 11.5, 8.5);
    g.lineStyle(1.5, 0xfef08a, 1);
    g.strokeCircle(12, 11.5, 6);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(9, 8.5, 2.2);
    g.generateTexture('vfx.coin', 24, 24);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.crater')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x1c1917, 0.35);
    g.fillEllipse(32, 32, 58, 42);
    g.fillStyle(0x0c0a09, 0.58);
    g.fillEllipse(32, 32, 42, 30);
    g.fillStyle(0x7c2d12, 0.35);
    g.fillEllipse(32, 32, 24, 16);
    g.lineStyle(1.5, 0x44403c, 0.45);
    g.strokeEllipse(32, 32, 48, 34);
    g.generateTexture('vfx.crater', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.frost_decal')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x38bdf8, 0.24);
    g.fillEllipse(32, 32, 56, 40);
    g.lineStyle(2, 0xbae6fd, 0.65);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * i) / 3;
      g.lineBetween(
        32 + Math.cos(a) * 4,
        32 + Math.sin(a) * 3,
        32 + Math.cos(a) * 24,
        32 + Math.sin(a) * 17,
      );
    }
    g.fillStyle(0xe0f2fe, 0.5);
    g.fillEllipse(32, 32, 16, 11);
    g.generateTexture('vfx.frost_decal', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.acid_decal')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x15803d, 0.34);
    g.fillEllipse(32, 32, 58, 42);
    g.fillStyle(0x4ade80, 0.42);
    g.fillEllipse(32, 32, 40, 28);
    g.fillStyle(0xbef264, 0.65);
    g.fillCircle(24, 28, 4.5);
    g.fillCircle(39, 34, 3.5);
    g.fillCircle(32, 24, 2.5);
    g.lineStyle(1.5, 0x86efac, 0.55);
    g.strokeEllipse(32, 32, 48, 34);
    g.generateTexture('vfx.acid_decal', 64, 64);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.leaf')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1);
    g.fillEllipse(10, 8, 14, 7);
    g.lineStyle(1, 0xe2e8f0, 0.8);
    g.lineBetween(4, 8, 16, 8);
    g.generateTexture('vfx.leaf', 20, 16);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.cloud_band')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x0f172a, 0.16);
    g.fillEllipse(128, 64, 240, 110);
    g.fillStyle(0x0f172a, 0.12);
    g.fillEllipse(128, 64, 180, 80);
    g.generateTexture('vfx.cloud_band', 256, 128);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.crystal')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(16, 2);
    g.lineTo(26, 16);
    g.lineTo(16, 30);
    g.lineTo(6, 16);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xe0f2fe, 0.7);
    g.beginPath();
    g.moveTo(16, 4);
    g.lineTo(21, 16);
    g.lineTo(16, 22);
    g.lineTo(11, 16);
    g.closePath();
    g.fillPath();
    g.generateTexture('vfx.crystal', 32, 32);
    g.destroy();
  }

  if (!scene.textures.exists('vfx.pennant')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    // Wooden staff
    g.fillStyle(0x78350f, 1);
    g.fillRect(3, 2, 3, 26);
    g.fillStyle(0xfbbf24, 1);
    g.fillCircle(4.5, 3, 2.5);
    // Heraldic banner tail
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(6, 4);
    g.lineTo(30, 8);
    g.lineTo(24, 12);
    g.lineTo(30, 16);
    g.lineTo(6, 18);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.2, 0xfef08a, 0.9);
    g.strokePath();
    g.generateTexture('vfx.pennant', 34, 30);
    g.destroy();
  }
}

/**
 * Ensures every canonical game key has a valid texture in Phaser's cache.
 * Any missing or failed-to-load key receives a stylized fantasy procedural sprite.
 */
export function ensureFallbackTextures(scene: Phaser.Scene): void {
  ensureVfxTextures(scene);

  // Maps
  (Object.keys(MAPS) as MapId[]).forEach((mapId) => {
    const key = `map.${mapId}`;
    if (!scene.textures.exists(key)) {
      generateMapFallback(scene, mapId, key);
    }
  });

  // Build slot pad
  if (!scene.textures.exists('tower.slot')) {
    generateSlotFallback(scene, 'tower.slot');
  }

  // All 20 towers
  (Object.keys(TOWERS) as TowerId[]).forEach((towerId) => {
    const key = `tower.${towerId}`;
    if (!scene.textures.exists(key)) {
      generateTowerFallback(scene, towerId, key);
    }
  });

  // All 11 enemies
  (Object.keys(ENEMIES) as EnemyId[]).forEach((enemyId) => {
    const key = `enemy.${enemyId}`;
    if (!scene.textures.exists(key)) {
      generateEnemyFallback(scene, enemyId, key);
    }
  });

  // Heroes
  (Object.keys(HEROES) as HeroId[]).forEach((heroId) => {
    const key = `hero.${heroId}`;
    if (!scene.textures.exists(key)) {
      generateHeroFallback(scene, heroId, key);
    }
  });

  // Allies
  const allyStyles: Array<{ key: string; fill: number; accent: number }> = [
    { key: 'ally.soldier', fill: 0x3b82f6, accent: 0xe2e8f0 },
    { key: 'ally.paladin', fill: 0xf59e0b, accent: 0xfef3c7 },
    { key: 'ally.assassin', fill: 0x4c1d95, accent: 0xc084fc },
    { key: 'ally.militia', fill: 0x0ea5e9, accent: 0xfde68a },
  ];
  for (const ally of allyStyles) {
    if (!scene.textures.exists(ally.key)) {
      generateAllyFallback(scene, ally.key, ally.fill, ally.accent);
    }
  }

  // Projectiles
  const projKeys = [
    'proj.arrow',
    'proj.venom_arrow',
    'proj.magic_bolt',
    'proj.frost_bolt',
    'proj.cannonball',
    'proj.lightning',
    'proj.meteor',
    'proj.fireball',
    'proj.acid_flask',
    'proj.sun_beam',
  ];
  for (const pk of projKeys) {
    if (!scene.textures.exists(pk)) {
      generateProjectileFallback(scene, pk);
    }
  }
}

function generateMapFallback(scene: Phaser.Scene, mapId: MapId, key: string): void {
  const def = MAPS[mapId];
  const palette = BIOME_PALETTES[def.biome];
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  g.fillStyle(palette.ground, 1);
  g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Stylized terrain patches
  g.fillStyle(palette.groundAccent, 0.45);
  for (let i = 0; i < 24; i++) {
    const px = ((i * 197 + 83) % LOGICAL_WIDTH);
    const py = ((i * 131 + 59) % LOGICAL_HEIGHT);
    const rw = 120 + (i % 4) * 45;
    const rh = 70 + (i % 3) * 35;
    g.fillEllipse(px, py, rw, rh);
  }

  // Winding road from canonical waypoints
  for (const path of def.paths) {
    if (path.waypoints.length < 2) continue;
    g.lineStyle(56, palette.roadBorder, 0.9);
    strokePolyline(g, path.waypoints);
    g.lineStyle(44, palette.roadFill, 1);
    strokePolyline(g, path.waypoints);
  }

  g.generateTexture(key, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  g.destroy();
}

function strokePolyline(
  g: Phaser.GameObjects.Graphics,
  pts: ReadonlyArray<{ x: number; y: number }>,
): void {
  const first = pts[0];
  if (!first) return;
  g.beginPath();
  g.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p) g.lineTo(p.x, p.y);
  }
  g.strokePath();
}

function generateSlotFallback(scene: Phaser.Scene, key: string): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x1f2937, 0.55);
  g.fillEllipse(64, 72, 92, 54);
  g.fillStyle(0x9ca3af, 1);
  g.fillEllipse(64, 66, 84, 48);
  g.fillStyle(0xd1d5db, 1);
  g.fillEllipse(64, 64, 72, 40);
  g.lineStyle(3, 0xfbbf24, 0.9);
  g.strokeEllipse(64, 64, 78, 44);
  g.generateTexture(key, 128, 128);
  g.destroy();
}

function generateTowerFallback(scene: Phaser.Scene, towerId: TowerId, key: string): void {
  const def = TOWERS[towerId];
  const colorMap = {
    archer: { body: 0x92400e, roof: 0x16a34a, trim: 0xfde047 },
    barracks: { body: 0x64748b, roof: 0x2563eb, trim: 0xe2e8f0 },
    mage: { body: 0x4c1d95, roof: 0x9333ea, trim: 0x38bdf8 },
    artillery: { body: 0x374151, roof: 0xdc2626, trim: 0xf97316 },
    frost: { body: 0x1e3a5f, roof: 0x38bdf8, trim: 0xe0f2fe },
    tesla: { body: 0x334155, roof: 0x0284c7, trim: 0x7dd3fc },
    alchemist: { body: 0x365314, roof: 0x22c55e, trim: 0xbef264 },
    sun: { body: 0x92400e, roof: 0xf59e0b, trim: 0xfef9c3 },
  };
  const colors = colorMap[def.baseType];
  const scaleH = 42 + def.tier * 10;

  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Stone plinth
  g.fillStyle(0x475569, 1);
  g.fillEllipse(64, 96, 82, 36);
  g.lineStyle(2, 0x1e293b, 1);
  g.strokeEllipse(64, 96, 82, 36);

  // Tower body
  g.fillStyle(colors.body, 1);
  g.fillRoundedRect(38, 96 - scaleH, 52, scaleH, 8);
  g.lineStyle(2.5, 0x0f172a, 1);
  g.strokeRoundedRect(38, 96 - scaleH, 52, scaleH, 8);

  // Roof / crown
  g.fillStyle(colors.roof, 1);
  g.fillTriangle(30, 98 - scaleH, 64, 60 - scaleH * 0.75, 98, 98 - scaleH);
  g.lineStyle(2.5, colors.trim, 1);
  g.strokeTriangle(30, 98 - scaleH, 64, 60 - scaleH * 0.75, 98, 98 - scaleH);

  // Tier pips
  g.fillStyle(0xfef08a, 1);
  for (let i = 0; i < def.tier; i++) {
    const px = 64 - ((def.tier - 1) * 10) / 2 + i * 10;
    g.fillCircle(px, 90, 3.5);
  }

  g.generateTexture(key, 128, 128);
  g.destroy();
}

function generateEnemyFallback(scene: Phaser.Scene, enemyId: EnemyId, key: string): void {
  const def = ENEMIES[enemyId];
  const isBoss = def.traits.includes('boss');
  const isFlying = def.traits.includes('flying');
  const size = isBoss ? 160 : 96;
  const cx = size / 2;
  const cy = size / 2;

  const paletteById: Record<EnemyId, { body: number; accent: number }> = {
    goblin: { body: 0x4d7c0f, accent: 0xa3e635 },
    wolf: { body: 0x57534e, accent: 0xd6d3d1 },
    orc_knight: { body: 0x3f6212, accent: 0x94a3b8 },
    golem: { body: 0x78716c, accent: 0xf59e0b },
    dark_acolyte: { body: 0x581c87, accent: 0xd8b4fe },
    wraith: { body: 0x0f766e, accent: 0x5eead4 },
    harpy: { body: 0x9d174d, accent: 0xf9a8d4 },
    wyvern: { body: 0x991b1b, accent: 0xfca5a5 },
    shaman: { body: 0x15803d, accent: 0x86efac },
    necromancer: { body: 0x312e81, accent: 0x818cf8 },
    boss_warlord: { body: 0x7f1d1d, accent: 0xfbbf24 },
    forest_troll: { body: 0x166534, accent: 0x84cc16 },
    goblin_sapper: { body: 0x65a30d, accent: 0xf97316 },
    bog_stalker: { body: 0x115e59, accent: 0x2dd4bf },
    plague_toad: { body: 0x4d7c0f, accent: 0xa855f7 },
    frost_yeti: { body: 0x94a3b8, accent: 0x38bdf8 },
    ice_banshee: { body: 0x0369a1, accent: 0xe0f2fe },
    magma_hound: { body: 0x7c2d12, accent: 0xfb923c },
    ember_brute: { body: 0x451a03, accent: 0xf97316 },
    obsidian_knight: { body: 0x1e1b4b, accent: 0xc084fc },
    void_drake: { body: 0x3b0764, accent: 0xf43f5e },
  };
  const colors = paletteById[enemyId];
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Wings for flying units
  if (isFlying) {
    g.fillStyle(colors.accent, 0.85);
    g.fillTriangle(cx - 8, cy, cx - 38, cy - 22, cx - 26, cy + 10);
    g.fillTriangle(cx + 8, cy, cx + 38, cy - 22, cx + 26, cy + 10);
  }

  // Body
  const r = isBoss ? 44 : 24;
  g.fillStyle(colors.body, 1);
  g.fillCircle(cx, cy + 4, r);
  g.lineStyle(3, 0x0f172a, 1);
  g.strokeCircle(cx, cy + 4, r);

  // Crest / helmet accent
  g.fillStyle(colors.accent, 1);
  g.fillCircle(cx, cy - r * 0.45, r * 0.52);

  // Eyes
  g.fillStyle(isBoss ? 0xfef08a : 0xff4444, 1);
  g.fillCircle(cx - r * 0.25, cy - r * 0.45, isBoss ? 5 : 3);
  g.fillCircle(cx + r * 0.25, cy - r * 0.45, isBoss ? 5 : 3);

  g.generateTexture(key, size, size);
  g.destroy();
}

function generateHeroFallback(scene: Phaser.Scene, heroId: HeroId, key: string): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const body =
    heroId === 'sir_roland'
      ? 0x1d4ed8
      : heroId === 'ignis'
        ? 0xdc2626
        : 0x059669;
  const cape =
    heroId === 'sir_roland'
      ? 0xdc2626
      : heroId === 'ignis'
        ? 0xf97316
        : 0x7c3aed;

  g.fillStyle(cape, 1);
  g.fillTriangle(48, 22, 22, 76, 74, 76);

  g.fillStyle(body, 1);
  g.fillCircle(48, 48, 22);
  g.lineStyle(3, 0xfbbf24, 1);
  g.strokeCircle(48, 48, 22);

  // Crown / helm crest
  g.fillStyle(0xfef08a, 1);
  g.fillTriangle(36, 28, 48, 12, 60, 28);

  g.generateTexture(key, 96, 96);
  g.destroy();
}

function generateAllyFallback(
  scene: Phaser.Scene,
  key: string,
  fill: number,
  accent: number,
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(fill, 1);
  g.fillCircle(48, 50, 18);
  g.lineStyle(2.5, 0x0f172a, 1);
  g.strokeCircle(48, 50, 18);
  g.fillStyle(accent, 1);
  g.fillCircle(48, 34, 10);
  g.fillRect(62, 30, 5, 32);
  g.generateTexture(key, 96, 96);
  g.destroy();
}

function generateProjectileFallback(scene: Phaser.Scene, key: string): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  switch (key) {
    case 'proj.arrow':
      g.lineStyle(4, 0xfef08a, 1);
      g.lineBetween(10, 32, 50, 32);
      g.fillStyle(0xe2e8f0, 1);
      g.fillTriangle(58, 32, 44, 24, 44, 40);
      break;
    case 'proj.venom_arrow':
      g.lineStyle(4, 0x4ade80, 1);
      g.lineBetween(10, 32, 50, 32);
      g.fillStyle(0x86efac, 1);
      g.fillTriangle(58, 32, 44, 24, 44, 40);
      break;
    case 'proj.magic_bolt':
      g.fillStyle(0xa855f7, 0.5);
      g.fillCircle(32, 32, 16);
      g.fillStyle(0xe879f9, 1);
      g.fillCircle(32, 32, 9);
      break;
    case 'proj.frost_bolt':
      g.fillStyle(0x38bdf8, 0.55);
      g.fillCircle(32, 32, 16);
      g.fillStyle(0xe0f2fe, 1);
      g.fillCircle(32, 32, 9);
      break;
    case 'proj.cannonball':
      g.fillStyle(0x1f2937, 1);
      g.fillCircle(32, 32, 15);
      g.lineStyle(2, 0xf97316, 1);
      g.strokeCircle(32, 32, 15);
      break;
    case 'proj.lightning':
      g.lineStyle(5, 0x38bdf8, 1);
      g.lineBetween(8, 32, 26, 20);
      g.lineBetween(26, 20, 38, 44);
      g.lineBetween(38, 44, 56, 32);
      break;
    case 'proj.acid_flask':
      g.fillStyle(0x22c55e, 0.9);
      g.fillCircle(32, 36, 13);
      g.fillStyle(0xbef264, 0.95);
      g.fillCircle(29, 34, 6);
      g.fillStyle(0x78350f, 1);
      g.fillRect(28, 16, 8, 8);
      g.lineStyle(2, 0x0f172a, 1);
      g.strokeCircle(32, 36, 13);
      break;
    case 'proj.sun_beam':
      g.lineStyle(10, 0xfbbf24, 0.55);
      g.lineBetween(8, 32, 56, 32);
      g.lineStyle(5, 0xfef9c3, 1);
      g.lineBetween(12, 32, 56, 32);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(52, 32, 6);
      break;
    case 'proj.meteor':
    default:
      g.fillStyle(0xf97316, 0.75);
      g.fillCircle(32, 32, 22);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(32, 32, 12);
      break;
  }
  g.generateTexture(key, 64, 64);
  g.destroy();
}
