import type { MapDefinition, MapId, RegionId } from '../../types/map.js';
import { MAP_01 } from './map_01.js';
import { MAP_01_B } from './map_01_b.js';
import { MAP_01_C } from './map_01_c.js';
import { MAP_02_A } from './map_02_a.js';
import { MAP_02 } from './map_02.js';
import { MAP_02_C } from './map_02_c.js';
import { MAP_03_A } from './map_03_a.js';
import { MAP_03 } from './map_03.js';
import { MAP_03_C } from './map_03_c.js';
import { MAP_04_A } from './map_04_a.js';
import { MAP_04 } from './map_04.js';
import { MAP_04_C } from './map_04_c.js';
import { MAP_05_A } from './map_05_a.js';
import { MAP_05_B } from './map_05_b.js';
import { MAP_05 } from './map_05.js';
import { MAP_ENDLESS, generateEndlessWave, getEndlessEnemyHpMultiplier } from './endless.js';

export const MAPS: Record<MapId, MapDefinition> = {
  map_01: MAP_01,
  map_01_b: MAP_01_B,
  map_01_c: MAP_01_C,
  map_02_a: MAP_02_A,
  map_02: MAP_02,
  map_02_c: MAP_02_C,
  map_03_a: MAP_03_A,
  map_03: MAP_03,
  map_03_c: MAP_03_C,
  map_04_a: MAP_04_A,
  map_04: MAP_04,
  map_04_c: MAP_04_C,
  map_05_a: MAP_05_A,
  map_05_b: MAP_05_B,
  map_05: MAP_05,
  endless: MAP_ENDLESS,
};

export const CAMPAIGN_MAPS: MapDefinition[] = [
  MAP_01,
  MAP_01_B,
  MAP_01_C,
  MAP_02_A,
  MAP_02,
  MAP_02_C,
  MAP_03_A,
  MAP_03,
  MAP_03_C,
  MAP_04_A,
  MAP_04,
  MAP_04_C,
  MAP_05_A,
  MAP_05_B,
  MAP_05,
];

export const MAP_LIST: MapDefinition[] = [...CAMPAIGN_MAPS, MAP_ENDLESS];

export const ALL_MAP_IDS: MapId[] = MAP_LIST.map((m) => m.id);

export function getMapsByRegion(regionId: RegionId): MapDefinition[] {
  return MAP_LIST.filter((m) => m.regionId === regionId).sort(
    (a, b) => a.stageNumber - b.stageNumber,
  );
}

export {
  MAP_01,
  MAP_01_B,
  MAP_01_C,
  MAP_02_A,
  MAP_02,
  MAP_02_C,
  MAP_03_A,
  MAP_03,
  MAP_03_C,
  MAP_04_A,
  MAP_04,
  MAP_04_C,
  MAP_05_A,
  MAP_05_B,
  MAP_05,
  MAP_ENDLESS,
  generateEndlessWave,
  getEndlessEnemyHpMultiplier,
};
