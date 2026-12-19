import { calculateSlowedSpeed } from '@kingdom-bastion/shared';
import type { SimContext, SimEnemy } from '../entities/types.js';
import { samplePathAtDistance } from '../math.js';
import { finalizeBattle, releaseEnemyEngagement } from './EconomySystem.js';

export function teleportEnemyBack(ctx: SimContext, enemy: SimEnemy, distanceBack: number): void {
  if (enemy.dead || enemy.leaked || enemy.isBoss || distanceBack <= 0) return;
  const path = ctx.pathsById.get(enemy.pathId);
  if (!path) return;

  releaseEnemyEngagement(ctx, enemy);
  enemy.pathDistance = Math.max(0, enemy.pathDistance - distanceBack);
  const sample = samplePathAtDistance(path, enemy.pathDistance);
  enemy.x = sample.x;
  enemy.y = sample.y;
  enemy.pathProgress = sample.progress;
}

export function updateMovementSystem(ctx: SimContext, dt: number): void {
  for (const enemy of ctx.enemies) {
    if (enemy.dead || enemy.leaked) continue;

    // Stunned/frozen or melee-engaged ground enemies do not advance along path
    if (enemy.stunRemaining > 0) {
      enemy.vx = 0;
      enemy.vy = 0;
      continue;
    }

    if (enemy.engagedById && !enemy.isFlying && !enemy.isUnblockable) {
      enemy.vx = 0;
      enemy.vy = 0;
      continue;
    }

    const path = ctx.pathsById.get(enemy.pathId);
    if (!path) continue;

    const effectiveSpeed = calculateSlowedSpeed(
      enemy.baseSpeed,
      enemy.slowRemaining > 0 ? enemy.slowFactor : 0,
      enemy.hasteRemaining > 0 ? enemy.hasteMultiplier : 1,
    );

    enemy.pathDistance += effectiveSpeed * dt;

    if (enemy.pathDistance >= path.totalLength) {
      enemy.pathDistance = path.totalLength;
      enemy.pathProgress = 1;
      enemy.leaked = true;
      enemy.vx = 0;
      enemy.vy = 0;
      releaseEnemyEngagement(ctx, enemy);

      const livesLost = enemy.livesCost;
      ctx.lives = Math.max(0, ctx.lives - livesLost);

      ctx.events.emit({
        type: 'ENEMY_LEAKED',
        enemyInstanceId: enemy.instanceId,
        enemyId: enemy.enemyId,
        livesLost,
        livesRemaining: ctx.lives,
      });

      if (ctx.lives <= 0) {
        finalizeBattle(ctx, false);
        return;
      }
      continue;
    }

    const sample = samplePathAtDistance(path, enemy.pathDistance);
    enemy.x = sample.x;
    enemy.y = sample.y;
    enemy.vx = sample.dirX * effectiveSpeed;
    enemy.vy = sample.dirY * effectiveSpeed;
    enemy.pathProgress = sample.progress;
  }
}
