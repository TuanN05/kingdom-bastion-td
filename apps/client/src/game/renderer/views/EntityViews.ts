import Phaser from 'phaser';
import type { BuildSlot, EnemyId } from '@kingdom-bastion/shared';
import type {
  RenderAlly,
  RenderEnemy,
  RenderHero,
  RenderProjectile,
  RenderTower,
} from '../../engine';
import { sheetTextureKey, unitAnimKey } from '../types';
import type { VfxPool } from '../vfx/VfxPool';

const DEPTH_SLOTS = 14;
const DEPTH_RALLY = 19;
const DEPTH_SHADOWS = 22;
const DEPTH_TOWERS_BASE = 28;
const DEPTH_UNITS_BASE = 32;
const DEPTH_PROJECTILES = 72;
const DEPTH_HP_BARS = 75;

function yDepth(base: number, y: number): number {
  return base + Math.max(0, Math.min(1, y / 720)) * 20;
}

function resolveUnitTexture(
  scene: Phaser.Scene,
  assetKey: string,
): { texKey: string; isSheet: boolean } {
  const sKey = sheetTextureKey(assetKey);
  if (scene.textures.exists(sKey)) {
    return { texKey: sKey, isSheet: true };
  }
  return { texKey: assetKey, isSheet: false };
}

function playUnitAnim(
  scene: Phaser.Scene,
  sprite: Phaser.GameObjects.Sprite,
  assetKey: string,
  animName: 'idle' | 'walk' | 'attack' | 'death' | 'gesture',
  options?: { restartIfFinished?: boolean; timeScale?: number },
): boolean {
  const key = unitAnimKey(assetKey, animName);
  if (!scene.anims.exists(key)) {
    return false;
  }

  const currentKey = sprite.anims.currentAnim?.key;
  const isPlaying = sprite.anims.isPlaying;

  if (options?.restartIfFinished) {
    if (currentKey !== key || !isPlaying) {
      sprite.play(key, false);
    }
  } else {
    if (currentKey !== key || !isPlaying) {
      sprite.play(key, true);
    }
  }

  sprite.anims.timeScale = options?.timeScale ?? 1;
  return true;
}

function getEnemyBaseScale(enemyId: EnemyId, isBoss: boolean, isSheet: boolean): number {
  if (!isSheet) {
    return isBoss ? 0.68 : 0.56;
  }
  switch (enemyId) {
    case 'boss_warlord':
      return 1.04;
    case 'wyvern':
      return 0.94;
    case 'golem':
      return 0.94;
    case 'orc_knight':
      return 0.94;
    default:
      return isBoss ? 1.04 : 0.96;
  }
}

export interface UnitVisualPose {
  assetKey: string;
  x: number;
  y: number;
  flipX: boolean;
  scale: number;
  depth: number;
}

// ============================================================================
// BUILD SLOTS
// ============================================================================

interface SlotVisual {
  slot: BuildSlot;
  sprite: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
}

export class BuildSlotViewManager {
  private readonly visuals = new Map<string, SlotVisual>();

  constructor(scene: Phaser.Scene, slots: ReadonlyArray<BuildSlot>) {
    for (const slot of slots) {
      const sprite = scene.add
        .image(slot.x, slot.y, 'tower.slot')
        .setScale(0.66)
        .setDepth(DEPTH_SLOTS);

      const ring = scene.add
        .image(slot.x, slot.y + 4, 'vfx.ring')
        .setScale(1.18, 0.72)
        .setTint(0xfbbf24)
        .setAlpha(0.28)
        .setDepth(DEPTH_SLOTS + 0.5);

      this.visuals.set(slot.id, { slot, sprite, ring });
    }
  }

  public sync(
    occupiedSlotIds: ReadonlySet<string>,
    selectedSlotId: string | null,
    hoveredSlotId: string | null,
    elapsedTime: number,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.8);

    for (const [slotId, vis] of this.visuals) {
      const occupied = occupiedSlotIds.has(slotId);
      if (occupied) {
        vis.sprite.setVisible(false);
        vis.ring.setVisible(false);
        continue;
      }

      const isSelected = slotId === selectedSlotId;
      const isHovered = slotId === hoveredSlotId;

      vis.sprite.setVisible(true);
      vis.ring.setVisible(true);

      if (isSelected) {
        vis.sprite.setScale(0.72);
        vis.ring
          .setTint(0xfef08a)
          .setAlpha(0.75 + 0.2 * pulse)
          .setScale(1.3 + 0.08 * pulse, 0.8 + 0.05 * pulse);
      } else if (isHovered) {
        vis.sprite.setScale(0.7);
        vis.ring
          .setTint(0xfde047)
          .setAlpha(0.55 + 0.15 * pulse)
          .setScale(1.24, 0.76);
      } else {
        vis.sprite.setScale(0.66);
        vis.ring
          .setTint(0xfbbf24)
          .setAlpha(0.18 + 0.14 * pulse)
          .setScale(1.15, 0.7);
      }
    }
  }

  public destroy(): void {
    for (const vis of this.visuals.values()) {
      vis.sprite.destroy();
      vis.ring.destroy();
    }
    this.visuals.clear();
  }
}

// ============================================================================
// TOWERS
// ============================================================================

interface TowerVisual {
  instanceId: string;
  currentTowerId: string;
  shadow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  stunRing: Phaser.GameObjects.Image;
  rallyFlag: Phaser.GameObjects.Image;
  recoilTimer: number;
}

export class TowerViewManager {
  private readonly scene: Phaser.Scene;
  private readonly visuals = new Map<string, TowerVisual>();
  private readonly rallyLineGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.rallyLineGraphics = scene.add.graphics().setDepth(DEPTH_RALLY);
  }

  public triggerRecoil(towerInstanceId: string): void {
    const vis = this.visuals.get(towerInstanceId);
    if (vis) {
      vis.recoilTimer = 0.16;
    }
  }

  public sync(
    towers: ReadonlyArray<RenderTower>,
    selectedTowerId: string | null,
    elapsedTime: number,
    dt: number,
  ): void {
    const seen = new Set<string>();
    this.rallyLineGraphics.clear();

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.2);

    for (const tower of towers) {
      seen.add(tower.instanceId);
      let vis = this.visuals.get(tower.instanceId);
      const texKey = `tower.${tower.towerId}`;

      if (!vis) {
        const shadow = this.scene.add
          .image(tower.x, tower.y + 18, 'vfx.shadow')
          .setScale(1.15, 1.0)
          .setAlpha(0.55)
          .setDepth(DEPTH_SHADOWS);

        const aura = this.scene.add
          .image(tower.x, tower.y + 10, 'vfx.soft_glow')
          .setScale(1.4, 0.85)
          .setTint(0xfbbf24)
          .setAlpha(0)
          .setDepth(DEPTH_SHADOWS + 1);

        const sprite = this.scene.add
          .image(tower.x, tower.y - 6, texKey)
          .setOrigin(0.5, 0.62)
          .setScale(0.68)
          .setDepth(yDepth(DEPTH_TOWERS_BASE, tower.y));

        const stunRing = this.scene.add
          .image(tower.x, tower.y - 26, 'vfx.ring')
          .setScale(0.7, 0.35)
          .setTint(0xfacc15)
          .setVisible(false)
          .setDepth(yDepth(DEPTH_TOWERS_BASE, tower.y) + 2);

        const rallyFlag = this.scene.add
          .image(tower.x, tower.y, 'vfx.flag')
          .setOrigin(0.35, 0.9)
          .setScale(0.75)
          .setVisible(false)
          .setDepth(DEPTH_RALLY + 1);

        vis = {
          instanceId: tower.instanceId,
          currentTowerId: tower.towerId,
          shadow,
          aura,
          sprite,
          stunRing,
          rallyFlag,
          recoilTimer: 0,
        };
        this.visuals.set(tower.instanceId, vis);
      }

      if (vis.currentTowerId !== tower.towerId) {
        vis.currentTowerId = tower.towerId;
        vis.sprite.setTexture(texKey);
      }

      const isSelected = tower.instanceId === selectedTowerId;
      const baseScale = tower.tier >= 4 ? 0.73 : 0.66 + (tower.tier - 1) * 0.02;

      if (vis.recoilTimer > 0) {
        vis.recoilTimer = Math.max(0, vis.recoilTimer - dt);
      }
      const recoilT = vis.recoilTimer / 0.16;
      const recoilScaleX = baseScale * (1 + recoilT * 0.08);
      const recoilScaleY = baseScale * (1 - recoilT * 0.1);

      vis.sprite
        .setPosition(tower.x, tower.y - 6 + recoilT * 2.5)
        .setScale(recoilScaleX, recoilScaleY)
        .setDepth(yDepth(DEPTH_TOWERS_BASE, tower.y));

      vis.shadow.setPosition(tower.x, tower.y + 18);

      // Tier-4 aura or selected highlight
      if (isSelected) {
        vis.aura
          .setPosition(tower.x, tower.y + 10)
          .setTint(0xfef08a)
          .setAlpha(0.55 + 0.2 * pulse)
          .setScale(1.6, 0.95);
      } else if (tower.tier >= 4) {
        const tier4Tint =
          tower.baseType === 'mage'
            ? 0xc084fc
            : tower.baseType === 'artillery'
              ? 0xf97316
              : tower.baseType === 'barracks'
                ? 0x60a5fa
                : 0x4ade80;
        vis.aura
          .setPosition(tower.x, tower.y + 10)
          .setTint(tier4Tint)
          .setAlpha(0.26 + 0.14 * pulse)
          .setScale(1.35, 0.8);
      } else {
        vis.aura.setAlpha(0);
      }

      // Stunned visual (Boss warlord tower stun)
      const isStunned = tower.stunnedUntil > elapsedTime;
      if (isStunned) {
        vis.stunRing
          .setVisible(true)
          .setPosition(tower.x, tower.y - 30)
          .setRotation(elapsedTime * 6)
          .setAlpha(0.75 + 0.25 * pulse);
        vis.sprite.setTint(0x94a3b8);
      } else {
        vis.stunRing.setVisible(false);
        vis.sprite.clearTint();
      }

      // Barracks rally flag & dashed connector when selected
      if (tower.rallyPoint) {
        vis.rallyFlag
          .setVisible(true)
          .setPosition(tower.rallyPoint.x, tower.rallyPoint.y)
          .setAlpha(isSelected ? 1 : 0.65)
          .setScale(isSelected ? 0.88 : 0.65);

        if (isSelected) {
          drawDashedLine(
            this.rallyLineGraphics,
            tower.x,
            tower.y,
            tower.rallyPoint.x,
            tower.rallyPoint.y,
            8,
            6,
            0x60a5fa,
            0.85,
          );
        }
      } else {
        vis.rallyFlag.setVisible(false);
      }
    }

    // Remove sold/destroyed towers
    for (const [id, vis] of this.visuals) {
      if (!seen.has(id)) {
        vis.shadow.destroy();
        vis.aura.destroy();
        vis.sprite.destroy();
        vis.stunRing.destroy();
        vis.rallyFlag.destroy();
        this.visuals.delete(id);
      }
    }
  }

  public destroy(): void {
    this.rallyLineGraphics.destroy();
    for (const vis of this.visuals.values()) {
      vis.shadow.destroy();
      vis.aura.destroy();
      vis.sprite.destroy();
      vis.stunRing.destroy();
      vis.rallyFlag.destroy();
    }
    this.visuals.clear();
  }
}

// ============================================================================
// ENEMIES (MULTI-FRAME ANIMATED SPRITES WITH RECYCLING POOL)
// ============================================================================

interface EnemyVisual {
  shadow: Phaser.GameObjects.Image;
  bossAura: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Sprite;
  assetKey: string;
  isSheet: boolean;
  facingRight: boolean;
  phaseOffset: number;
  lastHp: number;
  flashTimer: number;
  lastScale: number;
  lastDepth: number;
}

export class EnemyViewManager {
  private readonly scene: Phaser.Scene;
  private readonly active = new Map<string, EnemyVisual>();
  private readonly freePool: EnemyVisual[] = [];
  private readonly hpGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS);
  }

  /**
   * Returns the latest rendered pose for an enemy instance (used to spawn a
   * matching multi-frame death animation on `ENEMY_KILLED`).
   */
  public getLastPose(enemyInstanceId: string): UnitVisualPose | null {
    const vis = this.active.get(enemyInstanceId);
    if (!vis) return null;
    return {
      assetKey: vis.assetKey,
      x: vis.sprite.x,
      y: vis.sprite.y,
      flipX: vis.sprite.flipX,
      scale: vis.lastScale,
      depth: vis.lastDepth,
    };
  }

  public sync(
    enemies: ReadonlyArray<RenderEnemy>,
    elapsedTime: number,
    dt: number,
  ): void {
    const seen = new Set<string>();
    this.hpGraphics.clear();

    for (const enemy of enemies) {
      seen.add(enemy.instanceId);
      const assetKey = `enemy.${enemy.enemyId}`;
      let vis = this.active.get(enemy.instanceId);

      if (!vis) {
        vis = this.acquireVisual(assetKey, enemy.hp);
        this.active.set(enemy.instanceId, vis);
      } else if (vis.assetKey !== assetKey) {
        const resolved = resolveUnitTexture(this.scene, assetKey);
        vis.assetKey = assetKey;
        vis.isSheet = resolved.isSheet;
        vis.sprite.anims.stop();
        vis.sprite.setTexture(resolved.texKey);
      }

      // Hit flash when HP drops
      if (enemy.hp < vis.lastHp - 0.5) {
        vis.flashTimer = 0.08;
      }
      vis.lastHp = enemy.hp;
      if (vis.flashTimer > 0) {
        vis.flashTimer = Math.max(0, vis.flashTimer - dt);
      }

      if (Math.abs(enemy.vx) > 2) {
        vis.facingRight = enemy.vx >= 0;
      }

      const speedMag = Math.hypot(enemy.vx, enemy.vy);
      const moving = speedMag > 3 && !enemy.stunned;
      const engaged = Boolean(enemy.engagedById) && !enemy.stunned;

      const baseScale = getEnemyBaseScale(enemy.enemyId, enemy.isBoss, vis.isSheet);

      // Multi-frame animation state selection
      if (vis.isSheet) {
        const slowTimeScale = Math.max(0.35, 1 - enemy.slowFactor * 0.65);
        if (enemy.stunned) {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'idle', { timeScale: 0.2 });
        } else if (engaged) {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'attack', {
            restartIfFinished: true,
            timeScale: slowTimeScale,
          });
        } else if (moving || enemy.isFlying) {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'walk', {
            timeScale: slowTimeScale,
          });
        } else {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'idle', { timeScale: 1 });
        }
      }

      // Subtle flight hover; avoid artificial squash-stretch when real walk animation plays
      const walkCycle = elapsedTime * (enemy.isFlying ? 6.5 : 10.5) + vis.phaseOffset;
      const bob = enemy.isFlying
        ? Math.sin(walkCycle) * (vis.isSheet ? 3.5 : 5.5)
        : vis.isSheet
          ? 0
          : moving
            ? Math.abs(Math.sin(walkCycle)) * 4.5
            : 0;
      const squashX =
        !vis.isSheet && moving && !enemy.isFlying ? 1 + Math.cos(walkCycle * 2) * 0.05 : 1;
      const squashY =
        !vis.isSheet && moving && !enemy.isFlying ? 1 - Math.cos(walkCycle * 2) * 0.05 : 1;

      const flyLift = enemy.isFlying ? 24 : 0;
      const spriteY = enemy.y - flyLift - bob;

      // Ground shadow (smaller and offset below for flying units)
      vis.shadow
        .setVisible(true)
        .setPosition(enemy.x, enemy.y + (enemy.isFlying ? 12 : 14))
        .setScale(
          enemy.isBoss ? 1.25 : enemy.isFlying ? 0.5 : 0.62,
          enemy.isBoss ? 1.0 : enemy.isFlying ? 0.42 : 0.55,
        )
        .setAlpha(enemy.isFlying ? 0.34 : 0.48);

      // Boss crimson aura ring
      if (enemy.isBoss) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5);
        vis.bossAura
          .setVisible(true)
          .setPosition(enemy.x, enemy.y + 8)
          .setScale(1.65 + pulse * 0.16, 0.95 + pulse * 0.1)
          .setAlpha(0.5 + pulse * 0.25);
      } else {
        vis.bossAura.setVisible(false);
      }

      const depth = enemy.isFlying
        ? DEPTH_UNITS_BASE + 28 + (enemy.y / 720) * 8
        : yDepth(DEPTH_UNITS_BASE, enemy.y);

      vis.lastScale = baseScale;
      vis.lastDepth = depth;

      vis.sprite
        .setVisible(true)
        .setPosition(enemy.x, spriteY)
        .setFlipX(!vis.facingRight)
        .setScale(baseScale * squashX, baseScale * squashY)
        .setDepth(depth);

      // Status effect tints
      if (vis.flashTimer > 0) {
        vis.sprite.setTintFill(0xffffff);
      } else if (enemy.stunned) {
        vis.sprite.setTint(0xfde047);
      } else if (enemy.slowFactor > 0.05) {
        vis.sprite.setTint(0x7dd3fc);
      } else if (enemy.burnDps > 0) {
        vis.sprite.setTint(0xfdba74);
      } else if (enemy.poisonDps > 0) {
        vis.sprite.setTint(0x86efac);
      } else {
        vis.sprite.clearTint();
      }

      // Crisp overhead HP bar + status badges
      this.drawEnemyHpBar(enemy, spriteY);
    }

    // Recycle dead/leaked enemies
    for (const [id, vis] of this.active) {
      if (!seen.has(id)) {
        this.releaseVisual(vis);
        this.active.delete(id);
      }
    }
  }

  public destroy(): void {
    this.hpGraphics.destroy();
    for (const vis of this.active.values()) {
      vis.shadow.destroy();
      vis.bossAura.destroy();
      vis.sprite.destroy();
    }
    for (const vis of this.freePool) {
      vis.shadow.destroy();
      vis.bossAura.destroy();
      vis.sprite.destroy();
    }
    this.active.clear();
    this.freePool.length = 0;
  }

  private drawEnemyHpBar(enemy: RenderEnemy, spriteY: number): void {
    const ratio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0;
    const barW = enemy.isBoss ? 68 : 34;
    const barH = enemy.isBoss ? 7 : 4.5;
    const offsetY = enemy.isBoss
      ? 56
      : enemy.enemyId === 'wyvern'
        ? 42
        : enemy.enemyId === 'golem'
          ? 38
          : 31;
    const bx = enemy.x - barW / 2;
    const by = spriteY - offsetY;

    // Background plate
    this.hpGraphics.fillStyle(0x0f172a, 0.85);
    this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

    // Fill color
    const fillColor = enemy.isBoss
      ? 0xef4444
      : ratio > 0.55
        ? 0x22c55e
        : ratio > 0.25
          ? 0xf59e0b
          : 0xef4444;

    if (ratio > 0) {
      this.hpGraphics.fillStyle(fillColor, 1);
      this.hpGraphics.fillRect(bx, by, Math.max(1, barW * ratio), barH);
    }

    if (enemy.isBoss) {
      this.hpGraphics.lineStyle(1.5, 0xfbbf24, 0.95);
      this.hpGraphics.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);
    }

    // Status effect micro-icons above HP bar
    let statusX = bx + 3;
    const statusY = by - 5;
    if (enemy.slowFactor > 0.05) {
      this.hpGraphics.fillStyle(0x38bdf8, 1);
      this.hpGraphics.fillCircle(statusX, statusY, 3);
      statusX += 8;
    }
    if (enemy.poisonDps > 0) {
      this.hpGraphics.fillStyle(0x4ade80, 1);
      this.hpGraphics.fillCircle(statusX, statusY, 3);
      statusX += 8;
    }
    if (enemy.burnDps > 0) {
      this.hpGraphics.fillStyle(0xf97316, 1);
      this.hpGraphics.fillCircle(statusX, statusY, 3);
      statusX += 8;
    }
    if (enemy.stunned) {
      this.hpGraphics.fillStyle(0xfde047, 1);
      this.hpGraphics.fillCircle(statusX, statusY, 3.2);
    }
  }

  private acquireVisual(assetKey: string, initialHp: number): EnemyVisual {
    const resolved = resolveUnitTexture(this.scene, assetKey);
    const reused = this.freePool.pop();
    if (reused) {
      reused.sprite.anims.stop();
      reused.sprite.setTexture(resolved.texKey).clearTint().setVisible(true);
      reused.shadow.setVisible(true);
      reused.bossAura.setVisible(false);
      reused.assetKey = assetKey;
      reused.isSheet = resolved.isSheet;
      reused.facingRight = true;
      reused.lastHp = initialHp;
      reused.flashTimer = 0;
      return reused;
    }

    const shadow = this.scene.add
      .image(0, 0, 'vfx.shadow')
      .setDepth(DEPTH_SHADOWS);

    const bossAura = this.scene.add
      .image(0, 0, 'vfx.soft_glow')
      .setTint(0xdc2626)
      .setDepth(DEPTH_SHADOWS + 1)
      .setVisible(false);

    const sprite = this.scene.add
      .sprite(0, 0, resolved.texKey)
      .setOrigin(0.5, 0.58);

    return {
      shadow,
      bossAura,
      sprite,
      assetKey,
      isSheet: resolved.isSheet,
      facingRight: true,
      phaseOffset: Math.random() * Math.PI * 2,
      lastHp: initialHp,
      flashTimer: 0,
      lastScale: 0.96,
      lastDepth: DEPTH_UNITS_BASE,
    };
  }

  private releaseVisual(vis: EnemyVisual): void {
    vis.sprite.anims.stop();
    vis.shadow.setVisible(false);
    vis.bossAura.setVisible(false);
    vis.sprite.setVisible(false);
    this.freePool.push(vis);
  }
}

// ============================================================================
// ALLIES (BARRACKS SOLDIERS & REINFORCEMENTS — MULTI-FRAME ANIMATED)
// ============================================================================

interface AllyVisual {
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Sprite;
  assetKey: string;
  isSheet: boolean;
  lastX: number;
  lastY: number;
  lastTtl?: number;
  facingRight: boolean;
  phaseOffset: number;
}

export class AllyViewManager {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;
  private readonly active = new Map<string, AllyVisual>();
  private readonly freePool: AllyVisual[] = [];
  private readonly hpGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;
    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS);
  }

  public sync(allies: ReadonlyArray<RenderAlly>, elapsedTime: number): void {
    const seen = new Set<string>();
    this.hpGraphics.clear();

    for (const ally of allies) {
      seen.add(ally.instanceId);
      const assetKey = `ally.${ally.kind}`;
      let vis = this.active.get(ally.instanceId);

      if (!vis) {
        vis = this.acquire(assetKey, ally.x, ally.y);
        this.active.set(ally.instanceId, vis);
      } else if (vis.assetKey !== assetKey) {
        const resolved = resolveUnitTexture(this.scene, assetKey);
        vis.assetKey = assetKey;
        vis.isSheet = resolved.isSheet;
        vis.sprite.anims.stop();
        vis.sprite.setTexture(resolved.texKey);
      }

      const dx = ally.x - vis.lastX;
      const dy = ally.y - vis.lastY;
      if (Math.abs(dx) > 0.3) {
        vis.facingRight = dx >= 0;
      }
      vis.lastX = ally.x;
      vis.lastY = ally.y;
      vis.lastTtl = ally.ttl;

      const moving = Math.hypot(dx, dy) > 0.35;
      const attacking = Boolean(ally.targetEnemyId) && !moving;

      if (vis.isSheet) {
        if (attacking) {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'attack', {
            restartIfFinished: true,
          });
        } else if (moving) {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'walk');
        } else {
          playUnitAnim(this.scene, vis.sprite, assetKey, 'idle');
        }
      }

      const bob = vis.isSheet
        ? 0
        : moving
          ? Math.abs(Math.sin(elapsedTime * 11 + vis.phaseOffset)) * 3.5
          : Math.sin(elapsedTime * 3.5 + vis.phaseOffset) * 1.2;

      const fadingAlpha =
        ally.ttl !== undefined && ally.ttl < 2.5
          ? 0.45 + 0.55 * Math.abs(Math.sin(elapsedTime * 10))
          : 1;

      const scale = vis.isSheet ? 0.9 : 0.5;

      vis.shadow
        .setVisible(true)
        .setPosition(ally.x, ally.y + 12)
        .setScale(0.54, 0.46)
        .setAlpha(0.42 * fadingAlpha);

      vis.sprite
        .setVisible(true)
        .setPosition(ally.x, ally.y - bob)
        .setFlipX(!vis.facingRight)
        .setScale(scale)
        .setAlpha(fadingAlpha)
        .setDepth(yDepth(DEPTH_UNITS_BASE, ally.y));

      // Ally HP bar (blue-cyan)
      const ratio = ally.maxHp > 0 ? Math.max(0, Math.min(1, ally.hp / ally.maxHp)) : 0;
      const barW = 26;
      const barH = 4;
      const bx = ally.x - barW / 2;
      const by = ally.y - 28 - bob;

      this.hpGraphics.fillStyle(0x0f172a, 0.85);
      this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      if (ratio > 0) {
        this.hpGraphics.fillStyle(0x38bdf8, 1);
        this.hpGraphics.fillRect(bx, by, Math.max(1, barW * ratio), barH);
      }
    }

    for (const [id, vis] of this.active) {
      if (!seen.has(id)) {
        // Spawn death anim when an ally falls in combat (not simply timing out as militia)
        if (vis.isSheet && (vis.lastTtl === undefined || vis.lastTtl > 0.25)) {
          this.vfx.spawnUnitDeath(
            vis.assetKey,
            vis.sprite.x,
            vis.sprite.y,
            vis.sprite.flipX,
            0.9,
            vis.sprite.depth,
          );
        }
        vis.sprite.anims.stop();
        vis.shadow.setVisible(false);
        vis.sprite.setVisible(false);
        this.freePool.push(vis);
        this.active.delete(id);
      }
    }
  }

  public destroy(): void {
    this.hpGraphics.destroy();
    for (const vis of this.active.values()) {
      vis.shadow.destroy();
      vis.sprite.destroy();
    }
    for (const vis of this.freePool) {
      vis.shadow.destroy();
      vis.sprite.destroy();
    }
    this.active.clear();
    this.freePool.length = 0;
  }

  private acquire(assetKey: string, x: number, y: number): AllyVisual {
    const resolved = resolveUnitTexture(this.scene, assetKey);
    const reused = this.freePool.pop();
    if (reused) {
      reused.sprite.anims.stop();
      reused.sprite.setTexture(resolved.texKey).setAlpha(1).setVisible(true);
      reused.shadow.setVisible(true);
      reused.assetKey = assetKey;
      reused.isSheet = resolved.isSheet;
      reused.lastX = x;
      reused.lastY = y;
      reused.lastTtl = undefined;
      return reused;
    }

    const shadow = this.scene.add
      .image(0, 0, 'vfx.shadow')
      .setDepth(DEPTH_SHADOWS);

    const sprite = this.scene.add
      .sprite(0, 0, resolved.texKey)
      .setOrigin(0.5, 0.58);

    return {
      shadow,
      sprite,
      assetKey,
      isSheet: resolved.isSheet,
      lastX: x,
      lastY: y,
      facingRight: true,
      phaseOffset: Math.random() * Math.PI * 2,
    };
  }
}

// ============================================================================
// HERO VIEW (MULTI-FRAME ANIMATED)
// ============================================================================

export class HeroView {
  private readonly scene: Phaser.Scene;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly auraGlow: Phaser.GameObjects.Image;
  private readonly auraRing: Phaser.GameObjects.Image;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly hpGraphics: Phaser.GameObjects.Graphics;
  private readonly levelBadgeBg: Phaser.GameObjects.Arc;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly respawnText: Phaser.GameObjects.Text;
  private currentHeroId: string | null = null;
  private isSheet = false;
  private wasDead = false;
  private lastLevel = -1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.shadow = scene.add
      .image(0, 0, 'vfx.shadow')
      .setScale(0.75, 0.65)
      .setAlpha(0.5)
      .setDepth(DEPTH_SHADOWS);

    this.auraGlow = scene.add
      .image(0, 0, 'vfx.soft_glow')
      .setTint(0xfbbf24)
      .setScale(1.15, 0.68)
      .setAlpha(0.38)
      .setDepth(DEPTH_SHADOWS + 1);

    this.auraRing = scene.add
      .image(0, 0, 'vfx.ring')
      .setTint(0xfde047)
      .setScale(0.86, 0.52)
      .setAlpha(0.75)
      .setDepth(DEPTH_SHADOWS + 2);

    const initial = resolveUnitTexture(scene, 'hero.sir_roland');
    this.isSheet = initial.isSheet;
    this.sprite = scene.add
      .sprite(0, 0, initial.texKey)
      .setOrigin(0.5, 0.58)
      .setScale(initial.isSheet ? 1.08 : 0.66);

    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS + 2);

    this.levelBadgeBg = scene.add
      .circle(0, 0, 10, 0x1e293b, 0.95)
      .setStrokeStyle(1.8, 0xfbbf24, 1)
      .setDepth(DEPTH_HP_BARS + 3);

    this.levelText = scene.add
      .text(0, 0, '1', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fef08a',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH_HP_BARS + 4);

    this.respawnText = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fca5a5',
        stroke: '#0f172a',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setVisible(false)
      .setDepth(DEPTH_HP_BARS + 5);
  }

  public sync(hero: RenderHero, elapsedTime: number): void {
    const assetKey = `hero.${hero.heroId}`;
    if (this.currentHeroId !== hero.heroId) {
      this.currentHeroId = hero.heroId;
      const resolved = resolveUnitTexture(this.scene, assetKey);
      this.isSheet = resolved.isSheet;
      this.sprite.anims.stop();
      this.sprite.setTexture(resolved.texKey);
    }

    if (this.lastLevel !== hero.level) {
      this.lastLevel = hero.level;
      this.levelText.setText(`${hero.level}`);
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.5);
    const distToTarget = Math.hypot(hero.targetX - hero.x, hero.targetY - hero.y);
    const moving = !hero.isDead && distToTarget > 4;

    if (this.isSheet) {
      const attackAnimKey = unitAnimKey(assetKey, 'attack');
      const isFinishingAttack =
        this.sprite.anims.currentAnim?.key === attackAnimKey &&
        this.sprite.anims.isPlaying;

      if (hero.isDead) {
        if (!this.wasDead) {
          playUnitAnim(this.scene, this.sprite, assetKey, 'death', {
            restartIfFinished: true,
          });
        }
      } else if (hero.attacking) {
        playUnitAnim(this.scene, this.sprite, assetKey, 'attack', {
          restartIfFinished: true,
        });
      } else if (moving) {
        playUnitAnim(this.scene, this.sprite, assetKey, 'walk');
      } else if (!isFinishingAttack) {
        playUnitAnim(this.scene, this.sprite, assetKey, 'idle');
      }
    }
    this.wasDead = hero.isDead;

    const bob = this.isSheet
      ? 0
      : moving
        ? Math.abs(Math.sin(elapsedTime * 11)) * 4.5
        : Math.sin(elapsedTime * 3) * 1.5;
    const lungeX = !this.isSheet && hero.attacking ? (hero.facingRight ? 5 : -5) : 0;
    const baseScale = this.isSheet ? 1.08 : 0.66;

    const depth = yDepth(DEPTH_UNITS_BASE + 1, hero.y);

    this.shadow.setPosition(hero.x, hero.y + 15);
    this.auraGlow
      .setPosition(hero.x, hero.y + 12)
      .setAlpha(hero.isDead ? 0.1 : 0.34 + 0.16 * pulse);
    this.auraRing
      .setPosition(hero.x, hero.y + 13)
      .setScale(0.84 + 0.06 * pulse, 0.5 + 0.04 * pulse)
      .setAlpha(hero.isDead ? 0.15 : 0.72 + 0.2 * pulse);

    this.sprite
      .setPosition(hero.x + lungeX, hero.y - bob)
      .setFlipX(!hero.facingRight)
      .setScale(!this.isSheet && hero.attacking ? baseScale * 1.06 : baseScale)
      .setAlpha(hero.isDead ? 0.5 : 1)
      .setTint(hero.isDead ? 0x94a3b8 : 0xffffff)
      .setDepth(depth);

    // HP bar + level badge
    this.hpGraphics.clear();
    const barW = 42;
    const barH = 5.5;
    const bx = hero.x - barW / 2 + 5;
    const by = hero.y - 38 - bob;

    if (!hero.isDead) {
      const ratio = hero.maxHp > 0 ? Math.max(0, Math.min(1, hero.hp / hero.maxHp)) : 0;
      this.hpGraphics.fillStyle(0x0f172a, 0.9);
      this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      if (ratio > 0) {
        this.hpGraphics.fillStyle(ratio > 0.35 ? 0x4ade80 : 0xf97316, 1);
        this.hpGraphics.fillRect(bx, by, Math.max(1, barW * ratio), barH);
      }
      this.hpGraphics.lineStyle(1, 0xfbbf24, 0.9);
      this.hpGraphics.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);

      this.levelBadgeBg.setVisible(true).setPosition(bx - 8, by + barH / 2);
      this.levelText.setVisible(true).setPosition(bx - 8, by + barH / 2);
      this.respawnText.setVisible(false);
    } else {
      this.levelBadgeBg.setVisible(false);
      this.levelText.setVisible(false);
      this.respawnText
        .setVisible(true)
        .setPosition(hero.x, hero.y - 34)
        .setText(`${Math.ceil(hero.respawnRemaining)}s`);
    }
  }

  public destroy(): void {
    this.shadow.destroy();
    this.auraGlow.destroy();
    this.auraRing.destroy();
    this.sprite.destroy();
    this.hpGraphics.destroy();
    this.levelBadgeBg.destroy();
    this.levelText.destroy();
    this.respawnText.destroy();
  }
}

// ============================================================================
// POOLED PROJECTILES
// ============================================================================

interface ProjectileVisual {
  sprite: Phaser.GameObjects.Image;
  startX: number;
  startY: number;
  totalDist: number;
  kind: RenderProjectile['kind'];
}

export class ProjectileViewManager {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;
  private readonly active = new Map<string, ProjectileVisual>();
  private readonly freePool: Phaser.GameObjects.Image[] = [];
  private readonly seenLightningIds = new Set<string>();

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;

    // Pre-allocate 60 projectile sprites
    for (let i = 0; i < 60; i++) {
      const sprite = scene.add
        .image(0, 0, 'proj.arrow')
        .setDepth(DEPTH_PROJECTILES)
        .setVisible(false);
      this.freePool.push(sprite);
    }
  }

  public sync(projectiles: ReadonlyArray<RenderProjectile>): void {
    const seen = new Set<string>();

    for (const proj of projectiles) {
      seen.add(proj.instanceId);

      // Tesla chain lightning is rendered via jagged arc VFX
      if (proj.kind === 'lightning') {
        if (!this.seenLightningIds.has(proj.instanceId)) {
          this.seenLightningIds.add(proj.instanceId);
          const pts =
            proj.chainPoints && proj.chainPoints.length >= 2
              ? proj.chainPoints
              : [
                  { x: proj.x, y: proj.y },
                  { x: proj.targetX, y: proj.targetY },
                ];
          this.vfx.spawnChainLightning(pts, 0x38bdf8);
        }
        continue;
      }

      let vis = this.active.get(proj.instanceId);
      const texKey = `proj.${proj.kind}`;

      if (!vis) {
        const sprite =
          this.freePool.pop() ??
          this.scene.add.image(0, 0, texKey).setDepth(DEPTH_PROJECTILES);
        sprite.setTexture(texKey).setVisible(true).setAlpha(1);
        const totalDist = Math.max(1, Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y));
        vis = {
          sprite,
          startX: proj.x,
          startY: proj.y,
          totalDist,
          kind: proj.kind,
        };
        this.active.set(proj.instanceId, vis);
      }

      let drawY = proj.y;
      let scale = 0.5;
      let rotation = proj.angle;

      if (proj.kind === 'cannonball') {
        const remainingDist = Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y);
        const progress = Math.max(0, Math.min(1, 1 - remainingDist / vis.totalDist));
        const arcLift = Math.sin(progress * Math.PI) * Math.min(68, vis.totalDist * 0.28);
        drawY -= arcLift;
        scale = 0.44 + Math.sin(progress * Math.PI) * 0.24;
        rotation = progress * Math.PI * 3;
      } else if (proj.kind === 'meteor') {
        scale = 0.85;
        // Fiery trail sparks while meteor plunges
        if (Math.random() < 0.65) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 2,
            color: 0xfb923c,
            texture: 'vfx.spark',
            speedMin: 12,
            speedMax: 42,
            scaleStart: 0.42,
            scaleEnd: 0.05,
            duration: 0.24,
            gravity: -20,
          });
        }
      } else if (proj.kind === 'magic_bolt' || proj.kind === 'frost_bolt') {
        scale = 0.48;
      } else {
        // arrow / venom_arrow
        scale = 0.5;
      }

      vis.sprite
        .setPosition(proj.x, drawY)
        .setRotation(rotation)
        .setScale(scale);
    }

    // Recycle completed projectiles
    for (const [id, vis] of this.active) {
      if (!seen.has(id)) {
        // Impact explosion animation + ring for cannonball / meteor upon disappearing
        if (vis.kind === 'cannonball') {
          this.vfx.spawnExplosion(vis.sprite.x, vis.sprite.y, 62);
        } else if (vis.kind === 'meteor') {
          this.vfx.spawnExplosion(vis.sprite.x, vis.sprite.y, 105);
          this.scene.cameras.main.shake(180, 0.006);
        }
        vis.sprite.setVisible(false);
        this.freePool.push(vis.sprite);
        this.active.delete(id);
      }
    }

    // Prune lightning ID cache
    if (this.seenLightningIds.size > 128) {
      for (const id of this.seenLightningIds) {
        if (!seen.has(id)) this.seenLightningIds.delete(id);
      }
    }
  }

  public destroy(): void {
    for (const vis of this.active.values()) {
      vis.sprite.destroy();
    }
    for (const sprite of this.freePool) {
      sprite.destroy();
    }
    this.active.clear();
    this.freePool.length = 0;
    this.seenLightningIds.clear();
  }
}

// ============================================================================
// UTILITY
// ============================================================================

export function drawDashedLine(
  g: Phaser.GameObjects.Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dashLen: number,
  gapLen: number,
  color: number,
  alpha: number,
  lineWidth = 2.5,
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1) return;
  const dx = (x2 - x1) / dist;
  const dy = (y2 - y1) / dist;

  g.lineStyle(lineWidth, color, alpha);
  let pos = 0;
  while (pos < dist) {
    const end = Math.min(pos + dashLen, dist);
    g.lineBetween(x1 + dx * pos, y1 + dy * pos, x1 + dx * end, y1 + dy * end);
    pos += dashLen + gapLen;
  }
}
