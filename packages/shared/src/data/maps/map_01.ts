import type { MapDefinition } from '../../types/map.js';

export const MAP_01: MapDefinition = {
  id: 'map_01',
  order: 1,
  name: 'Emerald Valley',
  subtitle: 'The Outer Watch',
  biome: 'emerald_valley',
  isEndless: false,
  difficulty: 1,
  width: 1280,
  height: 720,
  backgroundKey: 'map.map_01',
  startingGold: 260,
  startingLives: 20,
  heroSpawn: { x: 1020, y: 360 },
  unlockAfter: null,
  paths: [
    {
      id: 'main',
      waypoints: [
        { x: 0, y: 200 },
        { x: 260, y: 200 },
        { x: 320, y: 490 },
        { x: 640, y: 490 },
        { x: 700, y: 200 },
        { x: 980, y: 200 },
        { x: 1040, y: 370 },
        { x: 1280, y: 370 },
      ],
    },
  ],
  buildSlots: [
    { id: 'm1_s1', x: 165, y: 125 },
    { id: 'm1_s2', x: 195, y: 295 },
    { id: 'm1_s3', x: 400, y: 380 },
    { id: 'm1_s4', x: 485, y: 570 },
    { id: 'm1_s5', x: 565, y: 380 },
    { id: 'm1_s6', x: 605, y: 195 },
    { id: 'm1_s7', x: 830, y: 120 },
    { id: 'm1_s8', x: 845, y: 295 },
    { id: 'm1_s9', x: 1125, y: 280 },
    { id: 'm1_s10', x: 1125, y: 460 },
  ],
  waves: [
    {
      waveNumber: 1,
      announcement: 'Goblin scouts approach the valley!',
      earlyCallBonus: 15,
      prepTime: 10,
      groups: [{ enemyId: 'goblin', count: 8, interval: 1.1, delay: 0, pathId: 'main' }],
    },
    {
      waveNumber: 2,
      earlyCallBonus: 20,
      prepTime: 12,
      groups: [
        { enemyId: 'goblin', count: 10, interval: 0.9, delay: 0, pathId: 'main' },
        { enemyId: 'wolf', count: 4, interval: 1.0, delay: 6, pathId: 'main' },
      ],
    },
    {
      waveNumber: 3,
      earlyCallBonus: 25,
      prepTime: 12,
      groups: [
        { enemyId: 'wolf', count: 7, interval: 0.85, delay: 0, pathId: 'main' },
        { enemyId: 'goblin', count: 10, interval: 0.8, delay: 4, pathId: 'main' },
      ],
    },
    {
      waveNumber: 4,
      announcement: 'Armored Orc Ironclads march — build Mage towers!',
      earlyCallBonus: 25,
      prepTime: 14,
      groups: [
        { enemyId: 'orc_knight', count: 4, interval: 2.0, delay: 0, pathId: 'main' },
        { enemyId: 'goblin', count: 12, interval: 0.75, delay: 2, pathId: 'main' },
      ],
    },
    {
      waveNumber: 5,
      earlyCallBonus: 30,
      prepTime: 14,
      groups: [
        { enemyId: 'wolf', count: 10, interval: 0.7, delay: 0, pathId: 'main' },
        { enemyId: 'orc_knight', count: 5, interval: 1.8, delay: 5, pathId: 'main' },
      ],
    },
    {
      waveNumber: 6,
      announcement: 'Gale Harpies overhead — Archers and Mages can hit flyers!',
      earlyCallBonus: 30,
      prepTime: 14,
      groups: [
        { enemyId: 'harpy', count: 6, interval: 1.3, delay: 0, pathId: 'main' },
        { enemyId: 'goblin', count: 14, interval: 0.65, delay: 3, pathId: 'main' },
      ],
    },
    {
      waveNumber: 7,
      earlyCallBonus: 35,
      prepTime: 14,
      groups: [
        { enemyId: 'orc_knight', count: 6, interval: 1.6, delay: 0, pathId: 'main' },
        { enemyId: 'shaman', count: 2, interval: 3.0, delay: 3, pathId: 'main' },
        { enemyId: 'wolf', count: 8, interval: 0.7, delay: 8, pathId: 'main' },
      ],
    },
    {
      waveNumber: 8,
      earlyCallBonus: 40,
      prepTime: 15,
      groups: [
        { enemyId: 'harpy', count: 9, interval: 1.0, delay: 0, pathId: 'main' },
        { enemyId: 'dark_acolyte', count: 6, interval: 1.4, delay: 4, pathId: 'main' },
        { enemyId: 'orc_knight', count: 5, interval: 1.6, delay: 8, pathId: 'main' },
      ],
    },
    {
      waveNumber: 9,
      earlyCallBonus: 45,
      prepTime: 15,
      groups: [
        { enemyId: 'golem', count: 2, interval: 4.5, delay: 0, pathId: 'main' },
        { enemyId: 'shaman', count: 3, interval: 2.5, delay: 2, pathId: 'main' },
        { enemyId: 'wolf', count: 12, interval: 0.6, delay: 7, pathId: 'main' },
      ],
    },
    {
      waveNumber: 10,
      announcement: 'Final Assault on Emerald Valley!',
      earlyCallBonus: 50,
      prepTime: 15,
      groups: [
        { enemyId: 'golem', count: 3, interval: 4.0, delay: 0, pathId: 'main' },
        { enemyId: 'orc_knight', count: 8, interval: 1.2, delay: 2, pathId: 'main' },
        { enemyId: 'shaman', count: 3, interval: 2.5, delay: 5, pathId: 'main' },
        { enemyId: 'harpy', count: 10, interval: 0.9, delay: 7, pathId: 'main' },
      ],
    },
  ],
};
