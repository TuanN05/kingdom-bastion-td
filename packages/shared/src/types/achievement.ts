export type AchievementId =
  | 'first_victory'
  | 'flawless_defender'
  | 'shatter_master'
  | 'elemental_tactician'
  | 'boss_slayer'
  | 'heroic_champion'
  | 'iron_will'
  | 'endless_survivor'
  | 'unstoppable_streak'
  | 'grand_architect'
  | 'pyromancer_awakened'
  | 'landmark_strategist';

export interface AchievementDefinition {
  id: AchievementId;
  name: string;
  description: string;
  starReward: number;
  iconKey: string;
}
