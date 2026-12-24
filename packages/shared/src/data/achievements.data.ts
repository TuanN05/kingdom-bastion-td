import type { AchievementDefinition, AchievementId } from '../types/achievement.js';

export const ACHIEVEMENTS: Record<AchievementId, AchievementDefinition> = {
  first_victory: {
    id: 'first_victory',
    name: 'First Bastion Held',
    description: 'Achieve your first campaign stage victory.',
    starReward: 1,
    iconKey: 'icon.star',
  },
  flawless_defender: {
    id: 'flawless_defender',
    name: 'Flawless Defender',
    description: 'Win any campaign stage with all 20 bastion lives intact.',
    starReward: 1,
    iconKey: 'icon.heart',
  },
  shatter_master: {
    id: 'shatter_master',
    name: 'Shatter Master',
    description: 'Trigger the Shatter elemental synergy 10 times in battle.',
    starReward: 1,
    iconKey: 'proj.frost_bolt',
  },
  elemental_tactician: {
    id: 'elemental_tactician',
    name: 'Elemental Tactician',
    description: 'Trigger at least 3 distinct elemental synergies in a single battle.',
    starReward: 1,
    iconKey: 'proj.lightning',
  },
  boss_slayer: {
    id: 'boss_slayer',
    name: 'Warlord’s Bane',
    description: 'Defeat Malakor the Siege Warlord on Obsidian Bastion.',
    starReward: 1,
    iconKey: 'icon.skull',
  },
  heroic_champion: {
    id: 'heroic_champion',
    name: 'Heroic Champion',
    description: 'Conquer any stage in Heroic Challenge mode.',
    starReward: 1,
    iconKey: 'icon.shield',
  },
  iron_will: {
    id: 'iron_will',
    name: 'Iron Will',
    description: 'Conquer any stage in Iron Challenge mode with restricted towers.',
    starReward: 1,
    iconKey: 'icon.shield',
  },
  endless_survivor: {
    id: 'endless_survivor',
    name: 'Eternal Sentinel',
    description: 'Survive to Wave 15 or higher in Eternal Siege Endless mode.',
    starReward: 1,
    iconKey: 'icon.skull',
  },
  unstoppable_streak: {
    id: 'unstoppable_streak',
    name: 'Unstoppable Streak',
    description: 'Reach a 10+ rapid kill streak during battle.',
    starReward: 1,
    iconKey: 'icon.meteor_strike',
  },
  grand_architect: {
    id: 'grand_architect',
    name: 'Grand Architect',
    description: 'Build or upgrade 4 Tier-4 evolution towers in a single battle.',
    starReward: 1,
    iconKey: 'icon.gold',
  },
  pyromancer_awakened: {
    id: 'pyromancer_awakened',
    name: 'Pyromancer Awakened',
    description: 'Unlock Ignis the Pyromancer by earning 6 total stars.',
    starReward: 1,
    iconKey: 'icon.meteor_strike',
  },
  landmark_strategist: {
    id: 'landmark_strategist',
    name: 'Landmark Strategist',
    description: 'Activate an interactive battlefield landmark 3 times in one battle.',
    starReward: 1,
    iconKey: 'icon.reinforcements',
  },
};

export const ACHIEVEMENT_LIST: AchievementDefinition[] = Object.values(ACHIEVEMENTS);
