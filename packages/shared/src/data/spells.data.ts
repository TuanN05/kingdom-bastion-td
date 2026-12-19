import type { SpellDefinition, SpellId } from '../types/spell.js';

export const SPELLS: Record<SpellId, SpellDefinition> = {
  reinforcements: {
    id: 'reinforcements',
    name: 'Call Reinforcements',
    description: 'Summons 2 valiant militia fighters to any road point for 15 seconds to stall enemies.',
    cooldown: 18,
    targetRadius: 56,
    iconKey: 'icon.reinforcements',
    sfxKey: 'sfx.reinforcements',
    summon: {
      unitCount: 2,
      unitHp: 110,
      unitDamage: 12,
      unitArmor: 0.2,
      unitAttackCooldown: 1.0,
      duration: 15,
      unitAssetKey: 'ally.militia',
    },
  },
  meteor_strike: {
    id: 'meteor_strike',
    name: 'Meteor Strike',
    description: 'Calls down 3 blazing meteors that deal massive AOE true/magic fire damage and scorch survivors.',
    cooldown: 45,
    targetRadius: 115,
    iconKey: 'icon.meteor_strike',
    sfxKey: 'sfx.meteor',
    damage: {
      damage: 210,
      damageType: 'true',
      radius: 115,
      meteorCount: 3,
      burnDps: 28,
      burnDuration: 4,
    },
  },
};

export const SPELL_LIST: SpellDefinition[] = Object.values(SPELLS);
