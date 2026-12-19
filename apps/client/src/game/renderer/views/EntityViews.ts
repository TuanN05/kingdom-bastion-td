import Phaser from 'phaser';
import type { BuildSlot } from '@kingdom-bastion/shared';
import type {
  RenderAlly,
  RenderEnemy,
  RenderHero,
  RenderProjectile,
  RenderTower,
} from '../../engine';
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
// ENEMIES (WITH RECYCLING POOL)
// ============================================================================

interface EnemyVisual {
  shadow: Phaser.GameObjects.Image;
  bossAura: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  facingRight: boolean;
  phaseOffset: number;
  lastHp: number;
  flashTimer: number;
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

  public sync(
    enemies: ReadonlyArray<RenderEnemy>,
    elapsedTime: number,
    dt: number,
  ): void {
    const seen = new Set<string>();
    this.hpGraphics.clear();

    for (const enemy of enemies) {
      seen.add(enemy.instanceId);
      let vis = this.active.get(enemy.instanceId);
      const texKey = `enemy.${enemy.enemyId}`;

      if (!vis) {
        vis = this.acquireVisual(texKey, enemy.hp);
        this.active.set(enemy.instanceId, vis);
      } else if (vis.sprite.texture.key !== texKey) {
        vis.sprite.setTexture(texKey);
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

      // Base scale: boss sprite is 160x160 -> ~108px, normal sprite is 96x96 -> ~54px
      const baseScale = enemy.isBoss ? 0.68 : 0.56;
      const walkCycle = elapsedTime * (enemy.isFlying ? 7.5 : 10.5) + vis.phaseOffset;
      const bob = enemy.isFlying
        ? Math.sin(walkCycle) * 5.5
        : moving
          ? Math.abs(Math.sin(walkCycle)) * 4.5
          : 0;
      const squashX = moving && !enemy.isFlying ? 1 + Math.cos(walkCycle * 2) * 0.05 : 1;
      const squashY = moving && !enemy.isFlying ? 1 - Math.cos(walkCycle * 2) * 0.05 : 1;

      const flyLift = enemy.isFlying ? 24 : 0;
      const spriteY = enemy.y - flyLift - bob;

      // Ground shadow (smaller and offset below for flying units)
      vis.shadow
        .setVisible(true)
        .setPosition(enemy.x, enemy.y + (enemy.isFlying ? 12 : 13))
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
    const offsetY = enemy.isBoss ? 56 : 29;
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

  private acquireVisual(texKey: string, initialHp: number): EnemyVisual {
    const reused = this.freePool.pop();
    if (reused) {
      reused.sprite.setTexture(texKey).clearTint().setVisible(true);
      reused.shadow.setVisible(true);
      reused.bossAura.setVisible(false);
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
      .image(0, 0, texKey)
      .setOrigin(0.5, 0.58);

    return {
      shadow,
      bossAura,
      sprite,
      facingRight: true,
      phaseOffset: Math.random() * Math.PI * 2,
      lastHp: initialHp,
      flashTimer: 0,
    };
  }

  private releaseVisual(vis: EnemyVisual): void {
    vis.shadow.setVisible(false);
    vis.bossAura.setVisible(false);
    vis.sprite.setVisible(false);
    this.freePool.push(vis);
  }
}

// ============================================================================
// ALLIES (BARRACKS SOLDIERS & REINFORCEMENTS)
// ============================================================================

interface AllyVisual {
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  lastX: number;
  facingRight: boolean;
  phaseOffset: number;
}

export class AllyViewManager {
  private readonly scene: Phaser.Scene;
  private readonly active = new Map<string, AllyVisual>();
  private readonly freePool: AllyVisual[] = [];
  private readonly hpGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS);
  }

  public sync(allies: ReadonlyArray<RenderAlly>, elapsedTime: number): void {
    const seen = new Set<string>();
    this.hpGraphics.clear();

    for (const ally of allies) {
      seen.add(ally.instanceId);
      let vis = this.active.get(ally.instanceId);
      const texKey = `ally.${ally.kind}`;

      if (!vis) {
        vis = this.acquire(texKey, ally.x);
        this.active.set(ally.instanceId, vis);
      } else if (vis.sprite.texture.key !== texKey) {
        vis.sprite.setTexture(texKey);
      }

      const dx = ally.x - vis.lastX;
      if (Math.abs(dx) > 0.3) {
        vis.facingRight = dx >= 0;
      }
      vis.lastX = ally.x;

      const moving = Math.abs(dx) > 0.25;
      const bob = moving
        ? Math.abs(Math.sin(elapsedTime * 11 + vis.phaseOffset)) * 3.5
        : Math.sin(elapsedTime * 3.5 + vis.phaseOffset) * 1.2;

      const fadingAlpha =
        ally.ttl !== undefined && ally.ttl < 2.5
          ? 0.45 + 0.55 * Math.abs(Math.sin(elapsedTime * 10))
          : 1;

      vis.shadow
        .setVisible(true)
        .setPosition(ally.x, ally.y + 11)
        .setScale(0.54, 0.46)
        .setAlpha(0.42 * fadingAlpha);

      vis.sprite
        .setVisible(true)
        .setPosition(ally.x, ally.y - bob)
        .setFlipX(!vis.facingRight)
        .setScale(0.5)
        .setAlpha(fadingAlpha)
        .setDepth(yDepth(DEPTH_UNITS_BASE, ally.y));

      // Ally HP bar (blue-cyan)
      const ratio = ally.maxHp > 0 ? Math.max(0, Math.min(1, ally.hp / ally.maxHp)) : 0;
      const barW = 26;
      const barH = 4;
      const bx = ally.x - barW / 2;
      const by = ally.y - 25 - bob;

      this.hpGraphics.fillStyle(0x0f172a, 0.85);
      this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      if (ratio > 0) {
        this.hpGraphics.fillStyle(0x38bdf8, 1);
        this.hpGraphics.fillRect(bx, by, Math.max(1, barW * ratio), barH);
      }
    }

    for (const [id, vis] of this.active) {
      if (!seen.has(id)) {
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

  private acquire(texKey: string, x: number): AllyVisual {
    const reused = this.freePool.pop();
    if (reused) {
      reused.sprite.setTexture(texKey).setAlpha(1).setVisible(true);
      reused.shadow.setVisible(true);
      reused.lastX = x;
      return reused;
    }

    const shadow = this.scene.add
      .image(0, 0, 'vfx.shadow')
      .setDepth(DEPTH_SHADOWS);

    const sprite = this.scene.add
      .image(0, 0, texKey)
      .setOrigin(0.5, 0.58);

    return {
      shadow,
      sprite,
      lastX: x,
      facingRight: true,
      phaseOffset: Math.random() * Math.PI * 2,
    };
  }
}

// ============================================================================
// HERO VIEW
// ============================================================================

export class HeroView {
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly auraGlow: Phaser.GameObjects.Image;
  private readonly auraRing: Phaser.GameObjects.Image;
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly hpGraphics: Phaser.GameObjects.Graphics;
  private readonly levelBadgeBg: Phaser.GameObjects.Arc;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly respawnText: Phaser.GameObjects.Text;
  private currentHeroId: string | null = null;
  private lastLevel = -1;

  constructor(scene: Phaser.Scene) {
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

    this.sprite = scene.add
      .image(0, 0, 'hero.sir_roland')
      .setOrigin(0.5, 0.58)
      .setScale(0.66);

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
    const texKey = `hero.${hero.heroId}`;
    if (this.currentHeroId !== hero.heroId) {
      this.currentHeroId = hero.heroId;
      this.sprite.setTexture(texKey);
    }

    if (this.lastLevel !== hero.level) {
      this.lastLevel = hero.level;
      this.levelText.setText(`${hero.level}`);
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.5);
    const distToTarget = Math.hypot(hero.targetX - hero.x, hero.targetY - hero.y);
    const moving = !hero.isDead && distToTarget > 4;
    const bob = moving ? Math.abs(Math.sin(elapsedTime * 11)) * 4.5 : Math.sin(elapsedTime * 3) * 1.5;
    const lungeX = hero.attacking ? (hero.facingRight ? 5 : -5) : 0;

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
      .setScale(hero.attacking ? 0.7 : 0.66)
      .setAlpha(hero.isDead ? 0.35 : 1)
      .setTint(hero.isDead ? 0x64748b : 0xffffff)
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
        // Impact explosion ring for cannonball / meteor upon disappearing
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
