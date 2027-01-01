import type { EnemyId } from '../../types/enemy.js';
import type { MapDefinition, WaveDefinition, WaveGroup } from '../../types/map.js';

export const MAP_ENDLESS: MapDefinition = {
  id: 'endless',
  order: 16,
  regionId: 'region_rift',
  stageNumber: 1,
  stageCode: '∞',
  name: 'The Shattered Rift',
  subtitle: 'Endless Horizon',
  storyDispatch: 'Three converging astral roads pour infinite waves from every frontier into the citadel crossroads.',
  biome: 'eternal_siege',
  isEndless: true,
  difficulty: 5,
  width: 1280,
  height: 720,
  backgroundKey: 'map.endless',
  startingGold: 420,
  startingLives: 20,
  heroSpawn: { x: 960, y: 360 },
  unlockAfter: null,
  worldMapPos: { x: 55, y: 18 },
  regionPos: { x: 50, y: 50 },
  paths: [
    {
      id: 'north_road',
      waypoints: [
        { x: 0, y: 165 },
        { x: 430, y: 165 },
        { x: 640, y: 360 },
        { x: 1280, y: 360 },
      ],
    },
    {
      id: 'center_road',
      waypoints: [
        { x: 0, y: 360 },
        { x: 640, y: 360 },
        { x: 1280, y: 360 },
      ],
    },
    {
      id: 'south_road',
      waypoints: [
        { x: 0, y: 555 },
        { x: 430, y: 555 },
        { x: 640, y: 360 },
        { x: 1280, y: 360 },
      ],
    },
  ],
  buildSlots: [
    { id: 'me_s1', x: 185, y: 262 },
    { id: 'me_s2', x: 185, y: 458 },
    { id: 'me_s3', x: 370, y: 262 },
    { id: 'me_s4', x: 370, y: 458 },
    { id: 'me_s5', x: 560, y: 175 },
    { id: 'me_s6', x: 560, y: 545 },
    { id: 'me_s7', x: 780, y: 265 },
    { id: 'me_s8', x: 780, y: 455 },
    { id: 'me_s9', x: 985, y: 265 },
    { id: 'me_s10', x: 985, y: 455 },
    { id: 'me_s11', x: 1140, y: 265 },
    { id: 'me_s12', x: 1140, y: 455 },
  ],
  waves: [
    {
      waveNumber: 1,
      announcement: 'Eternal Siege: Hold the Citadel as long as you can!',
      earlyCallBonus: 25,
      prepTime: 10,
      groups: [
        { enemyId: 'goblin', count: 10, interval: 0.8, delay: 0, pathId: 'center_road' },
        { enemyId: 'wolf', count: 6, interval: 0.9, delay: 2, pathId: 'north_road' },
      ],
    },
    {
      waveNumber: 2,
      earlyCallBonus: 30,
      prepTime: 12,
      groups: [
        { enemyId: 'orc_knight', count: 6, interval: 1.5, delay: 0, pathId: 'center_road' },
        { enemyId: 'dark_acolyte', count: 8, interval: 1.1, delay: 1.5, pathId: 'south_road' },
      ],
    },
    {
      waveNumber: 3,
      earlyCallBonus: 35,
      prepTime: 12,
      groups: [
        { enemyId: 'harpy', count: 10, interval: 0.85, delay: 0, pathId: 'north_road' },
        { enemyId: 'wolf', count: 10, interval: 0.65, delay: 1, pathId: 'south_road' },
        { enemyId: 'orc_knight', count: 6, interval: 1.4, delay: 3, pathId: 'center_road' },
      ],
    },
    {
      waveNumber: 4,
      earlyCallBonus: 40,
      prepTime: 13,
      groups: [
        { enemyId: 'golem', count: 2, interval: 4.0, delay: 0, pathId: 'center_road' },
        { enemyId: 'shaman', count: 3, interval: 2.2, delay: 2, pathId: 'center_road' },
        { enemyId: 'wraith', count: 8, interval: 1.0, delay: 3, pathId: 'north_road' },
      ],
    },
    {
      waveNumber: 5,
      earlyCallBonus: 45,
      prepTime: 14,
      groups: [
        { enemyId: 'necromancer', count: 3, interval: 3.0, delay: 0, pathId: 'south_road' },
        { enemyId: 'wyvern', count: 4, interval: 2.4, delay: 1.5, pathId: 'north_road' },
        { enemyId: 'golem', count: 3, interval: 3.5, delay: 2, pathId: 'center_road' },
      ],
    },
  ],
};

const ENDLESS_PATHS = ['north_road', 'center_road', 'south_road'] as const;

const ENDLESS_ROSTER: EnemyId[] = [
  'goblin',
  'wolf',
  'goblin_sapper',
  'orc_knight',
  'dark_acolyte',
  'forest_troll',
  'harpy',
  'bog_stalker',
  'wraith',
  'shaman',
  'plague_toad',
  'golem',
  'frost_yeti',
  'ice_banshee',
  'wyvern',
  'magma_hound',
  'necromancer',
  'ember_brute',
  'obsidian_knight',
  'void_drake',
];

const ENDLESS_HEAVY_SET: ReadonlySet<EnemyId> = new Set([
  'golem',
  'wyvern',
  'necromancer',
  'forest_troll',
  'plague_toad',
  'frost_yeti',
  'ember_brute',
  'obsidian_knight',
  'void_drake',
]);

/**
 * Deterministic HP multiplier for Endless Mode waves.
 * Keeps early waves faithful and scales smoothly into late infinite waves.
 */
export function getEndlessEnemyHpMultiplier(waveNumber: number): number {
  if (waveNumber <= 5) return 1;
  return Number((1 + (waveNumber - 5) * 0.14 + Math.pow(waveNumber - 5, 1.35) * 0.03).toFixed(2));
}

/**
 * Generates any wave >= 1 for Eternal Siege deterministically.
 * Waves 1-5 return the handcrafted opening waves; waves 6+ scale composition, count, and boss cadence.
 */
export function generateEndlessWave(waveNumber: number): WaveDefinition {
  const safeWave = Math.max(1, Math.floor(waveNumber));
  if (safeWave <= MAP_ENDLESS.waves.length) {
    return MAP_ENDLESS.waves[safeWave - 1];
  }

  const isBossWave = safeWave % 10 === 0;
  const groups: WaveGroup[] = [];

  // Select 3 deterministic primary enemy archetypes plus optional support/boss
  const tierCap = Math.min(ENDLESS_ROSTER.length, 6 + Math.floor(safeWave * 0.75));
  const pickEnemy = (seed: number): EnemyId =>
    ENDLESS_ROSTER[(safeWave * 3 + seed * 5) % tierCap];

  for (let laneIdx = 0; laneIdx < ENDLESS_PATHS.length; laneIdx++) {
    const enemyId = pickEnemy(laneIdx + 1);
    const isHeavy = ENDLESS_HEAVY_SET.has(enemyId);
    const baseCount = isHeavy
      ? 2 + Math.floor(safeWave / 3)
      : 6 + Math.floor(safeWave * 1.15);

    groups.push({
      enemyId,
      count: Math.min(isHeavy ? 14 : 36, baseCount),
      interval: Number(Math.max(isHeavy ? 1.4 : 0.35, (isHeavy ? 3.2 : 0.95) - safeWave * 0.025).toFixed(2)),
      delay: laneIdx * 1.5,
      pathId: ENDLESS_PATHS[laneIdx],
    });
  }

  if (safeWave % 4 === 0) {
    groups.push({
      enemyId: 'shaman',
      count: Math.min(8, 2 + Math.floor(safeWave / 5)),
      interval: 1.8,
      delay: 3,
      pathId: 'center_road',
    });
  }

  if (isBossWave) {
    groups.push({
      enemyId: 'boss_warlord',
      count: Math.max(1, Math.floor(safeWave / 15) + 1),
      interval: 6.0,
      delay: 2.5,
      pathId: 'center_road',
    });
  }

  return {
    waveNumber: safeWave,
    announcement: isBossWave
      ? `ENDLESS BOSS WAVE ${safeWave}: Warlord Legion Incoming!`
      : undefined,
    earlyCallBonus: Math.min(140, 35 + safeWave * 4),
    prepTime: 14,
    groups,
  };
}
