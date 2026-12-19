import type { MapDefinition } from '../../types/map.js';

export const MAP_02: MapDefinition = {
  id: 'map_02',
  order: 2,
  name: 'Misty Marsh',
  subtitle: 'Twin Bridges of Mire',
  biome: 'misty_marsh',
  isEndless: false,
  difficulty: 2,
  width: 1280,
  height: 720,
  backgroundKey: 'map.map_02',
  startingGold: 300,
  startingLives: 20,
  heroSpawn: { x: 860, y: 360 },
  unlockAfter: 'map_01',
  paths: [
    {
      id: 'north',
      waypoints: [
        { x: 0, y: 175 },
        { x: 350, y: 175 },
        { x: 540, y: 355 },
        { x: 880, y: 355 },
        { x: 1020, y: 235 },
        { x: 1280, y: 235 },
      ],
    },
    {
      id: 'south',
      waypoints: [
        { x: 0, y: 540 },
        { x: 350, y: 540 },
        { x: 540, y: 355 },
        { x: 880, y: 355 },
        { x: 1020, y: 235 },
        { x: 1280, y: 235 },
      ],
    },
  ],
  buildSlots: [
    { id: 'm2_s1', x: 185, y: 105 },
    { id: 'm2_s2', x: 240, y: 265 },
    { id: 'm2_s3', x: 240, y: 450 },
    { id: 'm2_s4', x: 185, y: 610 },
    { id: 'm2_s5', x: 455, y: 165 },
    { id: 'm2_s6', x: 455, y: 545 },
    { id: 'm2_s7', x: 675, y: 265 },
    { id: 'm2_s8', x: 675, y: 445 },
    { id: 'm2_s9', x: 895, y: 240 },
    { id: 'm2_s10', x: 1040, y: 345 },
    { id: 'm2_s11', x: 1135, y: 155 },
  ],
  waves: [
    {
      waveNumber: 1,
      announcement: 'Raiders emerge from both swamp trails!',
      earlyCallBonus: 20,
      prepTime: 10,
      groups: [
        { enemyId: 'goblin', count: 7, interval: 1.0, delay: 0, pathId: 'north' },
        { enemyId: 'goblin', count: 7, interval: 1.0, delay: 1.5, pathId: 'south' },
      ],
    },
    {
      waveNumber: 2,
      earlyCallBonus: 25,
      prepTime: 12,
      groups: [
        { enemyId: 'wolf', count: 6, interval: 0.9, delay: 0, pathId: 'north' },
        { enemyId: 'goblin', count: 10, interval: 0.8, delay: 2, pathId: 'south' },
      ],
    },
    {
      waveNumber: 3,
      announcement: 'Dark Acolytes resist magic — counter with Archers or Artillery!',
      earlyCallBonus: 25,
      prepTime: 12,
      groups: [
        { enemyId: 'dark_acolyte', count: 6, interval: 1.3, delay: 0, pathId: 'north' },
        { enemyId: 'orc_knight', count: 4, interval: 1.8, delay: 1, pathId: 'south' },
      ],
    },
    {
      waveNumber: 4,
      earlyCallBonus: 30,
      prepTime: 13,
      groups: [
        { enemyId: 'harpy', count: 7, interval: 1.1, delay: 0, pathId: 'north' },
        { enemyId: 'wolf', count: 9, interval: 0.75, delay: 2, pathId: 'south' },
      ],
    },
    {
      waveNumber: 5,
      earlyCallBonus: 30,
      prepTime: 14,
      groups: [
        { enemyId: 'orc_knight', count: 6, interval: 1.5, delay: 0, pathId: 'north' },
        { enemyId: 'shaman', count: 2, interval: 2.8, delay: 2, pathId: 'north' },
        { enemyId: 'dark_acolyte', count: 7, interval: 1.2, delay: 3, pathId: 'south' },
      ],
    },
    {
      waveNumber: 6,
      earlyCallBonus: 35,
      prepTime: 14,
      groups: [
        { enemyId: 'goblin', count: 16, interval: 0.5, delay: 0, pathId: 'north' },
        { enemyId: 'goblin', count: 16, interval: 0.5, delay: 0.5, pathId: 'south' },
        { enemyId: 'harpy', count: 6, interval: 1.0, delay: 6, pathId: 'north' },
      ],
    },
    {
      waveNumber: 7,
      earlyCallBonus: 40,
      prepTime: 14,
      groups: [
        { enemyId: 'golem', count: 2, interval: 4.5, delay: 0, pathId: 'south' },
        { enemyId: 'shaman', count: 3, interval: 2.4, delay: 2, pathId: 'south' },
        { enemyId: 'wolf', count: 10, interval: 0.65, delay: 4, pathId: 'north' },
      ],
    },
    {
      waveNumber: 8,
      earlyCallBonus: 40,
      prepTime: 14,
      groups: [
        { enemyId: 'wraith', count: 6, interval: 1.3, delay: 0, pathId: 'north' },
        { enemyId: 'orc_knight', count: 6, interval: 1.4, delay: 2, pathId: 'south' },
        { enemyId: 'harpy', count: 8, interval: 0.9, delay: 5, pathId: 'south' },
      ],
    },
    {
      waveNumber: 9,
      earlyCallBonus: 45,
      prepTime: 15,
      groups: [
        { enemyId: 'golem', count: 2, interval: 4.0, delay: 0, pathId: 'north' },
        { enemyId: 'dark_acolyte', count: 10, interval: 1.0, delay: 2, pathId: 'north' },
        { enemyId: 'wraith', count: 6, interval: 1.2, delay: 5, pathId: 'south' },
      ],
    },
    {
      waveNumber: 10,
      earlyCallBonus: 50,
      prepTime: 15,
      groups: [
        { enemyId: 'wyvern', count: 3, interval: 3.0, delay: 0, pathId: 'north' },
        { enemyId: 'orc_knight', count: 8, interval: 1.2, delay: 1, pathId: 'south' },
        { enemyId: 'shaman', count: 3, interval: 2.2, delay: 3, pathId: 'south' },
      ],
    },
    {
      waveNumber: 11,
      announcement: 'The Mire Horde surges across the bridges!',
      earlyCallBonus: 60,
      prepTime: 16,
      groups: [
        { enemyId: 'golem', count: 3, interval: 3.8, delay: 0, pathId: 'north' },
        { enemyId: 'golem', count: 2, interval: 4.5, delay: 2, pathId: 'south' },
        { enemyId: 'wraith', count: 8, interval: 1.1, delay: 4, pathId: 'north' },
        { enemyId: 'wyvern', count: 4, interval: 2.6, delay: 6, pathId: 'south' },
        { enemyId: 'shaman', count: 4, interval: 2.0, delay: 3, pathId: 'north' },
      ],
    },
  ],
};
