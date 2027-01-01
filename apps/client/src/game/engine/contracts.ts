import type {
  BattlePhase,
  BattleSnapshot,
  ElementalSynergyId,
  EnemyId,
  GameEngineEvent,
  GameMode,
  HeroId,
  LandmarkSnapshot,
  MapDefinition,
  MapId,
  SelectedTowerSnapshot,
  SpellId,
  SubmitRunRequestDTO,
  TargetPriority,
  TechNodeId,
  TowerBaseType,
  TowerId,
  Vec2,
} from '@kingdom-bastion/shared';

export type SubmitRunRequest = SubmitRunRequestDTO;

export interface RemoteBalanceConfig {
  goldMultiplier?: number;
  enemyHpMultiplier?: number;
  balanceOverrides?: {
    goldMultiplier?: number;
    enemyHpMultiplier?: number;
  };
}

export interface GameEngineConfig {
  mapId: MapId;
  heroId: HeroId;
  unlockedTechNodes: TechNodeId[];
  difficulty?: 'normal' | 'hard';
  mode?: GameMode;
  selectedTowers?: TowerBaseType[];
  knownEnemies?: EnemyId[];
  remoteConfig?: RemoteBalanceConfig;
  /** Optional deterministic RNG function returning [0, 1) for tests */
  rng?: () => number;
}

export type EngineBattleSnapshot = BattleSnapshot & {
  selectedTowers: TowerBaseType[];
};

export interface BattleAchievementStats {
  synergyCounts: Record<ElementalSynergyId, number>;
  maxKillStreak: number;
  landmarkActivations: number;
  t4TowersBuilt: number;
  bossKilled: boolean;
  discoveredEnemies: EnemyId[];
}

export interface RenderTower {
  instanceId: string;
  slotId: string;
  towerId: TowerId;
  baseType: TowerBaseType;
  tier: number;
  x: number;
  y: number;
  range: number;
  priority: TargetPriority;
  totalInvested: number;
  sellRefund: number;
  cooldownRatio: number;
  rallyPoint?: Vec2;
  stunnedUntil: number;
  angle: number;
}

export interface RenderEnemy {
  instanceId: string;
  enemyId: EnemyId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  armor: number;
  magicResist: number;
  isFlying: boolean;
  isBoss: boolean;
  slowFactor: number;
  poisonDps: number;
  burnDps: number;
  stunned: boolean;
  engagedById?: string;
  pathProgress: number;
}

export type RenderAllyKind = 'soldier' | 'paladin' | 'assassin' | 'militia';

export interface RenderAlly {
  instanceId: string;
  kind: RenderAllyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  targetEnemyId?: string;
  rallyX: number;
  rallyY: number;
  ttl?: number;
  towerInstanceId?: string;
}

export interface RenderHero {
  heroId: HeroId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  nextLevelXp: number;
  isDead: boolean;
  respawnRemaining: number;
  attackRange: number;
  facingRight: boolean;
  attacking: boolean;
}

export type RenderProjectileKind =
  | 'arrow'
  | 'venom_arrow'
  | 'magic_bolt'
  | 'frost_bolt'
  | 'cannonball'
  | 'lightning'
  | 'meteor'
  | 'fireball'
  | 'acid_flask'
  | 'sun_beam';

export interface RenderProjectile {
  instanceId: string;
  kind: RenderProjectileKind;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  angle: number;
  chainPoints?: Vec2[];
}

export type RenderGroundZoneKind = 'burn' | 'frost' | 'meteor_impact';

export interface RenderGroundZone {
  instanceId: string;
  kind: RenderGroundZoneKind;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
}

export interface RenderState {
  map: MapDefinition;
  phase: BattlePhase;
  elapsedTime: number;
  towers: RenderTower[];
  enemies: RenderEnemy[];
  allies: RenderAlly[];
  hero: RenderHero;
  projectiles: RenderProjectile[];
  groundZones: RenderGroundZone[];
  landmark: LandmarkSnapshot | null;
}

export interface IGameEngine {
  step(dtSeconds: number): void;
  getSnapshot(): EngineBattleSnapshot;
  getRenderState(): RenderState;
  subscribe(listener: (event: GameEngineEvent) => void): () => void;
  buildTower(slotId: string, baseType: TowerBaseType): boolean;
  upgradeTower(towerInstanceId: string, targetTowerId: TowerId): boolean;
  sellTower(towerInstanceId: string): boolean;
  setTowerPriority(towerInstanceId: string, priority: TargetPriority): boolean;
  setBarracksRally(towerInstanceId: string, pos: Vec2): boolean;
  moveHero(pos: Vec2): boolean;
  castHeroUltimate(targetPos?: Vec2): boolean;
  activateLandmark(): boolean;
  castSpell(spellId: SpellId, targetPos: Vec2): boolean;
  callNextWave(): boolean;
  setSpeed(speed: 1 | 2 | 3): void;
  togglePause(paused?: boolean): void;
  getSelectedTowerSnapshot(towerInstanceId: string): SelectedTowerSnapshot | null;
  getAchievementStats(): BattleAchievementStats;
  getRunSummary(): SubmitRunRequest;
}
