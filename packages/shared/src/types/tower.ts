export type TowerBaseType =
  | 'archer'
  | 'barracks'
  | 'mage'
  | 'artillery'
  | 'frost'
  | 'tesla'
  | 'alchemist'
  | 'sun';

export type TowerId =
  | 'archer_1'
  | 'archer_2'
  | 'archer_3'
  | 'archer_4a'
  | 'archer_4b'
  | 'barracks_1'
  | 'barracks_2'
  | 'barracks_3'
  | 'barracks_4a'
  | 'barracks_4b'
  | 'mage_1'
  | 'mage_2'
  | 'mage_3'
  | 'mage_4a'
  | 'mage_4b'
  | 'artillery_1'
  | 'artillery_2'
  | 'artillery_3'
  | 'artillery_4a'
  | 'artillery_4b'
  | 'frost_1'
  | 'frost_2'
  | 'frost_3'
  | 'frost_4a'
  | 'frost_4b'
  | 'tesla_1'
  | 'tesla_2'
  | 'tesla_3'
  | 'tesla_4a'
  | 'tesla_4b'
  | 'alchemist_1'
  | 'alchemist_2'
  | 'alchemist_3'
  | 'alchemist_4a'
  | 'alchemist_4b'
  | 'sun_1'
  | 'sun_2'
  | 'sun_3'
  | 'sun_4a'
  | 'sun_4b';

export type TargetPriority = 'first' | 'strong' | 'last' | 'close';

export type DamageType = 'physical' | 'magic' | 'true';

export interface TowerSpecialEffect {
  /** Critical strike probability (0..1) */
  critChance?: number;
  /** Critical strike multiplier (e.g. 2.2) */
  critMultiplier?: number;
  /** Armor shred fraction (0..1) applied to target */
  armorPierce?: number;
  /** Poison DoT: damage per second (true damage) */
  poisonDps?: number;
  /** Poison duration in seconds */
  poisonDuration?: number;
  /** Slow factor (0..1, e.g. 0.45 = 45% movement speed reduction) */
  slowFactor?: number;
  /** Slow duration in seconds */
  slowDuration?: number;
  /** Splash AOE radius in logical px */
  splashRadius?: number;
  /** Burn DoT: damage per second (magic/fire) */
  burnDps?: number;
  /** Burn duration in seconds */
  burnDuration?: number;
  /** Chain lightning max bounces (including initial target) */
  chainCount?: number;
  /** Chain bounce max distance in logical px */
  chainRange?: number;
  /** Damage retention per chain bounce (e.g. 0.85) */
  chainFalloff?: number;
  /** Instant-kill / execute chance vs non-boss enemies (0..1) */
  executeChance?: number;
  /** Bonus gold stolen on hit/kill (Shadow Guild / Templar Belltower) */
  bonusGoldOnKill?: number;
}

export interface GarrisonSpec {
  /** Number of soldiers deployed simultaneously */
  unitCount: number;
  /** Soldier max HP */
  unitHp: number;
  /** Soldier melee damage */
  unitDamage: number;
  /** Soldier attack cooldown in seconds */
  unitAttackCooldown: number;
  /** Soldier physical armor (0..0.9) */
  unitArmor: number;
  /** Soldier dodge chance (0..1) */
  unitDodge?: number;
  /** Respawn time in seconds after a soldier dies */
  respawnTime: number;
  /** Soldier sprite key matching manifest.json */
  unitAssetKey: 'ally.soldier' | 'ally.paladin' | 'ally.assassin';
}

export interface TowerDefinition {
  id: TowerId;
  baseType: TowerBaseType;
  tier: 1 | 2 | 3 | 4;
  name: string;
  description: string;
  /** Cost in gold to build (tier 1) or upgrade from parent (tier 2-4) */
  cost: number;
  /** Parent tower ID for upgrades (null for tier 1) */
  parentId: TowerId | null;
  /** Available next upgrade IDs (empty for tier 4) */
  upgradesTo: TowerId[];
  /** Base damage per attack (0 for pure barracks, soldiers deal damage) */
  damage: number;
  damageType: DamageType;
  /** Attacks per second (0 for barracks) */
  attackRate: number;
  /** Attack / rally range in logical px */
  range: number;
  /** Whether tower can target flying enemies */
  canHitAir: boolean;
  /** Projectile speed in logical px/sec (0 for instant/barracks) */
  projectileSpeed: number;
  /** Sprite key in manifest.json */
  assetKey: `tower.${TowerId}`;
  /** Projectile sprite key in manifest.json (null for barracks) */
  projectileKey:
    | 'proj.arrow'
    | 'proj.venom_arrow'
    | 'proj.magic_bolt'
    | 'proj.frost_bolt'
    | 'proj.cannonball'
    | 'proj.lightning'
    | 'proj.acid_flask'
    | 'proj.sun_beam'
    | null;
  /** Attack sound key in audio-manifest.json */
  sfxKey: 'sfx.arrow' | 'sfx.magic' | 'sfx.cannon' | 'sfx.lightning' | 'sfx.sword';
  special?: TowerSpecialEffect;
  garrison?: GarrisonSpec;
}
