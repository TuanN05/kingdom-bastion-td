import type { EnemyId } from './enemy.js';
import type { HeroId, HeroSkillTargeting } from './hero.js';
import type { GameMode, MapId, MapLandmarkDefinition, Vec2 } from './map.js';
import type { SpellId } from './spell.js';
import type { ElementalSynergyId } from './synergy.js';
import type { DamageType, TargetPriority, TowerBaseType, TowerId } from './tower.js';

export type BattlePhase =
  | 'prep'
  | 'wave_active'
  | 'paused'
  | 'victory'
  | 'defeat';

export interface TowerBuiltEvent {
  type: 'TOWER_BUILT';
  instanceId: string;
  slotId: string;
  towerId: TowerId;
  position: Vec2;
  cost: number;
}

export interface TowerUpgradedEvent {
  type: 'TOWER_UPGRADED';
  instanceId: string;
  slotId: string;
  fromTowerId: TowerId;
  toTowerId: TowerId;
  position: Vec2;
  cost: number;
}

export interface TowerSoldEvent {
  type: 'TOWER_SOLD';
  instanceId: string;
  slotId: string;
  towerId: TowerId;
  position: Vec2;
  refund: number;
}

export interface EnemySpawnedEvent {
  type: 'ENEMY_SPAWNED';
  enemyInstanceId: string;
  enemyId: EnemyId;
  pathId: string;
  position: Vec2;
  maxHp: number;
  isBoss: boolean;
}

export interface EnemyKilledEvent {
  type: 'ENEMY_KILLED';
  enemyInstanceId: string;
  enemyId: EnemyId;
  position: Vec2;
  goldReward: number;
  scoreReward: number;
}

export interface EnemyLeakedEvent {
  type: 'ENEMY_LEAKED';
  enemyInstanceId: string;
  enemyId: EnemyId;
  livesLost: number;
  livesRemaining: number;
}

export interface ProjectileFiredEvent {
  type: 'PROJECTILE_FIRED';
  projectileId: string;
  sourceId: string;
  targetId: string;
  from: Vec2;
  to: Vec2;
  projectileKey: string;
  sfxKey: string;
  towerId?: TowerId;
  angle?: number;
}

export interface MeleeStrikeEvent {
  type: 'MELEE_STRIKE';
  attackerId: string;
  attackerKind: 'hero' | 'ally' | 'enemy';
  from: Vec2;
  to: Vec2;
  isCrit?: boolean;
  isBoss?: boolean;
}

export interface HeroSkillUsedEvent {
  type: 'HERO_SKILL_USED';
  heroId: HeroId;
  skillName: string;
  position: Vec2;
  radius: number;
}

export interface BossAbilityEvent {
  type: 'BOSS_ABILITY';
  enemyInstanceId: string;
  ability: 'war_cry' | 'tower_stun' | 'summon';
  position: Vec2;
  radius: number;
  targetTowerId?: string;
}

export interface SynergyTriggeredEvent {
  type: 'SYNERGY_TRIGGERED';
  synergy: ElementalSynergyId;
  position: Vec2;
  bonusDamage: number;
}

export interface LandmarkActivatedEvent {
  type: 'LANDMARK_ACTIVATED';
  landmarkId: string;
  kind: MapLandmarkDefinition['kind'];
  position: Vec2;
  targetPos: Vec2;
  radius: number;
}

export interface KillStreakEvent {
  type: 'KILL_STREAK';
  count: number;
  label: string;
  bonusGold: number;
  position: Vec2;
}

export interface NewEnemyEncounteredEvent {
  type: 'NEW_ENEMY_ENCOUNTERED';
  enemyId: EnemyId;
}

export interface DamageDealtEvent {
  type: 'DAMAGE_DEALT';
  targetId: string;
  sourceId: string;
  amount: number;
  damageType: DamageType;
  isCrit: boolean;
  position: Vec2;
}

export interface SpellCastEvent {
  type: 'SPELL_CAST';
  spellId: SpellId;
  target: Vec2;
  radius: number;
}

export interface HeroMovedEvent {
  type: 'HERO_MOVED';
  heroId: HeroId;
  target: Vec2;
}

export interface HeroDiedEvent {
  type: 'HERO_DIED';
  heroId: HeroId;
  respawnTime: number;
}

export interface HeroRespawnedEvent {
  type: 'HERO_RESPAWNED';
  heroId: HeroId;
  position: Vec2;
}

export interface WaveStartedEvent {
  type: 'WAVE_STARTED';
  waveNumber: number;
  totalWaves: number;
  earlyBonusGold: number;
  announcement?: string;
}

export interface WaveCompletedEvent {
  type: 'WAVE_COMPLETED';
  waveNumber: number;
}

export interface BattleEndedEvent {
  type: 'BATTLE_ENDED';
  mapId: MapId;
  victory: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  wavesCleared: number;
  livesRemaining: number;
  enemiesDefeated: number;
  goldEarned: number;
  towersBuilt: number;
  durationSeconds: number;
}

export type GameEngineEvent =
  | TowerBuiltEvent
  | TowerUpgradedEvent
  | TowerSoldEvent
  | EnemySpawnedEvent
  | EnemyKilledEvent
  | EnemyLeakedEvent
  | ProjectileFiredEvent
  | MeleeStrikeEvent
  | HeroSkillUsedEvent
  | BossAbilityEvent
  | SynergyTriggeredEvent
  | LandmarkActivatedEvent
  | KillStreakEvent
  | NewEnemyEncounteredEvent
  | DamageDealtEvent
  | SpellCastEvent
  | HeroMovedEvent
  | HeroDiedEvent
  | HeroRespawnedEvent
  | WaveStartedEvent
  | WaveCompletedEvent
  | BattleEndedEvent;

export interface SpellCooldownSnapshot {
  spellId: SpellId;
  cooldownRemaining: number;
  cooldownTotal: number;
  ready: boolean;
}

export interface HeroSnapshot {
  heroId: HeroId;
  level: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnRemaining: number;
  position: Vec2;
  skillCooldownRemaining: number;
  skillCooldownTotal: number;
  ultimateReady: boolean;
  ultimateCooldownRemaining: number;
  ultimateCooldownTotal: number;
  ultimateChargePct: number;
  skillName: string;
  skillTargeting: HeroSkillTargeting;
}

export interface SelectedTowerSnapshot {
  instanceId: string;
  slotId: string;
  towerId: TowerId;
  position: Vec2;
  totalInvested: number;
  sellRefund: number;
  priority: TargetPriority;
  kills: number;
  rallyPoint?: Vec2;
}

export interface ActiveBossSnapshot {
  enemyId: EnemyId;
  name: string;
  hp: number;
  maxHp: number;
}

export interface LandmarkSnapshot {
  id: string;
  kind: MapLandmarkDefinition['kind'];
  name: string;
  description: string;
  x: number;
  y: number;
  cost: number;
  ready: boolean;
  cooldownRemaining: number;
  cooldownTotal: number;
  activeRemaining: number;
  autoCountdown?: number;
}

export interface WavePreviewEntry {
  enemyId: EnemyId;
  count: number;
}

export interface BattleSnapshot {
  mapId: MapId;
  mode: GameMode;
  allowedTowers: TowerBaseType[];
  isEndless: boolean;
  phase: BattlePhase;
  gold: number;
  lives: number;
  maxLives: number;
  score: number;
  currentWave: number;
  totalWaves: number;
  /** Seconds until next wave auto-starts, or 0 if wave active */
  nextWaveCountdown: number;
  /** True when the player can call the next wave early */
  canCallWaveEarly: boolean;
  earlyCallBonusGold: number;
  gameSpeed: 1 | 2;
  paused: boolean;
  enemiesAlive: number;
  enemiesDefeated: number;
  elapsedSeconds: number;
  hero: HeroSnapshot;
  spells: Record<SpellId, SpellCooldownSnapshot>;
  selectedSlotId: string | null;
  selectedTower: SelectedTowerSnapshot | null;
  activeSpellTargeting: SpellId | null;
  activeBoss: ActiveBossSnapshot | null;
  landmark: LandmarkSnapshot | null;
  nextWavePreview: WavePreviewEntry[] | null;
  killStreak: number;
  synergyCounts: Record<ElementalSynergyId, number>;
}
