import type { RegionDefinition, RegionId } from '../types/map.js';

export interface PrologueChronicle {
  title: string;
  subtitle: string;
  summary: string;
}

export const PROLOGUE_CHRONICLE: PrologueChronicle = {
  title: 'Night of the Obsidian Eclipse',
  subtitle: 'The Five Elder Seals Shatter',
  summary:
    'Beneath a blackened moon, Siege Warlord Malakor sundered the Five Elder Seals binding the borderlands. From the green vales to the volcanic forge, the Royal Bastion marches east to reforge every ward before darkness swallows the realm.',
};

export const REGIONS: Record<RegionId, RegionDefinition> = {
  region_01: {
    id: 'region_01',
    order: 1,
    romanNumeral: 'I',
    biome: 'emerald_valley',
    isEndless: false,
    name: 'Emerald Valley',
    eventTitle: 'Breach of the Outer Watch',
    chronicle:
      'Goblin warbands and dire wolves pour through the shattered first ward, burning watchtowers along the river road. Sir Roland rallies the frontier garrison to hold the stone bridges and drive the raiders back beyond the Timberline.',
    milestoneNote:
      'First Elder Seal restored — Sir Roland secures the frontier supply road into the eastern wilds.',
    worldMapPos: { x: 16, y: 64 },
    mapIds: ['map_01', 'map_01_b', 'map_01_c'],
    unlockAfterRegion: null,
    heroHighlightId: 'sir_roland',
  },
  region_02: {
    id: 'region_02',
    order: 2,
    romanNumeral: 'II',
    biome: 'misty_marsh',
    isEndless: false,
    name: 'Misty Marsh',
    eventTitle: 'Blight of the Sunken Mire',
    chronicle:
      'A sickly fog blankets the marshland causeways as Blood Shamans and Dread Necromancers raise forgotten legions from the peat. Lyra Starwind scouts the twin crossings, guiding arcane volleys through the gloom toward the Altar of the Bog.',
    milestoneNote:
      'Second Elder Seal cleansed — Lyra Starwind purges the necrotic fog and opens the northern ascent.',
    worldMapPos: { x: 33, y: 38 },
    mapIds: ['map_02_a', 'map_02', 'map_02_c'],
    unlockAfterRegion: 'region_01',
    heroHighlightId: 'lyra',
  },
  region_03: {
    id: 'region_03',
    order: 3,
    romanNumeral: 'III',
    biome: 'frostpeak_pass',
    isEndless: false,
    name: 'Frostpeak Pass',
    eventTitle: 'Siege of the Howling Peaks',
    chronicle:
      'Dread Wyverns descend from blizzard-wracked crags while Phantom Wraiths slip past frozen ramparts along the high ridge. Only disciplined crossfire across the alpine switchbacks can reclaim the Gate of Eternal Ice.',
    milestoneNote:
      'Third Elder Seal reforged — the Frostpeak citadel beacons burn bright above the mountain pass.',
    worldMapPos: { x: 52, y: 66 },
    mapIds: ['map_03_a', 'map_03', 'map_03_c'],
    unlockAfterRegion: 'region_02',
  },
  region_04: {
    id: 'region_04',
    order: 4,
    romanNumeral: 'IV',
    biome: 'ashen_caldera',
    isEndless: false,
    name: 'Ashen Caldera',
    eventTitle: 'Awakening of the Warforge',
    chronicle:
      'Deep within the volcanic rim, Malakor’s foundry hammers out Obsidian Golems fueled by restless magma vents. Ignis the Pyromancer joins the vanguard, turning the caldera’s own fire against the advancing iron tide.',
    milestoneNote:
      'Fourth Elder Seal kindled — Ignis shatters the Warforge furnaces and exposes the Obsidian Bastion.',
    worldMapPos: { x: 71, y: 36 },
    mapIds: ['map_04_a', 'map_04', 'map_04_c'],
    unlockAfterRegion: 'region_03',
    heroHighlightId: 'ignis',
  },
  region_05: {
    id: 'region_05',
    order: 5,
    romanNumeral: 'V',
    biome: 'obsidian_bastion',
    isEndless: false,
    name: 'Obsidian Bastion',
    eventTitle: 'Reckoning of the Eclipse',
    chronicle:
      'Beneath the eclipsed sky stands the dark fortress of Malakor the Siege Warlord, guarded by twin breach roads and shattered runic halls. Every tower, synergy, and champion must unite for the final assault upon his throne.',
    milestoneNote:
      'Fifth Elder Seal victorious — Malakor falls and the Obsidian Eclipse breaks across the kingdom.',
    worldMapPos: { x: 86, y: 60 },
    mapIds: ['map_05_a', 'map_05_b', 'map_05'],
    unlockAfterRegion: 'region_04',
  },
  region_rift: {
    id: 'region_rift',
    order: 6,
    romanNumeral: '∞',
    biome: 'eternal_siege',
    isEndless: true,
    name: 'The Shattered Rift',
    eventTitle: 'Echoes Beyond the Eclipse',
    chronicle:
      'Where the broken seals bled into the astral veil, a tear in reality pours endless waves from every conquered frontier. Test your grandest bastions against infinite escalating sieges for immortal glory.',
    milestoneNote:
      'The Rift never truly closes — legends are forged by how many waves your bastion endures.',
    worldMapPos: { x: 55, y: 18 },
    mapIds: ['endless'],
    unlockAfterRegion: null,
  },
};

export const REGION_LIST: RegionDefinition[] = [
  REGIONS.region_01,
  REGIONS.region_02,
  REGIONS.region_03,
  REGIONS.region_04,
  REGIONS.region_05,
  REGIONS.region_rift,
];

export const CAMPAIGN_REGIONS: RegionDefinition[] = [
  REGIONS.region_01,
  REGIONS.region_02,
  REGIONS.region_03,
  REGIONS.region_04,
  REGIONS.region_05,
];
