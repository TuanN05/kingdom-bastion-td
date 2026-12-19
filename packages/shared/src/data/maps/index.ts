import type { MapDefinition, MapId } from '../../types/map.js';
import { MAP_01 } from './map_01.js';
import { MAP_02 } from './map_02.js';
import { MAP_03 } from './map_03.js';
import { MAP_04 } from './map_04.js';
import { MAP_05 } from './map_05.js';
import { MAP_ENDLESS, generateEndlessWave, getEndlessEnemyHpMultiplier } from './endless.js';

export const MAPS: Record<MapId, MapDefinition> = {
  map_01: MAP_01,
  map_02: MAP_02,
  map_03: MAP_03,
  map_04: MAP_04,
  map_05: MAP_05,
  endless: MAP_ENDLESS,
};

export const MAP_LIST: MapDefinition[] = [
  MAP_01,
  MAP_02,
  MAP_03,
  MAP_04,
  MAP_05,
  MAP_ENDLESS,
];

export const CAMPAIGN_MAPS: MapDefinition[] = [
  MAP_01,
  MAP_02,
  MAP_03,
  MAP_04,
  MAP_05,
];

export {
  MAP_01,
  MAP_02,
  MAP_03,
  MAP_04,
  MAP_05,
  MAP_ENDLESS,
  generateEndlessWave,
  getEndlessEnemyHpMultiplier,
};
