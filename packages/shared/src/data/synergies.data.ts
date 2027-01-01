import type { ElementalSynergyId, SynergyDefinition } from '../types/synergy.js';

export const SYNERGIES: Record<ElementalSynergyId, SynergyDefinition> = {
  shatter: {
    id: 'shatter',
    name: 'Shatter',
    title: 'Brittle Frostbreak',
    triggerSummary: 'Slowed or Frozen enemy (Frost Spire / Frost Sanctum) struck by Artillery or Marksman',
    bonusDescription: '+45% bonus damage and a 75px glacial shatter AOE burst.',
    accentColor: '#38bdf8',
    iconKey: 'proj.frost_bolt',
  },
  superconduct: {
    id: 'superconduct',
    name: 'Superconduct',
    title: 'Venomous Arc',
    triggerSummary: 'Poisoned enemy (Plague Alchemist / Venom Ranger) struck by Storm Conduit or Tesla Coil',
    bonusDescription: 'Shreds Armor & Magic Resist by 40% for 4 seconds.',
    accentColor: '#a855f7',
    iconKey: 'proj.lightning',
  },
  inferno: {
    id: 'inferno',
    name: 'Inferno',
    title: 'Molten Detonation',
    triggerSummary: 'Burning enemy (Hellfire Mortar / Wildfire Chemist / Sun Sanctum) struck by Arcane Spire, Sir Roland, or Ignis',
    bonusDescription: 'Triggers an AOE True Damage detonation and spreads burn to nearby foes.',
    accentColor: '#f97316',
    iconKey: 'proj.meteor',
  },
  holy_rally: {
    id: 'holy_rally',
    name: 'Holy Rally',
    title: 'Sacred Aegis',
    triggerSummary: 'Paladin Keep garrison fighting near Sir Roland, a Mage Tower, or a Sun Sanctum',
    bonusDescription: 'Grants +25% Armor and 2x health regeneration to allied defenders.',
    accentColor: '#facc15',
    iconKey: 'icon.shield',
  },
};

export const SYNERGY_LIST: SynergyDefinition[] = Object.values(SYNERGIES);
