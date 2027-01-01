import {
  BASE_TOWER_IDS,
  ENEMIES,
  HEROES,
  MAPS,
  TOWERS,
  computeTechModifiers,
  getBattleStartingGold,
  getModeWaves,
  normalizeTowerLoadout,
} from '@kingdom-bastion/shared';
import type {
  ActiveBossSnapshot,
  GameEngineEvent,
  SelectedTowerSnapshot,
  SpellCooldownSnapshot,
  SpellId,
  TargetPriority,
  TowerBaseType,
  TowerId,
  Vec2,
} from '@kingdom-bastion/shared';
import type {
  BattleAchievementStats,
  EngineBattleSnapshot,
  GameEngineConfig,
  IGameEngine,
  RenderAlly,
  RenderEnemy,
  RenderGroundZone,
  RenderHero,
  RenderProjectile,
  RenderState,
  RenderTower,
  SubmitRunRequest,
} from './contracts.js';
import type { SimContext, SimTower } from './entities/types.js';
import { EventBus } from './EventBus.js';
import { clamp, compilePath } from './math.js';
import {
  initializeBarracksGarrison,
  removeBarracksGarrison,
  setBarracksRallyPoint,
  syncBarracksAfterUpgrade,
  updateBarracksSystem,
} from './systems/BarracksSystem.js';
import { updateCombatSystem } from './systems/CombatSystem.js';
import {
  buildRunSummary,
  getTowerBuildOrUpgradeCost,
  getTowerSellRefund,
} from './systems/EconomySystem.js';
import {
  castHeroUltimateAction,
  commandMoveHero,
  createInitialHero,
  updateHeroSystem,
} from './systems/HeroSystem.js';
import {
  activateLandmarkAction,
  createInitialLandmark,
  getLandmarkSnapshot,
  updateLandmarkSystem,
} from './systems/LandmarkSystem.js';
import { updateMovementSystem } from './systems/MovementSystem.js';
import {
  castSpellAction,
  createInitialSpells,
  updateSpellSystem,
} from './systems/SpellSystem.js';
import { updateStatusEffectSystem } from './systems/StatusEffectSystem.js';
import { getEffectiveTowerRange } from './systems/TargetingSystem.js';
import {
  canCallWaveEarly,
  checkWaveCompletion,
  computeCurrentEarlyCallBonus,
  getNextWavePreview,
  startNextWave,
  updateWaveSystem,
} from './systems/WaveSystem.js';

const FIXED_DT = 1 / 60;
const MAX_TICKS_PER_STEP = 36000;

export class GameEngine implements IGameEngine {
  private readonly ctx: SimContext;
  private accumulator = 0;
  private idCounter = 0;

  constructor(config: GameEngineConfig) {
    const map = MAPS[config.mapId];
    if (!map) {
      throw new Error(`Unknown mapId: ${String(config.mapId)}`);
    }
    const heroDef = HEROES[config.heroId];
    if (!heroDef) {
      throw new Error(`Unknown heroId: ${String(config.heroId)}`);
    }

    const modeCfg = getModeWaves(map, config.mode ?? 'campaign');
    const selectedTowers = normalizeTowerLoadout(config.selectedTowers);
    const allowedTowers =
      modeCfg.mode === 'iron' ? [...modeCfg.allowedTowers] : [...selectedTowers];
    const compiledPaths = map.paths.map(compilePath);
    const pathsById = new Map(compiledPaths.map((p) => [p.id, p]));
    const unlockedTechNodes = [...(config.unlockedTechNodes ?? [])];
    const techMods = computeTechModifiers(unlockedTechNodes);

    const goldMultiplier = Math.max(
      0.1,
      config.remoteConfig?.goldMultiplier ??
        config.remoteConfig?.balanceOverrides?.goldMultiplier ??
        1,
    );
    const remoteEnemyHpMult = Math.max(
      0.1,
      config.remoteConfig?.enemyHpMultiplier ??
        config.remoteConfig?.balanceOverrides?.enemyHpMultiplier ??
        1,
    );

    const baseStartingGold = getBattleStartingGold(
      config.mapId,
      unlockedTechNodes,
      modeCfg.mode,
    );
    const startingGold = Math.max(0, Math.round(baseStartingGold * goldMultiplier));
    const firstWavePrep = modeCfg.waves[0]?.prepTime ?? 10;

    this.ctx = {
      map,
      mode: modeCfg.mode,
      selectedTowers,
      allowedTowers,
      modeWaves: modeCfg.waves,
      pathsById,
      compiledPaths,
      unlockedTechNodes,
      techMods,
      difficulty: config.difficulty ?? 'normal',
      enemyHpMultiplier: modeCfg.enemyHpMultiplier * remoteEnemyHpMult,
      goldMultiplier,
      phase: 'prep',
      prePausePhase: 'prep',
      speed: 1,
      paused: false,
      elapsedTime: 0,
      gold: startingGold,
      goldEarned: startingGold,
      lives: modeCfg.startingLives,
      maxLives: modeCfg.startingLives,
      score: 0,
      enemiesDefeated: 0,
      towersBuilt: 0,
      t4TowersBuilt: 0,
      bossKilled: false,
      towers: [],
      enemies: [],
      allies: [],
      hero: createInitialHero(config.heroId, map.heroSpawn, techMods.heroHpDamagePct),
      projectiles: [],
      groundZones: [],
      landmark: createInitialLandmark(map.landmark),
      wave: {
        currentWave: 0,
        wavesCleared: 0,
        totalWaves: map.isEndless ? 0 : modeCfg.waves.length,
        prepTimer: firstWavePrep,
        prepTotal: firstWavePrep,
        activeWaveDef: null,
        activeGroups: [],
        spawningComplete: false,
      },
      spells: createInitialSpells(techMods.spellCooldownPct),
      knownEnemies: new Set(config.knownEnemies ?? []),
      discoveredEnemies: [],
      killStreak: 0,
      killStreakTimer: 0,
      maxKillStreak: 0,
      synergyCounts: {
        shatter: 0,
        superconduct: 0,
        inferno: 0,
        holy_rally: 0,
      },
      landmarkActivations: 0,
      selectedSlotId: null,
      selectedTowerId: null,
      activeSpellTargeting: null,
      battleEnded: false,
      victory: false,
      starsAwarded: 0,
      events: new EventBus(),
      rng: config.rng ?? Math.random,
      nextId: (prefix: string) => {
        this.idCounter += 1;
        return `${prefix}_${this.idCounter}`;
      },
    };
  }

  step(dtSeconds: number): void {
    if (this.ctx.paused || this.ctx.battleEnded) return;
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;

    this.accumulator += dtSeconds * this.ctx.speed;
    let ticks = 0;

    while (this.accumulator >= FIXED_DT - 1e-9 && ticks < MAX_TICKS_PER_STEP) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      this.tick(FIXED_DT);
      ticks += 1;
      if (this.ctx.battleEnded || this.ctx.paused) {
        this.accumulator = 0;
        break;
      }
    }
  }

  private tick(dt: number): void {
    const ctx = this.ctx;
    ctx.elapsedTime += dt;

    // Kill-streak timeout decay (3.5s without a kill resets streak)
    if (ctx.killStreak > 0) {
      ctx.killStreakTimer -= dt;
      if (ctx.killStreakTimer <= 0) {
        ctx.killStreak = 0;
        ctx.killStreakTimer = 0;
      }
    }

    updateSpellSystem(ctx, dt);
    updateLandmarkSystem(ctx, dt);
    updateWaveSystem(ctx, dt);
    if (ctx.battleEnded) return;

    updateStatusEffectSystem(ctx, dt);
    updateMovementSystem(ctx, dt);
    if (ctx.battleEnded) return;

    updateBarracksSystem(ctx, dt);
    updateHeroSystem(ctx, dt);
    updateCombatSystem(ctx, dt);

    // Clean up dead and leaked enemies
    if (ctx.enemies.some((e) => e.dead || e.leaked)) {
      ctx.enemies = ctx.enemies.filter((e) => !e.dead && !e.leaked);
    }

    // Check immediate wave completion / victory on final kill
    checkWaveCompletion(ctx);
  }

  subscribe(listener: (event: GameEngineEvent) => void): () => void {
    return this.ctx.events.subscribe(listener);
  }

  buildTower(slotId: string, baseType: TowerBaseType): boolean {
    const ctx = this.ctx;
    if (ctx.battleEnded) return false;

    // Enforce Iron Mode (and mode rules) allowed tower base types
    if (!ctx.allowedTowers.includes(baseType)) return false;

    const slot = ctx.map.buildSlots.find((s) => s.id === slotId);
    if (!slot) return false;

    // Slot must be empty
    if (ctx.towers.some((t) => t.slotId === slotId)) return false;

    const towerId = BASE_TOWER_IDS[baseType];
    if (!towerId) return false;

    const cost = getTowerBuildOrUpgradeCost(ctx, towerId);
    if (ctx.gold < cost) return false;

    const def = TOWERS[towerId];
    ctx.gold -= cost;
    ctx.towersBuilt += 1;

    const tower: SimTower = {
      instanceId: ctx.nextId('tower'),
      slotId: slot.id,
      towerId,
      baseType: def.baseType,
      tier: def.tier,
      x: slot.x,
      y: slot.y,
      priority: 'first',
      totalInvested: cost,
      attackCooldown: 0,
      attackCooldownTotal: def.attackRate > 0 ? 1 / def.attackRate : 0,
      stunnedUntil: 0,
      angle: 0,
      kills: 0,
      shotsFired: 0,
      soldierRespawnTimers: [],
    };

    ctx.towers.push(tower);

    if (def.baseType === 'barracks') {
      initializeBarracksGarrison(ctx, tower);
    }

    ctx.events.emit({
      type: 'TOWER_BUILT',
      instanceId: tower.instanceId,
      slotId: tower.slotId,
      towerId: tower.towerId,
      position: { x: tower.x, y: tower.y },
      cost,
    });

    return true;
  }

  upgradeTower(towerInstanceId: string, targetTowerId: TowerId): boolean {
    const ctx = this.ctx;
    if (ctx.battleEnded) return false;

    const tower = ctx.towers.find((t) => t.instanceId === towerInstanceId);
    if (!tower) return false;

    const currentDef = TOWERS[tower.towerId];
    if (!currentDef.upgradesTo.includes(targetTowerId)) return false;

    const targetDef = TOWERS[targetTowerId];
    if (!targetDef) return false;

    const cost = getTowerBuildOrUpgradeCost(ctx, targetTowerId);
    if (ctx.gold < cost) return false;

    const fromTowerId = tower.towerId;
    ctx.gold -= cost;
    tower.towerId = targetTowerId;
    tower.tier = targetDef.tier;
    tower.totalInvested += cost;
    tower.shotsFired = 0;
    tower.attackCooldown = 0;
    tower.attackCooldownTotal = targetDef.attackRate > 0 ? 1 / targetDef.attackRate : 0;

    if (targetDef.tier === 4) {
      ctx.t4TowersBuilt += 1;
    }

    if (targetDef.baseType === 'barracks') {
      syncBarracksAfterUpgrade(ctx, tower);
    }

    ctx.events.emit({
      type: 'TOWER_UPGRADED',
      instanceId: tower.instanceId,
      slotId: tower.slotId,
      fromTowerId,
      toTowerId: targetTowerId,
      position: { x: tower.x, y: tower.y },
      cost,
    });

    return true;
  }

  sellTower(towerInstanceId: string): boolean {
    const ctx = this.ctx;
    if (ctx.battleEnded) return false;

    const idx = ctx.towers.findIndex((t) => t.instanceId === towerInstanceId);
    if (idx === -1) return false;

    const tower = ctx.towers[idx];
    const refund = getTowerSellRefund(tower.totalInvested);
    ctx.gold += refund;

    if (tower.baseType === 'barracks') {
      removeBarracksGarrison(ctx, tower.instanceId);
    }

    ctx.towers.splice(idx, 1);

    if (ctx.selectedTowerId === tower.instanceId) {
      ctx.selectedTowerId = null;
    }

    ctx.events.emit({
      type: 'TOWER_SOLD',
      instanceId: tower.instanceId,
      slotId: tower.slotId,
      towerId: tower.towerId,
      position: { x: tower.x, y: tower.y },
      refund,
    });

    return true;
  }

  setTowerPriority(towerInstanceId: string, priority: TargetPriority): boolean {
    if (this.ctx.battleEnded) return false;
    const tower = this.ctx.towers.find((t) => t.instanceId === towerInstanceId);
    if (!tower) return false;
    tower.priority = priority;
    return true;
  }

  setBarracksRally(towerInstanceId: string, pos: Vec2): boolean {
    if (this.ctx.battleEnded) return false;
    const tower = this.ctx.towers.find((t) => t.instanceId === towerInstanceId);
    if (!tower) return false;
    return setBarracksRallyPoint(this.ctx, tower, pos);
  }

  moveHero(pos: Vec2): boolean {
    return commandMoveHero(this.ctx, pos);
  }

  castHeroUltimate(targetPos?: Vec2): boolean {
    return castHeroUltimateAction(this.ctx, targetPos);
  }

  activateLandmark(): boolean {
    return activateLandmarkAction(this.ctx);
  }

  castSpell(spellId: SpellId, targetPos: Vec2): boolean {
    return castSpellAction(this.ctx, spellId, targetPos);
  }

  callNextWave(): boolean {
    if (!canCallWaveEarly(this.ctx)) return false;
    return startNextWave(this.ctx, true);
  }

  setSpeed(speed: 1 | 2 | 3): void {
    this.ctx.speed = speed;
  }

  getSpeed(): 1 | 2 | 3 {
    return this.ctx.speed;
  }

  togglePause(paused?: boolean): void {
    const ctx = this.ctx;
    if (ctx.battleEnded) return;
    const nextPaused = paused !== undefined ? paused : !ctx.paused;
    if (nextPaused === ctx.paused) return;

    if (nextPaused) {
      ctx.prePausePhase = ctx.phase;
      ctx.paused = true;
      ctx.phase = 'paused';
    } else {
      ctx.paused = false;
      ctx.phase = ctx.prePausePhase;
    }
  }

  getSelectedTowerSnapshot(towerInstanceId: string): SelectedTowerSnapshot | null {
    const tower = this.ctx.towers.find((t) => t.instanceId === towerInstanceId);
    if (!tower) return null;
    return {
      instanceId: tower.instanceId,
      slotId: tower.slotId,
      towerId: tower.towerId,
      position: { x: tower.x, y: tower.y },
      totalInvested: tower.totalInvested,
      sellRefund: getTowerSellRefund(tower.totalInvested),
      priority: tower.priority,
      kills: tower.kills,
      rallyPoint: tower.rallyPoint ? { ...tower.rallyPoint } : undefined,
    };
  }

  getAchievementStats(): BattleAchievementStats {
    const ctx = this.ctx;
    return {
      synergyCounts: { ...ctx.synergyCounts },
      maxKillStreak: ctx.maxKillStreak,
      landmarkActivations: ctx.landmarkActivations,
      t4TowersBuilt: ctx.t4TowersBuilt,
      bossKilled: ctx.bossKilled,
      discoveredEnemies: [...ctx.discoveredEnemies],
    };
  }

  getSnapshot(): EngineBattleSnapshot {
    const ctx = this.ctx;
    const hero = ctx.hero;
    const heroDef = HEROES[hero.heroId];
    const ultRemaining = Number(hero.skillCooldownRemaining.toFixed(2));
    const ultTotal = hero.skillCooldownTotal;
    const ultChargePct =
      ultTotal > 0 ? Number(clamp(1 - hero.skillCooldownRemaining / ultTotal, 0, 1).toFixed(3)) : 1;

    const spells: Record<SpellId, SpellCooldownSnapshot> = {
      reinforcements: {
        spellId: 'reinforcements',
        cooldownRemaining: Number(ctx.spells.reinforcements.cooldownRemaining.toFixed(2)),
        cooldownTotal: ctx.spells.reinforcements.cooldownTotal,
        ready: ctx.spells.reinforcements.cooldownRemaining <= 0,
      },
      meteor_strike: {
        spellId: 'meteor_strike',
        cooldownRemaining: Number(ctx.spells.meteor_strike.cooldownRemaining.toFixed(2)),
        cooldownTotal: ctx.spells.meteor_strike.cooldownTotal,
        ready: ctx.spells.meteor_strike.cooldownRemaining <= 0,
      },
    };

    const selectedTower = ctx.selectedTowerId
      ? this.getSelectedTowerSnapshot(ctx.selectedTowerId)
      : null;

    // Active Boss snapshot (highest HP living boss if present)
    let activeBoss: ActiveBossSnapshot | null = null;
    for (const enemy of ctx.enemies) {
      if (enemy.dead || enemy.leaked || !enemy.isBoss) continue;
      if (!activeBoss || enemy.hp > activeBoss.hp) {
        activeBoss = {
          enemyId: enemy.enemyId,
          name: ENEMIES[enemy.enemyId].name,
          hp: Math.ceil(enemy.hp),
          maxHp: enemy.maxHp,
        };
      }
    }

    return {
      mapId: ctx.map.id,
      mode: ctx.mode,
      selectedTowers: [...ctx.selectedTowers],
      allowedTowers: [...ctx.allowedTowers],
      isEndless: ctx.map.isEndless,
      phase: ctx.phase,
      gold: ctx.gold,
      lives: ctx.lives,
      maxLives: ctx.maxLives,
      score: Math.round(ctx.score),
      currentWave: ctx.wave.currentWave,
      totalWaves: ctx.wave.totalWaves,
      nextWaveCountdown:
        ctx.phase === 'prep' ? Number(ctx.wave.prepTimer.toFixed(2)) : 0,
      canCallWaveEarly: canCallWaveEarly(ctx),
      earlyCallBonusGold: computeCurrentEarlyCallBonus(ctx),
      gameSpeed: (ctx.speed === 1 ? 1 : 2) as 1 | 2,
      paused: ctx.paused,
      enemiesAlive: ctx.enemies.length,
      enemiesDefeated: ctx.enemiesDefeated,
      elapsedSeconds: Number(ctx.elapsedTime.toFixed(2)),
      hero: {
        heroId: hero.heroId,
        level: hero.level,
        hp: Math.round(hero.hp),
        maxHp: hero.maxHp,
        alive: !hero.isDead,
        respawnRemaining: Number(hero.respawnRemaining.toFixed(2)),
        position: { x: Math.round(hero.x), y: Math.round(hero.y) },
        skillCooldownRemaining: ultRemaining,
        skillCooldownTotal: ultTotal,
        ultimateReady: !hero.isDead && hero.skillCooldownRemaining <= 0,
        ultimateCooldownRemaining: ultRemaining,
        ultimateCooldownTotal: ultTotal,
        ultimateChargePct: ultChargePct,
        skillName: heroDef.skill.name,
        skillTargeting: heroDef.skillTargeting,
      },
      spells,
      selectedSlotId: ctx.selectedSlotId,
      selectedTower,
      activeSpellTargeting: ctx.activeSpellTargeting,
      activeBoss,
      landmark: getLandmarkSnapshot(ctx),
      nextWavePreview: getNextWavePreview(ctx),
      killStreak: ctx.killStreak,
      synergyCounts: { ...ctx.synergyCounts },
    };
  }

  getRenderState(): RenderState {
    const ctx = this.ctx;

    const towers: RenderTower[] = ctx.towers.map((t) => {
      const cdRatio =
        t.attackCooldownTotal > 0
          ? clamp(t.attackCooldown / t.attackCooldownTotal, 0, 1)
          : 0;
      return {
        instanceId: t.instanceId,
        slotId: t.slotId,
        towerId: t.towerId,
        baseType: t.baseType,
        tier: t.tier,
        x: t.x,
        y: t.y,
        range: getEffectiveTowerRange(ctx, t),
        priority: t.priority,
        totalInvested: t.totalInvested,
        sellRefund: getTowerSellRefund(t.totalInvested),
        cooldownRatio: cdRatio,
        rallyPoint: t.rallyPoint ? { ...t.rallyPoint } : undefined,
        stunnedUntil: t.stunnedUntil,
        angle: t.angle,
      };
    });

    const enemies: RenderEnemy[] = ctx.enemies.map((e) => ({
      instanceId: e.instanceId,
      enemyId: e.enemyId,
      x: e.x,
      y: e.y,
      vx: e.vx,
      vy: e.vy,
      hp: Math.ceil(e.hp),
      maxHp: e.maxHp,
      armor: e.armor,
      magicResist: e.magicResist,
      isFlying: e.isFlying,
      isBoss: e.isBoss,
      slowFactor: e.slowRemaining > 0 ? e.slowFactor : 0,
      poisonDps: e.poisonRemaining > 0 ? e.poisonDps : 0,
      burnDps: e.burnRemaining > 0 ? e.burnDps : 0,
      stunned: e.stunRemaining > 0,
      engagedById: e.engagedById,
      pathProgress: e.pathProgress,
    }));

    const allies: RenderAlly[] = ctx.allies.map((a) => ({
      instanceId: a.instanceId,
      kind: a.kind,
      x: a.x,
      y: a.y,
      hp: Math.ceil(a.hp),
      maxHp: a.maxHp,
      targetEnemyId: a.targetEnemyId,
      rallyX: a.rallyX,
      rallyY: a.rallyY,
      ttl: a.ttl,
      towerInstanceId: a.towerInstanceId,
    }));

    const h = ctx.hero;
    const hero: RenderHero = {
      heroId: h.heroId,
      x: h.x,
      y: h.y,
      targetX: h.targetX,
      targetY: h.targetY,
      hp: Math.ceil(h.hp),
      maxHp: h.maxHp,
      level: h.level,
      xp: h.xp,
      nextLevelXp: h.nextLevelXp,
      isDead: h.isDead,
      respawnRemaining: h.respawnRemaining,
      attackRange: h.attackRange,
      facingRight: h.facingRight,
      attacking: h.attackingTimer > 0,
    };

    const projectiles: RenderProjectile[] = ctx.projectiles
      .filter((p) => !p.delayRemaining || p.delayRemaining <= 0)
      .map((p) => ({
        instanceId: p.instanceId,
        kind: p.kind,
        x: p.x,
        y: p.y,
        targetX: p.targetX,
        targetY: p.targetY,
        vx: p.vx,
        vy: p.vy,
        angle: p.angle,
        chainPoints: p.chainPoints ? p.chainPoints.map((pt) => ({ ...pt })) : undefined,
      }));

    const groundZones: RenderGroundZone[] = ctx.groundZones.map((z) => ({
      instanceId: z.instanceId,
      kind: z.kind,
      x: z.x,
      y: z.y,
      radius: z.radius,
      remaining: z.remaining,
      duration: z.duration,
    }));

    return {
      map: ctx.map,
      phase: ctx.phase,
      elapsedTime: ctx.elapsedTime,
      towers,
      enemies,
      allies,
      hero,
      projectiles,
      groundZones,
      landmark: getLandmarkSnapshot(ctx),
    };
  }

  getRunSummary(): SubmitRunRequest {
    return buildRunSummary(this.ctx);
  }
}
