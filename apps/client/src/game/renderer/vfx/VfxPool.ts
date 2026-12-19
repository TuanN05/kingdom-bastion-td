import Phaser from 'phaser';
import type { DamageType, Vec2 } from '@kingdom-bastion/shared';
import type { RenderGroundZone } from '../../engine';
import { sheetTextureKey, unitAnimKey } from '../types';

interface FloatingTextItem {
  text: Phaser.GameObjects.Text;
  active: boolean;
  age: number;
  duration: number;
  vy: number;
  vx: number;
  baseScale: number;
  isCrit: boolean;
}

interface ParticleItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  vx: number;
  vy: number;
  gravity: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
  spin: number;
}

interface RingItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
}

interface LightningBoltItem {
  points: Vec2[];
  age: number;
  duration: number;
  color: number;
  width: number;
}

interface MeteorDropItem {
  sprite: Phaser.GameObjects.Image;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  age: number;
  duration: number;
  radius: number;
  active: boolean;
  trailTimer: number;
}

interface ExplosionAnimItem {
  sprite: Phaser.GameObjects.Sprite;
  active: boolean;
}

interface DeathAnimItem {
  sprite: Phaser.GameObjects.Sprite;
  active: boolean;
  fadeDelay: number;
  fadeAge: number;
  fadeDuration: number;
  animDone: boolean;
}

const DEPTH_GROUND_ZONES = 12;
const DEPTH_RINGS = 18;
const DEPTH_DEATH_ANIMS = 31;
const DEPTH_LIGHTNING = 78;
const DEPTH_PARTICLES = 80;
const DEPTH_EXPLOSION_ANIMS = 82;
const DEPTH_METEORS = 84;
const DEPTH_FLOATING_TEXT = 95;

/**
 * Object-pooled VFX manager for smooth 60 FPS rendering on PC and Android.
 * Zero per-frame Phaser GameObject creation during combat.
 */
export class VfxPool {
  private readonly scene: Phaser.Scene;
  private readonly textPool: FloatingTextItem[] = [];
  private readonly particlePool: ParticleItem[] = [];
  private readonly ringPool: RingItem[] = [];
  private readonly meteorPool: MeteorDropItem[] = [];
  private readonly explosionPool: ExplosionAnimItem[] = [];
  private readonly deathPool: DeathAnimItem[] = [];
  private readonly activeBolts: LightningBoltItem[] = [];

  private readonly lightningGraphics: Phaser.GameObjects.Graphics;
  private readonly groundZoneGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.groundZoneGraphics = scene.add.graphics().setDepth(DEPTH_GROUND_ZONES);
    this.lightningGraphics = scene.add.graphics().setDepth(DEPTH_LIGHTNING);

    // Pre-allocate floating text pool (64 items)
    for (let i = 0; i < 64; i++) {
      const text = scene.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#0f172a',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(DEPTH_FLOATING_TEXT)
        .setVisible(false);

      this.textPool.push({
        text,
        active: false,
        age: 0,
        duration: 0.7,
        vy: -42,
        vx: 0,
        baseScale: 1,
        isCrit: false,
      });
    }

    // Pre-allocate particle pool (180 items)
    for (let i = 0; i < 180; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.spark')
        .setDepth(DEPTH_PARTICLES)
        .setVisible(false);
      this.particlePool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.4,
        vx: 0,
        vy: 0,
        gravity: 0,
        startScale: 0.4,
        endScale: 0,
        startAlpha: 1,
        spin: 0,
      });
    }

    // Pre-allocate shockwave ring pool (32 items)
    for (let i = 0; i < 32; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.ring')
        .setDepth(DEPTH_RINGS)
        .setVisible(false);
      this.ringPool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.45,
        startScale: 0.2,
        endScale: 1.5,
        startAlpha: 0.9,
      });
    }

    // Pre-allocate falling meteor visuals (12 items)
    for (let i = 0; i < 12; i++) {
      const sprite = scene.add
        .image(0, 0, 'proj.meteor')
        .setDepth(DEPTH_METEORS)
        .setVisible(false);
      this.meteorPool.push({
        sprite,
        startX: 0,
        startY: 0,
        targetX: 0,
        targetY: 0,
        age: 0,
        duration: 0.38,
        radius: 90,
        active: false,
        trailTimer: 0,
      });
    }

    // Pre-allocate animated explosion sprites (16 items) using sheet:vfx.explosion_sheet
    const explosionTex = scene.textures.exists(sheetTextureKey('vfx.explosion_sheet'))
      ? sheetTextureKey('vfx.explosion_sheet')
      : 'vfx.soft_glow';
    for (let i = 0; i < 16; i++) {
      const sprite = scene.add
        .sprite(0, 0, explosionTex)
        .setDepth(DEPTH_EXPLOSION_ANIMS)
        .setVisible(false);
      const item: ExplosionAnimItem = { sprite, active: false };
      sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        item.active = false;
        sprite.setVisible(false);
      });
      this.explosionPool.push(item);
    }

    // Pre-allocate short-lived non-blocking death animation sprites (24 items)
    for (let i = 0; i < 24; i++) {
      const sprite = scene.add
        .sprite(0, 0, 'vfx.circle')
        .setOrigin(0.5, 0.58)
        .setDepth(DEPTH_DEATH_ANIMS)
        .setVisible(false);
      const item: DeathAnimItem = {
        sprite,
        active: false,
        fadeDelay: 0.12,
        fadeAge: 0,
        fadeDuration: 0.35,
        animDone: false,
      };
      sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        item.animDone = true;
      });
      this.deathPool.push(item);
    }
  }

  public spawnDamageNumber(
    x: number,
    y: number,
    amount: number,
    damageType: DamageType,
    isCrit: boolean,
  ): void {
    const rounded = Math.max(1, Math.round(amount));
    let color = '#f8fafc';
    if (isCrit) {
      color = '#fde047';
    } else if (damageType === 'magic') {
      color = '#d8b4fe';
    } else if (damageType === 'true') {
      color = '#4ade80';
    }

    this.spawnFloatingText(
      x + (Math.random() - 0.5) * 18,
      y - 22,
      isCrit ? `${rounded}!` : `${rounded}`,
      color,
      isCrit ? 1.25 : 0.92,
      isCrit,
      0.75,
    );
  }

  public spawnGoldPopup(x: number, y: number, gold: number): void {
    if (gold <= 0) return;
    this.spawnFloatingText(
      x,
      y - 16,
      `+${gold}g`,
      '#fbbf24',
      1.02,
      false,
      0.95,
    );
  }

  public spawnFloatingText(
    x: number,
    y: number,
    label: string,
    color: string,
    scale = 1,
    isCrit = false,
    duration = 0.8,
  ): void {
    const item = this.acquireText();
    if (!item) return;

    item.active = true;
    item.age = 0;
    item.duration = duration;
    item.vx = (Math.random() - 0.5) * 18;
    item.vy = isCrit ? -58 : -40;
    item.baseScale = scale;
    item.isCrit = isCrit;

    item.text
      .setPosition(x, y)
      .setText(label)
      .setColor(color)
      .setScale(isCrit ? scale * 1.35 : scale)
      .setAlpha(1)
      .setVisible(true);
  }

  public spawnBurst(
    x: number,
    y: number,
    options: {
      count: number;
      color: number;
      texture?: 'vfx.spark' | 'vfx.circle' | 'vfx.smoke' | 'vfx.soft_glow';
      speedMin?: number;
      speedMax?: number;
      scaleStart?: number;
      scaleEnd?: number;
      duration?: number;
      gravity?: number;
    },
  ): void {
    const texture = options.texture ?? 'vfx.spark';
    const speedMin = options.speedMin ?? 45;
    const speedMax = options.speedMax ?? 135;
    const scaleStart = options.scaleStart ?? 0.45;
    const scaleEnd = options.scaleEnd ?? 0.05;
    const duration = options.duration ?? 0.42;
    const gravity = options.gravity ?? 80;

    for (let i = 0; i < options.count; i++) {
      const item = this.acquireParticle();
      if (!item) break;

      const angle = (Math.PI * 2 * i) / options.count + (Math.random() - 0.5) * 0.55;
      const speed = speedMin + Math.random() * (speedMax - speedMin);

      item.active = true;
      item.age = 0;
      item.duration = duration * (0.75 + Math.random() * 0.45);
      item.vx = Math.cos(angle) * speed;
      item.vy = Math.sin(angle) * speed - (gravity > 0 ? 25 : 0);
      item.gravity = gravity;
      item.startScale = scaleStart * (0.8 + Math.random() * 0.4);
      item.endScale = scaleEnd;
      item.startAlpha = 0.95;
      item.spin = (Math.random() - 0.5) * 8;

      item.sprite
        .setTexture(texture)
        .setPosition(x, y)
        .setTint(options.color)
        .setScale(item.startScale)
        .setAlpha(item.startAlpha)
        .setRotation(Math.random() * Math.PI * 2)
        .setVisible(true);
    }
  }

  public spawnRing(
    x: number,
    y: number,
    color: number,
    targetRadiusPx: number,
    duration = 0.4,
    startAlpha = 0.9,
  ): void {
    const item = this.acquireRing();
    if (!item) return;

    // vfx.ring has radius ~27px (64x64 texture)
    const endScale = Math.max(0.4, targetRadiusPx / 27);
    item.active = true;
    item.age = 0;
    item.duration = duration;
    item.startScale = endScale * 0.25;
    item.endScale = endScale;
    item.startAlpha = startAlpha;

    item.sprite
      .setPosition(x, y)
      .setTint(color)
      .setScale(item.startScale)
      .setAlpha(startAlpha)
      .setVisible(true);
  }

  public spawnBuildDust(x: number, y: number, isUpgrade = false): void {
    this.spawnRing(x, y + 6, isUpgrade ? 0xfbbf24 : 0xe2e8f0, isUpgrade ? 54 : 44, 0.45, 0.85);
    this.spawnBurst(x, y + 8, {
      count: isUpgrade ? 14 : 10,
      color: isUpgrade ? 0xfde047 : 0xd6d3d1,
      texture: isUpgrade ? 'vfx.spark' : 'vfx.smoke',
      speedMin: 35,
      speedMax: 110,
      scaleStart: isUpgrade ? 0.55 : 0.65,
      scaleEnd: 0.1,
      duration: 0.5,
      gravity: isUpgrade ? -30 : 20,
    });
  }

  public spawnSellBurst(x: number, y: number, refund: number): void {
    this.spawnGoldPopup(x, y - 10, refund);
    this.spawnBurst(x, y, {
      count: 10,
      color: 0xfbbf24,
      texture: 'vfx.spark',
      speedMin: 40,
      speedMax: 105,
      scaleStart: 0.45,
      scaleEnd: 0.05,
      duration: 0.45,
      gravity: 110,
    });
  }

  public spawnKillCoinBurst(x: number, y: number, gold: number): void {
    this.spawnGoldPopup(x, y, gold);
    this.spawnBurst(x, y, {
      count: 7,
      color: 0xfbbf24,
      texture: 'vfx.spark',
      speedMin: 40,
      speedMax: 95,
      scaleStart: 0.42,
      scaleEnd: 0.05,
      duration: 0.4,
      gravity: 120,
    });
  }

  public spawnExplosion(x: number, y: number, radius = 64): void {
    const explodeAnim = unitAnimKey('vfx.explosion_sheet', 'explode');
    const explodeTex = sheetTextureKey('vfx.explosion_sheet');

    // Play real 64-frame explosion spritesheet when loaded
    if (this.scene.anims.exists(explodeAnim) && this.scene.textures.exists(explodeTex)) {
      const item = this.acquireExplosion();
      if (item) {
        item.active = true;
        const scale = Math.max(1.0, (radius * 2.25) / 64);
        item.sprite
          .setTexture(explodeTex)
          .setPosition(x, y - 6)
          .setScale(scale)
          .setRotation((Math.random() - 0.5) * 0.6)
          .setAlpha(1)
          .setVisible(true)
          .play(explodeAnim, false);
      }
    }

    this.spawnRing(x, y, 0xf97316, radius, 0.36, 0.9);
    this.spawnRing(x, y, 0xfef08a, radius * 0.65, 0.25, 0.85);
    this.spawnBurst(x, y, {
      count: 10,
      color: 0xf97316,
      texture: 'vfx.spark',
      speedMin: 60,
      speedMax: 170,
      scaleStart: 0.55,
      scaleEnd: 0.08,
      duration: 0.4,
      gravity: 40,
    });
    this.spawnBurst(x, y, {
      count: 5,
      color: 0x57534e,
      texture: 'vfx.smoke',
      speedMin: 20,
      speedMax: 65,
      scaleStart: 0.65,
      scaleEnd: 1.15,
      duration: 0.52,
      gravity: -35,
    });
  }

  /**
   * Plays a short-lived non-blocking multi-frame death animation at (x, y) and
   * fades out smoothly after the final frame.
   */
  public spawnUnitDeath(
    assetKey: string,
    x: number,
    y: number,
    flipX: boolean,
    scale: number,
    depth?: number,
  ): void {
    const deathAnim = unitAnimKey(assetKey, 'death');
    const sheetTex = sheetTextureKey(assetKey);
    if (!this.scene.anims.exists(deathAnim) || !this.scene.textures.exists(sheetTex)) {
      return;
    }

    const item = this.acquireDeath();
    if (!item) return;

    item.active = true;
    item.animDone = false;
    item.fadeAge = 0;
    item.fadeDelay = 0.14;
    item.fadeDuration = 0.38;

    item.sprite
      .setTexture(sheetTex)
      .setPosition(x, y)
      .setFlipX(flipX)
      .setScale(scale)
      .setAlpha(1)
      .clearTint()
      .setDepth(depth ?? DEPTH_DEATH_ANIMS)
      .setVisible(true)
      .play(deathAnim, false);
  }

  public spawnBossStunRing(x: number, y: number, radius = 140): void {
    this.spawnRing(x, y, 0xef4444, radius, 0.55, 0.95);
    this.spawnRing(x, y, 0xfbbf24, radius * 0.7, 0.45, 0.8);
    this.spawnBurst(x, y, {
      count: 16,
      color: 0xf87171,
      texture: 'vfx.spark',
      speedMin: 80,
      speedMax: 190,
      scaleStart: 0.55,
      scaleEnd: 0.1,
      duration: 0.48,
      gravity: 0,
    });
  }

  public spawnReinforcementsVfx(x: number, y: number, radius: number): void {
    this.spawnRing(x, y, 0x38bdf8, radius, 0.5, 0.9);
    this.spawnRing(x, y, 0xfef08a, radius * 0.65, 0.4, 0.85);
    this.spawnBurst(x, y, {
      count: 14,
      color: 0x93c5fd,
      texture: 'vfx.spark',
      speedMin: 35,
      speedMax: 110,
      scaleStart: 0.55,
      scaleEnd: 0.05,
      duration: 0.52,
      gravity: -65,
    });
  }

  public spawnMeteorVolley(x: number, y: number, radius: number): void {
    // 3 dramatic staggered meteors falling into target area
    const offsets: Vec2[] = [
      { x: 0, y: 0 },
      { x: -radius * 0.38, y: -radius * 0.2 },
      { x: radius * 0.36, y: radius * 0.22 },
    ];
    offsets.forEach((off, idx) => {
      const tx = x + off.x;
      const ty = y + off.y;
      const drop = this.acquireMeteor();
      if (!drop) return;

      drop.active = true;
      drop.age = -idx * 0.11; // staggered drop
      drop.duration = 0.34;
      drop.targetX = tx;
      drop.targetY = ty;
      drop.startX = tx + 210;
      drop.startY = ty - 340;
      drop.radius = idx === 0 ? radius : radius * 0.65;
      drop.trailTimer = 0;

      drop.sprite
        .setPosition(drop.startX, drop.startY)
        .setScale(0.9)
        .setRotation(Math.atan2(drop.targetY - drop.startY, drop.targetX - drop.startX))
        .setVisible(false);
    });
  }

  public spawnChainLightning(points: Vec2[], color = 0x38bdf8): void {
    if (points.length < 2) return;
    if (this.activeBolts.length >= 24) {
      this.activeBolts.shift();
    }
    this.activeBolts.push({
      points: points.map((p) => ({ x: p.x, y: p.y })),
      age: 0,
      duration: 0.2,
      color,
      width: 4,
    });
  }

  public spawnMoveMarker(x: number, y: number, color = 0xfbbf24): void {
    this.spawnRing(x, y, color, 28, 0.38, 0.9);
  }

  public syncGroundZones(zones: ReadonlyArray<RenderGroundZone>, elapsedTime: number): void {
    this.groundZoneGraphics.clear();
    if (zones.length === 0) return;

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 6.5);

    for (const zone of zones) {
      const lifeRatio = zone.duration > 0 ? Math.max(0, Math.min(1, zone.remaining / zone.duration)) : 1;
      const alpha = Math.min(1, lifeRatio * 2.5);

      if (zone.kind === 'burn' || zone.kind === 'meteor_impact') {
        // Scorched molten ground ring
        this.groundZoneGraphics.fillStyle(0x7c2d12, 0.28 * alpha);
        this.groundZoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
        this.groundZoneGraphics.fillStyle(0xf97316, (0.2 + 0.14 * pulse) * alpha);
        this.groundZoneGraphics.fillCircle(zone.x, zone.y, zone.radius * 0.72);
        this.groundZoneGraphics.lineStyle(2.5, 0xfbbf24, (0.55 + 0.25 * pulse) * alpha);
        this.groundZoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
      } else if (zone.kind === 'frost') {
        this.groundZoneGraphics.fillStyle(0x0ea5e9, 0.22 * alpha);
        this.groundZoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
        this.groundZoneGraphics.lineStyle(2.5, 0xbae6fd, (0.6 + 0.2 * pulse) * alpha);
        this.groundZoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
      }
    }
  }

  public update(dt: number): void {
    // Update floating text
    for (const item of this.textPool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.text.setVisible(false);
        continue;
      }
      const t = item.age / item.duration;
      item.text.x += item.vx * dt;
      item.text.y += item.vy * dt;
      item.vy *= 0.94;
      const alpha = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;
      item.text.setAlpha(Math.max(0, alpha));
      if (item.isCrit && t < 0.25) {
        const pop = Phaser.Math.Linear(item.baseScale * 1.4, item.baseScale, t / 0.25);
        item.text.setScale(pop);
      }
    }

    // Update particles
    for (const item of this.particlePool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.sprite.setVisible(false);
        continue;
      }
      const t = item.age / item.duration;
      item.vy += item.gravity * dt;
      item.sprite.x += item.vx * dt;
      item.sprite.y += item.vy * dt;
      item.sprite.rotation += item.spin * dt;
      item.sprite.setScale(Phaser.Math.Linear(item.startScale, item.endScale, t));
      item.sprite.setAlpha(item.startAlpha * (1 - t));
    }

    // Update shockwave rings
    for (const item of this.ringPool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.sprite.setVisible(false);
        continue;
      }
      const t = item.age / item.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      item.sprite.setScale(Phaser.Math.Linear(item.startScale, item.endScale, ease));
      item.sprite.setAlpha(item.startAlpha * (1 - t));
    }

    // Update falling meteors
    for (const drop of this.meteorPool) {
      if (!drop.active) continue;
      drop.age += dt;
      if (drop.age < 0) continue;

      if (drop.age >= drop.duration) {
        drop.active = false;
        drop.sprite.setVisible(false);
        this.spawnExplosion(drop.targetX, drop.targetY, drop.radius);
        this.scene.cameras.main.shake(180, 0.006);
        continue;
      }

      const t = drop.age / drop.duration;
      const ease = t * t;
      const mx = Phaser.Math.Linear(drop.startX, drop.targetX, ease);
      const my = Phaser.Math.Linear(drop.startY, drop.targetY, ease);
      drop.sprite.setVisible(true).setPosition(mx, my).setScale(0.75 + ease * 0.45);

      drop.trailTimer += dt;
      if (drop.trailTimer >= 0.025) {
        drop.trailTimer = 0;
        this.spawnBurst(mx, my, {
          count: 2,
          color: 0xfb923c,
          texture: 'vfx.spark',
          speedMin: 15,
          speedMax: 45,
          scaleStart: 0.42,
          scaleEnd: 0.05,
          duration: 0.25,
          gravity: -20,
        });
      }
    }

    // Update death animation fade-outs
    for (const item of this.deathPool) {
      if (!item.active || !item.animDone) continue;
      item.fadeAge += dt;
      if (item.fadeAge < item.fadeDelay) continue;
      const t = (item.fadeAge - item.fadeDelay) / item.fadeDuration;
      if (t >= 1) {
        item.active = false;
        item.sprite.setVisible(false);
      } else {
        item.sprite.setAlpha(1 - t);
      }
    }

    // Update jagged lightning arcs
    this.lightningGraphics.clear();
    for (let i = this.activeBolts.length - 1; i >= 0; i--) {
      const bolt = this.activeBolts[i];
      if (!bolt) continue;
      bolt.age += dt;
      if (bolt.age >= bolt.duration) {
        this.activeBolts.splice(i, 1);
        continue;
      }
      const alpha = 1 - bolt.age / bolt.duration;
      this.drawJaggedBolt(bolt.points, bolt.color, bolt.width, alpha);
    }
  }

  public destroy(): void {
    this.groundZoneGraphics.destroy();
    this.lightningGraphics.destroy();
    for (const item of this.textPool) item.text.destroy();
    for (const item of this.particlePool) item.sprite.destroy();
    for (const item of this.ringPool) item.sprite.destroy();
    for (const item of this.meteorPool) item.sprite.destroy();
    for (const item of this.explosionPool) item.sprite.destroy();
    for (const item of this.deathPool) item.sprite.destroy();
    this.textPool.length = 0;
    this.particlePool.length = 0;
    this.ringPool.length = 0;
    this.meteorPool.length = 0;
    this.explosionPool.length = 0;
    this.deathPool.length = 0;
    this.activeBolts.length = 0;
  }

  private drawJaggedBolt(
    points: Vec2[],
    color: number,
    width: number,
    alpha: number,
  ): void {
    for (let seg = 0; seg < points.length - 1; seg++) {
      const a = points[seg];
      const b = points[seg + 1];
      if (!a || !b) continue;

      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(3, Math.min(8, Math.floor(dist / 26)));
      const nx = dist > 0.001 ? -(b.y - a.y) / dist : 0;
      const ny = dist > 0.001 ? (b.x - a.x) / dist : 0;

      const jagged: Vec2[] = [a];
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        const jitter = (Math.random() - 0.5) * 18;
        jagged.push({
          x: a.x + (b.x - a.x) * f + nx * jitter,
          y: a.y + (b.y - a.y) * f + ny * jitter,
        });
      }
      jagged.push(b);

      // Outer electric glow
      this.lightningGraphics.lineStyle(width + 4, color, alpha * 0.4);
      this.strokeChain(jagged);
      // Mid bright cyan
      this.lightningGraphics.lineStyle(width, color, alpha * 0.9);
      this.strokeChain(jagged);
      // Inner white core
      this.lightningGraphics.lineStyle(Math.max(1.5, width * 0.4), 0xffffff, alpha);
      this.strokeChain(jagged);
    }
  }

  private strokeChain(pts: Vec2[]): void {
    const first = pts[0];
    if (!first) return;
    this.lightningGraphics.beginPath();
    this.lightningGraphics.moveTo(first.x, first.y);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      if (p) this.lightningGraphics.lineTo(p.x, p.y);
    }
    this.lightningGraphics.strokePath();
  }

  private acquireText(): FloatingTextItem | null {
    for (const item of this.textPool) {
      if (!item.active) return item;
    }
    // Recycle oldest if saturated
    let oldest = this.textPool[0] ?? null;
    for (const item of this.textPool) {
      if (oldest && item.age > oldest.age) oldest = item;
    }
    return oldest;
  }

  private acquireParticle(): ParticleItem | null {
    for (const item of this.particlePool) {
      if (!item.active) return item;
    }
    return null;
  }

  private acquireRing(): RingItem | null {
    for (const item of this.ringPool) {
      if (!item.active) return item;
    }
    return null;
  }

  private acquireMeteor(): MeteorDropItem | null {
    for (const item of this.meteorPool) {
      if (!item.active) return item;
    }
    return null;
  }

  private acquireExplosion(): ExplosionAnimItem | null {
    for (const item of this.explosionPool) {
      if (!item.active) return item;
    }
    return this.explosionPool[0] ?? null;
  }

  private acquireDeath(): DeathAnimItem | null {
    for (const item of this.deathPool) {
      if (!item.active) return item;
    }
    return this.deathPool[0] ?? null;
  }
}
