export type TechBranchId =
  | 'archer'
  | 'barracks'
  | 'mage'
  | 'artillery'
  | 'hero_spells';

export type TechNodeId =
  | 'archer_t1'
  | 'archer_t2'
  | 'archer_t3'
  | 'barracks_t1'
  | 'barracks_t2'
  | 'barracks_t3'
  | 'mage_t1'
  | 'mage_t2'
  | 'mage_t3'
  | 'artillery_t1'
  | 'artillery_t2'
  | 'artillery_t3'
  | 'hero_spells_t1'
  | 'hero_spells_t2'
  | 'hero_spells_t3';

export type TechEffectKey =
  | 'archer_range_pct'
  | 'archer_damage_pct'
  | 'archer_crit_chance_add'
  | 'barracks_hp_pct'
  | 'barracks_respawn_pct'
  | 'barracks_armor_add'
  | 'mage_damage_pct'
  | 'mage_attack_rate_pct'
  | 'mage_cost_discount_pct'
  | 'artillery_splash_pct'
  | 'artillery_damage_pct'
  | 'artillery_burn_dps_add'
  | 'hero_hp_damage_pct'
  | 'spell_cooldown_pct'
  | 'starting_gold_add';

export interface TechNodeDefinition {
  id: TechNodeId;
  branch: TechBranchId;
  tier: 1 | 2 | 3;
  name: string;
  description: string;
  /** Cost in stars earned from campaign maps */
  starCost: number;
  /** Prerequisite node in the same branch (null for tier 1) */
  requires: TechNodeId | null;
  effectKey: TechEffectKey;
  /** Numeric modifier (e.g. 0.12 for +12%, 40 for +40 gold, -0.15 for -15% cooldown) */
  effectValue: number;
}
