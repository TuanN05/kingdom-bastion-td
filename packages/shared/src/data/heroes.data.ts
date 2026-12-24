import type { HeroDefinition, HeroId, HeroLevelStats } from '../types/hero.js';

function buildHeroLevels(config: {
  baseHp: number;
  hpPerLevel: number;
  baseDmg: number;
  dmgPerLevel: number;
  baseArmor: number;
  armorPerLevel: number;
  baseMagicResist: number;
  baseAttackRate: number;
  attackRatePerLevel: number;
}): HeroLevelStats[] {
  const levels: HeroLevelStats[] = [];
  for (let level = 1; level <= 10; level++) {
    const idx = level - 1;
    levels.push({
      level,
      xpRequired: idx === 0 ? 0 : Math.round(120 * Math.pow(idx, 1.45)),
      maxHp: Math.round(config.baseHp + idx * config.hpPerLevel),
      damage: Math.round(config.baseDmg + idx * config.dmgPerLevel),
      armor: Number(Math.min(0.8, config.baseArmor + idx * config.armorPerLevel).toFixed(2)),
      magicResist: config.baseMagicResist,
      attackRate: Number((config.baseAttackRate + idx * config.attackRatePerLevel).toFixed(2)),
    });
  }
  return levels;
}

export const HEROES: Record<HeroId, HeroDefinition> = {
  sir_roland: {
    id: 'sir_roland',
    name: 'Sir Roland',
    title: 'Bastion Bulwark',
    description: 'Stalwart knight who intercepts up to 2 foes, endures heavy blows, and rallies nearby defenders.',
    combatStyle: 'melee',
    damageType: 'physical',
    moveSpeed: 135,
    attackRange: 44,
    blockCount: 2,
    canHitAir: false,
    respawnTime: 18,
    outOfCombatRegen: 22,
    unlockStars: 0,
    skillTargeting: 'self',
    assetKey: 'hero.sir_roland',
    projectileKey: null,
    maxLevel: 10,
    levels: buildHeroLevels({
      baseHp: 320,
      hpPerLevel: 48,
      baseDmg: 22,
      dmgPerLevel: 5.5,
      baseArmor: 0.35,
      armorPerLevel: 0.03,
      baseMagicResist: 0.15,
      baseAttackRate: 1.0,
      attackRatePerLevel: 0.04,
    }),
    skill: {
      id: 'shield_slam',
      name: 'Bastion Slam',
      description: 'Smashes the ground around Sir Roland, dealing heavy AOE damage and healing himself.',
      cooldown: 12,
      radius: 85,
      damageMultiplier: 2.4,
      healAmount: 85,
      slowFactor: 0.4,
      slowDuration: 2.5,
    },
  },
  lyra: {
    id: 'lyra',
    name: 'Lyra Starwind',
    title: 'Arcane Huntress',
    description: 'Swift ranged markswoman whose enchanted arrows strike ground and flying enemies from afar.',
    combatStyle: 'ranged',
    damageType: 'magic',
    moveSpeed: 160,
    attackRange: 230,
    blockCount: 0,
    canHitAir: true,
    respawnTime: 16,
    outOfCombatRegen: 14,
    unlockStars: 0,
    skillTargeting: 'ground',
    assetKey: 'hero.lyra',
    projectileKey: 'proj.magic_bolt',
    maxLevel: 10,
    levels: buildHeroLevels({
      baseHp: 210,
      hpPerLevel: 26,
      baseDmg: 28,
      dmgPerLevel: 7,
      baseArmor: 0.1,
      armorPerLevel: 0.015,
      baseMagicResist: 0.3,
      baseAttackRate: 1.35,
      attackRatePerLevel: 0.06,
    }),
    skill: {
      id: 'starfall_volley',
      name: 'Starfall Volley',
      description: 'Unleashes a barrage of radiant arrows that chill and burst all foes in an area.',
      cooldown: 14,
      radius: 105,
      damageMultiplier: 2.8,
      slowFactor: 0.35,
      slowDuration: 3.0,
    },
  },
  ignis: {
    id: 'ignis',
    name: 'Ignis',
    title: 'The Pyromancer',
    description: 'Volcanic flame archmage whose splashing fireballs scorch ground and flying hordes with lingering burn.',
    combatStyle: 'ranged',
    damageType: 'magic',
    moveSpeed: 145,
    attackRange: 175,
    blockCount: 0,
    canHitAir: true,
    respawnTime: 18,
    outOfCombatRegen: 15,
    unlockStars: 6,
    skillTargeting: 'ground',
    splashRadius: 42,
    basicBurnDps: 10,
    basicBurnDuration: 3.0,
    assetKey: 'hero.ignis',
    projectileKey: 'proj.meteor',
    maxLevel: 10,
    levels: buildHeroLevels({
      baseHp: 235,
      hpPerLevel: 30,
      baseDmg: 30,
      dmgPerLevel: 7.5,
      baseArmor: 0.12,
      armorPerLevel: 0.015,
      baseMagicResist: 0.35,
      baseAttackRate: 1.05,
      attackRatePerLevel: 0.05,
    }),
    skill: {
      id: 'phoenix_nova',
      name: 'Phoenix Nova',
      description: 'Unleashes a blazing fire phoenix scorching a wide area with molten flames.',
      cooldown: 22,
      radius: 135,
      damageMultiplier: 3.4,
      burnDps: 24,
      burnDuration: 4,
    },
  },
};

export const HERO_LIST: HeroDefinition[] = Object.values(HEROES);
