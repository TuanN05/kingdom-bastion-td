import {
  ENEMIES,
  calculateEarlyCallBonus,
  generateEndlessWave,
  getEndlessEnemyHpMultiplier,
} from '@kingdom-bastion/shared';
import type { EnemyId, WaveDefinition, WavePreviewEntry } from '@kingdom-bastion/shared';
import type { SimContext, SimEnemy } from '../entities/types.js';
import { samplePathAtDistance } from '../math.js';
import { awardGold, finalizeBattle } from './EconomySystem.js';

const EARLY_CALL_SPELL_CD_REDUCTION = 2.5;

export function getWaveDefinition(ctx: SimContext, waveNumber: number): WaveDefinition | null {
  if (ctx.map.isEndless) {
    return generateEndlessWave(waveNumber);
  }
  return ctx.modeWaves[waveNumber - 1] ?? null;
}

export function getUpcomingWaveDefinition(ctx: SimContext): WaveDefinition | null {
  const nextWaveNumber = ctx.wave.currentWave + 1;
  return getWaveDefinition(ctx, nextWaveNumber);
}

export function getNextWavePreview(ctx: SimContext): WavePreviewEntry[] | null {
  const nextWave = getUpcomingWaveDefinition(ctx);
  if (!nextWave) return null;
  const counts = new Map<EnemyId, number>();
  for (const grp of nextWave.groups) {
    counts.set(grp.enemyId, (counts.get(grp.enemyId) ?? 0) + grp.count);
  }
  return Array.from(counts.entries()).map(([enemyId, count]) => ({ enemyId, count }));
}

export function canCallWaveEarly(ctx: SimContext): boolean {
  if (ctx.battleEnded || ctx.paused) return false;
  if (ctx.phase !== 'prep') return false;
  return getUpcomingWaveDefinition(ctx) !== null;
}

export function computeCurrentEarlyCallBonus(ctx: SimContext): number {
  if (!canCallWaveEarly(ctx)) return 0;
  const nextWave = getUpcomingWaveDefinition(ctx);
  if (!nextWave) return 0;
  const total = Math.max(1, ctx.wave.prepTotal);
  const remaining = Math.max(0, ctx.wave.prepTimer);
  return calculateEarlyCallBonus(nextWave.earlyCallBonus, remaining, total);
}

export function spawnEnemy(
  ctx: SimContext,
  enemyId: EnemyId,
  pathId: string,
  startDistance = 0,
  waveNumber = Math.max(1, ctx.wave.currentWave),
): SimEnemy | null {
  const def = ENEMIES[enemyId];
  const path = ctx.pathsById.get(pathId) ?? ctx.compiledPaths[0];
  if (!def || !path) return null;

  const endlessMult = ctx.map.isEndless ? getEndlessEnemyHpMultiplier(waveNumber) : 1;
  const difficultyMult = ctx.difficulty === 'hard' ? 1.25 : 1;
  const maxHp = Math.max(1, Math.round(def.maxHp * endlessMult * difficultyMult * ctx.enemyHpMultiplier));

  const sample = samplePathAtDistance(path, startDistance);
  const isFlying = def.traits.includes('flying');
  const isBoss = def.traits.includes('boss');
  const isUnblockable = def.traits.includes('unblockable');

  const enemy: SimEnemy = {
    instanceId: ctx.nextId('enemy'),
    enemyId,
    pathId: path.id,
    pathDistance: startDistance,
    pathProgress: sample.progress,
    x: sample.x,
    y: sample.y,
    vx: sample.dirX * def.speed,
    vy: sample.dirY * def.speed,
    hp: maxHp,
    maxHp,
    armor: def.armor,
    magicResist: def.magicResist,
    baseSpeed: def.speed,
    meleeDamage: def.meleeDamage,
    meleeCooldown: def.meleeCooldown,
    meleeTimer: 0,
    goldReward: def.goldReward,
    scoreReward: def.scoreReward,
    livesCost: def.livesCost,
    radius: def.radius,
    isFlying,
    isBoss,
    isUnblockable,
    slowFactor: 0,
    slowRemaining: 0,
    poisonDps: 0,
    poisonRemaining: 0,
    burnDps: 0,
    burnRemaining: 0,
    stunRemaining: 0,
    hasteMultiplier: 1,
    hasteRemaining: 0,
    shredAmount: 0,
    shredRemaining: 0,
    infernoCooldownUntil: 0,
    abilityTimer: def.ability ? def.ability.cooldown * 0.65 : 0,
    bossStunTimer: isBoss ? 6.5 : 0,
    bossSummonTimer: isBoss ? 10.0 : 0,
    summonsSpawned: 0,
    dead: false,
    leaked: false,
  };

  ctx.enemies.push(enemy);

  ctx.events.emit({
    type: 'ENEMY_SPAWNED',
    enemyInstanceId: enemy.instanceId,
    enemyId: enemy.enemyId,
    pathId: enemy.pathId,
    position: { x: enemy.x, y: enemy.y },
    maxHp: enemy.maxHp,
    isBoss: enemy.isBoss,
  });

  if (!ctx.knownEnemies.has(enemy.enemyId)) {
    ctx.knownEnemies.add(enemy.enemyId);
    ctx.discoveredEnemies.push(enemy.enemyId);
    ctx.events.emit({
      type: 'NEW_ENEMY_ENCOUNTERED',
      enemyId: enemy.enemyId,
    });
  }

  return enemy;
}

export function startNextWave(ctx: SimContext, calledEarly: boolean): boolean {
  if (ctx.battleEnded) return false;
  const nextWaveNum = ctx.wave.currentWave + 1;
  const waveDef = getWaveDefinition(ctx, nextWaveNum);
  if (!waveDef) return false;

  // If previous wave was still waiting on its last enemies when called early, count it cleared once its enemies are gone or advance cleanly
  const bonusGold = calledEarly ? computeCurrentEarlyCallBonus(ctx) : 0;
  let awardedBonus = 0;
  if (bonusGold > 0) {
    awardedBonus = awardGold(ctx, bonusGold, false);
    // Early wave call reduces active spell cooldowns slightly
    for (const spell of Object.values(ctx.spells)) {
      if (spell.cooldownRemaining > 0) {
        spell.cooldownRemaining = Math.max(
          0,
          spell.cooldownRemaining - EARLY_CALL_SPELL_CD_REDUCTION,
        );
      }
    }
  }

  ctx.wave.currentWave = nextWaveNum;
  ctx.wave.activeWaveDef = waveDef;
  ctx.wave.prepTimer = 0;
  ctx.wave.prepTotal = waveDef.prepTime;
  ctx.wave.spawningComplete = false;
  ctx.wave.activeGroups = waveDef.groups.map((group) => ({
    group,
    elapsed: 0,
    spawnedCount: 0,
    nextSpawnTime: group.delay,
  }));

  ctx.phase = 'wave_active';

  ctx.events.emit({
    type: 'WAVE_STARTED',
    waveNumber: nextWaveNum,
    totalWaves: ctx.wave.totalWaves,
    earlyBonusGold: awardedBonus,
    announcement: waveDef.announcement,
  });

  return true;
}

export function updateWaveSystem(ctx: SimContext, dt: number): void {
  if (ctx.battleEnded) return;

  if (ctx.phase === 'prep') {
    if (ctx.wave.prepTimer > 0) {
      ctx.wave.prepTimer = Math.max(0, ctx.wave.prepTimer - dt);
      if (ctx.wave.prepTimer <= 0) {
        startNextWave(ctx, false);
      }
    }
    return;
  }

  if (ctx.phase !== 'wave_active') return;

  // Spawn due enemies from active wave groups
  let allGroupsDone = true;
  for (const groupState of ctx.wave.activeGroups) {
    if (groupState.spawnedCount >= groupState.group.count) continue;
    allGroupsDone = false;
    groupState.elapsed += dt;
    while (
      groupState.spawnedCount < groupState.group.count &&
      groupState.elapsed >= groupState.nextSpawnTime
    ) {
      spawnEnemy(ctx, groupState.group.enemyId, groupState.group.pathId, 0, ctx.wave.currentWave);
      groupState.spawnedCount += 1;
      groupState.nextSpawnTime += Math.max(0.05, groupState.group.interval);
    }
    if (groupState.spawnedCount >= groupState.group.count) {
      // Check again below
    }
  }

  allGroupsDone = ctx.wave.activeGroups.every((g) => g.spawnedCount >= g.group.count);
  ctx.wave.spawningComplete = allGroupsDone;

  checkWaveCompletion(ctx);
}

export function checkWaveCompletion(ctx: SimContext): void {
  if (ctx.battleEnded || ctx.phase !== 'wave_active') return;
  if (!ctx.wave.spawningComplete) return;

  const anyLivingEnemy = ctx.enemies.some((e) => !e.dead && !e.leaked);
  if (!anyLivingEnemy) {
    const completedWaveNum = ctx.wave.currentWave;
    if (ctx.wave.wavesCleared < completedWaveNum) {
      ctx.wave.wavesCleared = completedWaveNum;
      ctx.events.emit({
        type: 'WAVE_COMPLETED',
        waveNumber: completedWaveNum,
      });
    }

    const upcoming = getUpcomingWaveDefinition(ctx);
    if (!upcoming) {
      finalizeBattle(ctx, true);
      return;
    }

    ctx.phase = 'prep';
    ctx.wave.prepTotal = upcoming.prepTime;
    ctx.wave.prepTimer = upcoming.prepTime;
  }
}
