import type {
  BattlePhase,
  DamageType,
  ElementalSynergyId,
  EnemyId,
  GameMode,
  HeroId,
  MapDefinition,
  MapLandmarkDefinition,
  SpellId,
  TargetPriority,
  TechModifiers,
  TechNodeId,
  TowerBaseType,
  TowerId,
  Vec2,
  WaveDefinition,
  WaveGroup,
} from '@kingdom-bastion/shared';
import type {
  RenderAllyKind,
  RenderGroundZoneKind,
  RenderProjectileKind,
} from '../contracts.js';
import type { EventBus } from '../EventBus.js';
import type { CompiledPath } from '../math.js';

export interface SimTower {
  instanceId: string;
  slotId: string;
  towerId: TowerId;
  baseType: TowerBaseType;
  tier: 1 | 2 | 3 | 4;
  x: number;
  y: number;
  priority: TargetPriority;
  totalInvested: number;
  attackCooldown: number;
  attackCooldownTotal: number;
  rallyPoint?: Vec2;
  stunnedUntil: number;
  angle: number;
  kills: number;
  /** Counter for periodic T4 specials (Arcane Spire teleport-back, Frost Sanctum freeze) */
  shotsFired: number;
  /** Respawn timers for fallen barracks soldiers */
  soldierRespawnTimers: number[];
}

export interface SimEnemy {
  instanceId: string;
  enemyId: EnemyId;
  pathId: string;
  pathDistance: number;
  pathProgress: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  armor: number;
  magicResist: number;
  baseSpeed: number;
  meleeDamage: number;
  meleeCooldown: number;
  meleeTimer: number;
  goldReward: number;
  scoreReward: number;
  livesCost: number;
  radius: number;
  isFlying: boolean;
  isBoss: boolean;
  isUnblockable: boolean;
  /** Status effects */
  slowFactor: number;
  slowRemaining: number;
  poisonDps: number;
  poisonRemaining: number;
  poisonSourceId?: string;
  burnDps: number;
  burnRemaining: number;
  burnSourceId?: string;
  stunRemaining: number;
  hasteMultiplier: number;
  hasteRemaining: number;
  /** Armor & magic resist shred (Superconduct synergy, up to 0.40) */
  shredAmount: number;
  shredRemaining: number;
  /** Internal cooldown timestamp to prevent Inferno chain infinite loops */
  infernoCooldownUntil: number;
  /** Melee engagement (ally instanceId or 'hero') */
  engagedById?: string;
  /** Enemy special ability cooldown */
  abilityTimer: number;
  /** Boss secondary ability timers (tower stun / minion summon) */
  bossStunTimer: number;
  bossSummonTimer: number;
  /** Cap summons per necromancer/boss to keep runs balanced and validator-safe */
  summonsSpawned: number;
  dead: boolean;
  leaked: boolean;
}

export interface SimAlly {
  instanceId: string;
  kind: RenderAllyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  damage: number;
  armor: number;
  dodgeChance: number;
  critChance: number;
  critMultiplier: number;
  bonusGoldOnKill: number;
  attackCooldown: number;
  attackTimer: number;
  targetEnemyId?: string;
  rallyX: number;
  rallyY: number;
  slotOffsetX: number;
  slotOffsetY: number;
  /** Remaining TTL for temporary spell militia (undefined for permanent barracks soldiers) */
  ttl?: number;
  towerInstanceId?: string;
  /** Paladin self-heal cooldown */
  selfHealTimer: number;
  /** Holy Rally synergy aura state */
  holyRallyBuffed: boolean;
  holyRallyEmitCooldown: number;
  outOfCombatTimer: number;
  dead: boolean;
}

export interface SimHero {
  heroId: HeroId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hp: number;
  maxHp: number;
  damage: number;
  armor: number;
  magicResist: number;
  attackRate: number;
  attackRange: number;
  moveSpeed: number;
  blockCount: number;
  canHitAir: boolean;
  combatStyle: 'melee' | 'ranged';
  damageType: DamageType;
  splashRadius: number;
  basicBurnDps: number;
  basicBurnDuration: number;
  level: number;
  xp: number;
  nextLevelXp: number;
  isDead: boolean;
  respawnRemaining: number;
  attackTimer: number;
  attackingTimer: number;
  skillCooldownRemaining: number;
  skillCooldownTotal: number;
  outOfCombatTimer: number;
  facingRight: boolean;
  engagedEnemyIds: string[];
}

export interface SimProjectile {
  instanceId: string;
  kind: RenderProjectileKind;
  sourceId: string;
  sourceTowerId?: string;
  sourceTowerType?: TowerId;
  sourceHeroId?: HeroId;
  targetEnemyId?: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  speed: number;
  angle: number;
  damage: number;
  damageType: DamageType;
  armorPierce: number;
  isCrit: boolean;
  critMultiplier: number;
  executeChance: number;
  bonusGoldOnKill?: number;
  splashRadius: number;
  canHitAir: boolean;
  poisonDps: number;
  poisonDuration: number;
  burnDps: number;
  burnDuration: number;
  slowFactor: number;
  slowDuration: number;
  freezeDuration: number;
  teleportBackDist: number;
  spawnZoneKind?: RenderGroundZoneKind;
  spawnZoneDuration?: number;
  /** For instant visual projectiles like chain lightning */
  visualTtl?: number;
  chainPoints?: Vec2[];
  /** Optional launch delay (for staggered meteors) */
  delayRemaining?: number;
  done: boolean;
}

export interface SimGroundZone {
  instanceId: string;
  kind: RenderGroundZoneKind;
  sourceId: string;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  dps: number;
  slowFactor: number;
}

export interface ActiveWaveGroupState {
  group: WaveGroup;
  elapsed: number;
  spawnedCount: number;
  nextSpawnTime: number;
}

export interface SimWaveState {
  currentWave: number;
  wavesCleared: number;
  totalWaves: number;
  prepTimer: number;
  prepTotal: number;
  activeWaveDef: WaveDefinition | null;
  activeGroups: ActiveWaveGroupState[];
  spawningComplete: boolean;
}

export interface SimSpellCooldown {
  spellId: SpellId;
  cooldownRemaining: number;
  cooldownTotal: number;
}

export interface SimLandmarkState {
  def: MapLandmarkDefinition;
  cooldownRemaining: number;
  activeRemaining: number;
  autoTimer: number;
}

export interface SimContext {
  map: MapDefinition;
  mode: GameMode;
  selectedTowers: TowerBaseType[];
  allowedTowers: TowerBaseType[];
  modeWaves: WaveDefinition[];
  pathsById: Map<string, CompiledPath>;
  compiledPaths: CompiledPath[];
  unlockedTechNodes: TechNodeId[];
  techMods: TechModifiers;
  difficulty: 'normal' | 'hard';
  enemyHpMultiplier: number;
  goldMultiplier: number;
  phase: BattlePhase;
  prePausePhase: BattlePhase;
  speed: 1 | 2 | 3;
  paused: boolean;
  elapsedTime: number;
  gold: number;
  goldEarned: number;
  lives: number;
  maxLives: number;
  score: number;
  enemiesDefeated: number;
  towersBuilt: number;
  t4TowersBuilt: number;
  bossKilled: boolean;
  towers: SimTower[];
  enemies: SimEnemy[];
  allies: SimAlly[];
  hero: SimHero;
  projectiles: SimProjectile[];
  groundZones: SimGroundZone[];
  landmark: SimLandmarkState | null;
  wave: SimWaveState;
  spells: Record<SpellId, SimSpellCooldown>;
  knownEnemies: Set<EnemyId>;
  discoveredEnemies: EnemyId[];
  killStreak: number;
  killStreakTimer: number;
  maxKillStreak: number;
  synergyCounts: Record<ElementalSynergyId, number>;
  landmarkActivations: number;
  selectedSlotId: string | null;
  selectedTowerId: string | null;
  activeSpellTargeting: SpellId | null;
  battleEnded: boolean;
  victory: boolean;
  starsAwarded: 0 | 1 | 2 | 3;
  events: EventBus;
  rng: () => number;
  nextId: (prefix: string) => string;
}
