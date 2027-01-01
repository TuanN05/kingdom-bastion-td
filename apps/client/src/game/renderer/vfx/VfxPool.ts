import Phaser from 'phaser';
import type {
  DamageType,
  ElementalSynergyId,
  HeroId,
  MapLandmarkKind,
  Vec2,
} from '@kingdom-bastion/shared';
import type { RenderGroundZone } from '../../engine';
import { getCurrentLanguage, tStatic } from '../../../i18n';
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

interface SlashArcItem {
  cx: number;
  cy: number;
  angle: number;
  radius: number;
  color: number;
  age: number;
  duration: number;
  sweep: number;
}

interface LightPillarItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startY: number;
  vy: number;
  baseScaleX: number;
  baseScaleY: number;
}

interface GroundDecalItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  holdDuration: number;
  fadeDuration: number;
  maxAlpha: number;
}

interface FlyingCoinItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  popDuration: number;
  flyDuration: number;
  startX: number;
  startY: number;
  popX: number;
  popY: number;
  ctrlX: number;
  ctrlY: number;
  targetX: number;
  targetY: number;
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

interface CleaveSmearItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  startRot: number;
  endRot: number;
}

interface AfterimageItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startAlpha: number;
}

interface StarfallLanceItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
}

interface PhoenixFlightItem {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  duration: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  trailTimer: number;
  detonated: boolean;
}

const DEPTH_GROUND_DECALS = 10;
const DEPTH_GROUND_ZONES = 12;
const DEPTH_RINGS = 18;
const DEPTH_DEATH_ANIMS = 31;
const DEPTH_AFTERIMAGES = 35;
const DEPTH_SLASH_ARCS = 76;
const DEPTH_CLEAVE_SMEAR = 77;
const DEPTH_LIGHTNING = 78;
const DEPTH_PARTICLES = 80;
const DEPTH_EXPLOSION_ANIMS = 82;
const DEPTH_METEORS = 84;
const DEPTH_FLYING_COINS = 92;
const DEPTH_FLOATING_TEXT = 95;

// Top-left Gold HUD anchor in logical 1280x720 coordinates
const GOLD_HUD_TARGET_X = 76;
const GOLD_HUD_TARGET_Y = 28;

/**
 * Object-pooled VFX manager for smooth 60 FPS rendering on PC and Android.
 * Zero per-frame Phaser GameObject creation during combat, with WebGL ADD
 * lighting on sparks, rings, flashes, slash arcs, and hero/boss cinematics.
 */
export class VfxPool {
  private readonly scene: Phaser.Scene;
  private readonly textPool: FloatingTextItem[] = [];
  private readonly particlePool: ParticleItem[] = [];
  private readonly ringPool: RingItem[] = [];
  private readonly decalPool: GroundDecalItem[] = [];
  private readonly coinPool: FlyingCoinItem[] = [];
  private readonly pillarPool: LightPillarItem[] = [];
  private readonly meteorPool: MeteorDropItem[] = [];
  private readonly explosionPool: ExplosionAnimItem[] = [];
  private readonly deathPool: DeathAnimItem[] = [];
  private readonly cleavePool: CleaveSmearItem[] = [];
  private readonly afterimagePool: AfterimageItem[] = [];
  private readonly starfallPool: StarfallLanceItem[] = [];
  private readonly phoenixPool: PhoenixFlightItem[] = [];
  private readonly activeBolts: LightningBoltItem[] = [];
  private readonly activeSlashes: SlashArcItem[] = [];

  private readonly lightningGraphics: Phaser.GameObjects.Graphics;
  private readonly slashGraphics: Phaser.GameObjects.Graphics;
  private readonly groundZoneGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.groundZoneGraphics = scene.add.graphics().setDepth(DEPTH_GROUND_ZONES);
    this.slashGraphics = scene.add
      .graphics()
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_SLASH_ARCS);
    this.lightningGraphics = scene.add
      .graphics()
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_LIGHTNING);

    // Pre-allocate floating text pool (64 items)
    for (let i = 0; i < 64; i++) {
      const text = scene.add
        .text(0, 0, '', {
          fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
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

    // Pre-allocate particle pool (220 items)
    for (let i = 0; i < 220; i++) {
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

    // Pre-allocate shockwave ring pool (36 items, ADD blend for punchy glow)
    for (let i = 0; i < 36; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.ring')
        .setBlendMode(Phaser.BlendModes.ADD)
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

    // Pre-allocate persistent ground decals (28 items: blast craters & frost patches)
    for (let i = 0; i < 28; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.crater')
        .setDepth(DEPTH_GROUND_DECALS)
        .setVisible(false);
      this.decalPool.push({
        sprite,
        active: false,
        age: 0,
        holdDuration: 3.5,
        fadeDuration: 1.5,
        maxAlpha: 0.7,
      });
    }

    // Pre-allocate flying gold coins (36 items)
    for (let i = 0; i < 36; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.coin')
        .setDepth(DEPTH_FLYING_COINS)
        .setVisible(false);
      this.coinPool.push({
        sprite,
        active: false,
        age: 0,
        popDuration: 0.22,
        flyDuration: 0.55,
        startX: 0,
        startY: 0,
        popX: 0,
        popY: 0,
        ctrlX: 0,
        ctrlY: 0,
        targetX: GOLD_HUD_TARGET_X,
        targetY: GOLD_HUD_TARGET_Y,
      });
    }

    // Pre-allocate ADD light pillars / beams for hero skill cinematics (14 items)
    for (let i = 0; i < 14; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setOrigin(0.5, 0.85)
        .setDepth(DEPTH_PARTICLES + 1)
        .setVisible(false);
      this.pillarPool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.5,
        startY: 0,
        vy: -30,
        baseScaleX: 0.4,
        baseScaleY: 1.6,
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

    // Pre-allocate dramatic Hero sword cleave smears (10 items, ADD blend)
    const cleaveTex = scene.textures.exists('vfx.hero_cleave') ? 'vfx.hero_cleave' : 'vfx.ring';
    for (let i = 0; i < 10; i++) {
      const sprite = scene.add
        .image(0, 0, cleaveTex)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH_CLEAVE_SMEAR)
        .setVisible(false);
      this.cleavePool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.22,
        startScale: 0.45,
        endScale: 0.72,
        startRot: 0,
        endRot: 0,
      });
    }

    // Pre-allocate translucent sprint afterimage ghosts (16 items, ADD blend)
    for (let i = 0; i < 16; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setOrigin(0.5, 0.6)
        .setDepth(DEPTH_AFTERIMAGES)
        .setVisible(false);
      this.afterimagePool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.24,
        startAlpha: 0.45,
      });
    }

    // Pre-allocate Lyra Starfall celestial sky-lances (16 items, ADD blend)
    for (let i = 0; i < 16; i++) {
      const sprite = scene.add
        .image(0, 0, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH_METEORS)
        .setVisible(false);
      this.starfallPool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.26,
        startX: 0,
        startY: 0,
        targetX: 0,
        targetY: 0,
      });
    }

    // Pre-allocate soaring Fire Phoenix sprites for Ignis Phoenix Nova (4 items)
    const phoenixTex = scene.textures.exists('vfx.phoenix') ? 'vfx.phoenix' : 'proj.meteor';
    for (let i = 0; i < 4; i++) {
      const sprite = scene.add
        .image(0, 0, phoenixTex)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH_METEORS + 1)
        .setVisible(false);
      this.phoenixPool.push({
        sprite,
        active: false,
        age: 0,
        duration: 0.44,
        startX: 0,
        startY: 0,
        targetX: 0,
        targetY: 0,
        radius: 135,
        trailTimer: 0,
        detonated: false,
      });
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
      isCrit ? 1.28 : 0.92,
      isCrit,
      0.75,
    );
  }

  public spawnGoldPopup(x: number, y: number, gold: number): void {
    if (gold <= 0) return;
    this.spawnFloatingText(
      x,
      y - 16,
      `+${tStatic('common.goldValue', { gold })}`,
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
      texture?: 'vfx.spark' | 'vfx.circle' | 'vfx.smoke' | 'vfx.soft_glow' | 'vfx.crystal';
      speedMin?: number;
      speedMax?: number;
      scaleStart?: number;
      scaleEnd?: number;
      duration?: number;
      gravity?: number;
      additive?: boolean;
      angleCenter?: number;
      angleSpread?: number;
    },
  ): void {
    const texture = options.texture ?? 'vfx.spark';
    const speedMin = options.speedMin ?? 45;
    const speedMax = options.speedMax ?? 135;
    const scaleStart = options.scaleStart ?? 0.45;
    const scaleEnd = options.scaleEnd ?? 0.05;
    const duration = options.duration ?? 0.42;
    const gravity = options.gravity ?? 80;
    const additive = options.additive ?? texture !== 'vfx.smoke';

    for (let i = 0; i < options.count; i++) {
      const item = this.acquireParticle();
      if (!item) break;

      const angle =
        options.angleCenter !== undefined
          ? options.angleCenter + (Math.random() - 0.5) * (options.angleSpread ?? 0.9)
          : (Math.PI * 2 * i) / options.count + (Math.random() - 0.5) * 0.55;
      const speed = speedMin + Math.random() * (speedMax - speedMin);

      item.active = true;
      item.age = 0;
      item.duration = duration * (0.75 + Math.random() * 0.45);
      item.vx = Math.cos(angle) * speed;
      item.vy = Math.sin(angle) * speed - (gravity > 0 ? 25 : 0);
      item.gravity = gravity;
      item.startScale = scaleStart * (0.8 + Math.random() * 0.4);
      item.endScale = scaleEnd;
      item.startAlpha = additive ? 0.95 : 0.72;
      item.spin = (Math.random() - 0.5) * 8;

      item.sprite
        .setTexture(texture)
        .setBlendMode(additive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL)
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

  /**
   * Persistent scorched blast crater (5s), crystalline frost patch (4s), or bubbling acid pool (3.8s).
   */
  public spawnGroundDecal(
    x: number,
    y: number,
    kind: 'crater' | 'frost' | 'acid',
    radius = 52,
  ): void {
    const item = this.acquireDecal();
    if (!item) return;

    item.active = true;
    item.age = 0;
    item.holdDuration = kind === 'crater' ? 3.4 : kind === 'acid' ? 2.4 : 2.6;
    item.fadeDuration = kind === 'crater' ? 1.6 : 1.4;
    item.maxAlpha = kind === 'crater' ? 0.62 : kind === 'acid' ? 0.64 : 0.56;

    const texKey =
      kind === 'crater'
        ? 'vfx.crater'
        : kind === 'acid'
          ? 'vfx.acid_decal'
          : 'vfx.frost_decal';
    const scale = Math.max(0.55, Math.min(1.85, radius / 44));
    item.sprite
      .setTexture(texKey)
      .setPosition(x, y + 4)
      .setScale(scale)
      .setRotation((Math.random() - 0.5) * 0.7)
      .setAlpha(item.maxAlpha)
      .setVisible(true);
  }

  /**
   * Spawns 1-3 gleaming gold coins that pop outward then swoop along a smooth
   * quadratic Bezier curve to the top-left Gold HUD counter.
   */
  public spawnFlyingGold(x: number, y: number, goldAmount: number): void {
    if (goldAmount <= 0) return;
    const count = goldAmount >= 35 ? 3 : goldAmount >= 15 ? 2 : 1;

    for (let i = 0; i < count; i++) {
      const coin = this.acquireCoin();
      if (!coin) break;

      const spreadAngle = -Math.PI / 2 + (i - (count - 1) / 2) * 0.75 + (Math.random() - 0.5) * 0.3;
      const popDist = 24 + Math.random() * 18;
      const popX = x + Math.cos(spreadAngle) * popDist;
      const popY = y + Math.sin(spreadAngle) * popDist - 10;

      // Bowed control point so coins arc gracefully toward the top-left HUD
      const midX = (popX + GOLD_HUD_TARGET_X) * 0.5;
      const midY = Math.min(popY, GOLD_HUD_TARGET_Y) - 65 - i * 18;

      coin.active = true;
      coin.age = -i * 0.045;
      coin.popDuration = 0.22;
      coin.flyDuration = 0.52 + Math.random() * 0.14;
      coin.startX = x;
      coin.startY = y - 6;
      coin.popX = popX;
      coin.popY = popY;
      coin.ctrlX = midX;
      coin.ctrlY = Math.max(12, midY);
      coin.targetX = GOLD_HUD_TARGET_X;
      coin.targetY = GOLD_HUD_TARGET_Y;

      coin.sprite
        .setPosition(x, y - 6)
        .setScale(0.75)
        .setAlpha(1)
        .setVisible(true);
    }
  }

  /**
   * Draws a glowing additive crescent melee slash arc oriented from `from` to `to`
   * accompanied by crisp metallic clash sparks.
   */
  public spawnMeleeSlash(
    from: Vec2,
    to: Vec2,
    color: number,
    scale = 1,
  ): void {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const cx = from.x + (to.x - from.x) * 0.55;
    const cy = from.y + (to.y - from.y) * 0.55 - 4;

    if (this.activeSlashes.length >= 28) {
      this.activeSlashes.shift();
    }
    this.activeSlashes.push({
      cx,
      cy,
      angle,
      radius: 22 * scale,
      color,
      age: 0,
      duration: 0.19,
      sweep: Math.PI * 0.72,
    });

    this.spawnBurst(cx, cy, {
      count: Math.max(3, Math.round(4 * scale)),
      color,
      texture: 'vfx.spark',
      speedMin: 40,
      speedMax: 115,
      scaleStart: 0.34 * scale,
      scaleEnd: 0.04,
      duration: 0.22,
      gravity: 40,
      additive: true,
      angleCenter: angle,
      angleSpread: 1.5,
    });
  }

  /**
   * Dramatic hero sweeping sword-cleave smear (`vfx.hero_cleave` with ADD blend).
   */
  public spawnHeroCleave(
    x: number,
    y: number,
    angle: number,
    color = 0xfbbf24,
    scale = 0.62,
    flipY = false,
  ): void {
    const hasCleave = this.scene.textures.exists('vfx.hero_cleave');
    const item = this.acquireCleave();
    if (item && hasCleave) {
      item.active = true;
      item.age = 0;
      item.duration = 0.22;
      item.startScale = scale * 0.78;
      item.endScale = scale * 1.18;
      const sweepDir = flipY ? -1 : 1;
      item.startRot = angle - 0.55 * sweepDir;
      item.endRot = angle + 0.55 * sweepDir;

      item.sprite
        .setTexture('vfx.hero_cleave')
        .setPosition(x + Math.cos(angle) * 14, y + Math.sin(angle) * 10 - 6)
        .setTint(color)
        .setFlipY(flipY)
        .setScale(item.startScale)
        .setRotation(item.startRot)
        .setAlpha(0.96)
        .setVisible(true);
    }

    this.spawnBurst(x + Math.cos(angle) * 26, y + Math.sin(angle) * 18 - 4, {
      count: 9,
      color,
      texture: 'vfx.spark',
      speedMin: 60,
      speedMax: 165,
      scaleStart: 0.48,
      scaleEnd: 0.05,
      duration: 0.28,
      gravity: 40,
      additive: true,
      angleCenter: angle,
      angleSpread: 1.4,
    });
  }

  /**
   * Translucent hero sprint afterimage ghost.
   */
  public spawnAfterimageGhost(
    texKey: string,
    x: number,
    y: number,
    flipX: boolean,
    scale: number,
    tint: number,
    rotation = 0,
    depth = DEPTH_AFTERIMAGES,
  ): void {
    if (!this.scene.textures.exists(texKey)) return;
    const item = this.acquireAfterimage();
    if (!item) return;

    item.active = true;
    item.age = 0;
    item.duration = 0.26;
    item.startAlpha = 0.42;

    item.sprite
      .setTexture(texKey)
      .setPosition(x, y)
      .setFlipX(flipX)
      .setScale(scale)
      .setRotation(rotation)
      .setTint(tint)
      .setAlpha(item.startAlpha)
      .setDepth(depth)
      .setVisible(true);
  }

  /**
   * Sir Roland ultimate impact — explosive golden shockwave, cracking ground impact,
   * 4 rising skyward golden light pillars, healing swirl motes, camera punch, callout.
   */
  public spawnHeroBastionSlam(x: number, y: number, radius: number): void {
    this.spawnGroundDecal(x, y, 'crater', Math.min(96, radius * 0.85));
    this.spawnRing(x, y, 0xfbbf24, radius * 1.05, 0.56, 0.98);
    this.spawnRing(x, y, 0xfef9c3, radius * 0.72, 0.4, 0.95);
    this.spawnRing(x, y, 0xf59e0b, radius * 0.42, 0.3, 0.9);

    this.spawnFloatingText(
      x,
      y - 58,
      tStatic('vfx.heroUlt.sir_roland'),
      '#fde047',
      1.35,
      true,
      1.15,
    );

    // 4 rising skyward golden light pillars around impact perimeter
    for (let i = 0; i < 4; i++) {
      const pillar = this.acquirePillar();
      if (!pillar) break;
      const a = (Math.PI * 2 * i) / 4 + Math.PI * 0.25;
      const dist = radius * 0.52;
      pillar.active = true;
      pillar.age = -i * 0.025;
      pillar.duration = 0.58;
      pillar.startY = y + Math.sin(a) * dist * 0.65 + 12;
      pillar.vy = -65;
      pillar.baseScaleX = 0.42;
      pillar.baseScaleY = 2.6;
      pillar.sprite
        .setTint(i % 2 === 0 ? 0xfbbf24 : 0xfef08a)
        .setPosition(x + Math.cos(a) * dist, pillar.startY)
        .setScale(pillar.baseScaleX, pillar.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    // Golden healing swirl motes + shock sparks
    this.spawnBurst(x, y, {
      count: 22,
      color: 0xfde047,
      texture: 'vfx.spark',
      speedMin: 80,
      speedMax: 210,
      scaleStart: 0.62,
      scaleEnd: 0.08,
      duration: 0.52,
      gravity: -30,
      additive: true,
    });
    this.spawnBurst(x, y - 6, {
      count: 10,
      color: 0x4ade80,
      texture: 'vfx.soft_glow',
      speedMin: 24,
      speedMax: 68,
      scaleStart: 0.34,
      scaleEnd: 0.05,
      duration: 0.68,
      gravity: -75,
      additive: true,
    });

    this.scene.cameras.main.shake(220, 0.007);
  }

  /**
   * Lyra ultimate — 5 converging skyward beams launched from Lyra + 6 staggered
   * celestial starlight lances plummeting onto `targetPos` with icy-cyan rune bursts.
   */
  public spawnHeroStarfallVolley(
    heroX: number,
    heroY: number,
    targetX: number,
    targetY: number,
    radius: number,
  ): void {
    // 5 converging cyan-gold starlight beams shooting skyward from Lyra's bow
    for (let i = 0; i < 5; i++) {
      const pillar = this.acquirePillar();
      if (!pillar) break;
      const spreadX = (i - 2) * 10;
      pillar.active = true;
      pillar.age = -i * 0.025;
      pillar.duration = 0.36;
      pillar.startY = heroY - 34;
      pillar.vy = -420;
      pillar.baseScaleX = 0.16;
      pillar.baseScaleY = 1.9;
      pillar.sprite
        .setTint(i % 2 === 0 ? 0x38bdf8 : 0xfef08a)
        .setPosition(heroX + spreadX, pillar.startY)
        .setScale(pillar.baseScaleX, pillar.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    this.spawnRing(targetX, targetY, 0x38bdf8, radius, 0.55, 0.92);
    this.spawnRing(targetX, targetY, 0xc084fc, radius * 0.66, 0.42, 0.88);
    this.spawnFloatingText(
      targetX,
      targetY - 52,
      tStatic('vfx.heroUlt.lyra'),
      '#7dd3fc',
      1.32,
      true,
      1.15,
    );

    // 6 staggered celestial starlight lances plummeting onto targetPos
    for (let i = 0; i < 6; i++) {
      const lance = this.acquireStarfall();
      if (!lance) break;
      const a = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.4;
      const dist = i === 0 ? 0 : radius * (0.28 + Math.random() * 0.48);
      const tx = targetX + Math.cos(a) * dist;
      const ty = targetY + Math.sin(a) * dist * 0.74;

      lance.active = true;
      lance.age = -(0.14 + i * 0.065);
      lance.duration = 0.24;
      lance.targetX = tx;
      lance.targetY = ty;
      lance.startX = tx + (Math.random() - 0.5) * 48;
      lance.startY = ty - 290;

      const angle = Math.atan2(ty - lance.startY, tx - lance.startX);
      const hasArrowTex = this.scene.textures.exists('hero.lyra_arrow_charge');
      lance.sprite
        .setTexture(hasArrowTex ? 'hero.lyra_arrow_charge' : 'vfx.soft_glow')
        .setTint(i % 2 === 0 ? 0x7dd3fc : 0xe0f2fe)
        .setScale(hasArrowTex ? 0.85 : 0.35, hasArrowTex ? 0.72 : 1.9)
        .setRotation(hasArrowTex ? angle : angle - Math.PI / 2)
        .setPosition(lance.startX, lance.startY)
        .setVisible(false);
    }

    this.scene.cameras.main.shake(170, 0.005);
  }

  /**
   * Radiant Hero Level-Up celebration beam + spinning star burst + floating callout.
   */
  public spawnHeroLevelUp(x: number, y: number, level: number, color = 0xfbbf24): void {
    const beam = this.acquirePillar();
    if (beam) {
      beam.active = true;
      beam.age = 0;
      beam.duration = 0.72;
      beam.startY = y + 14;
      beam.vy = -18;
      beam.baseScaleX = 0.88;
      beam.baseScaleY = 4.5;
      beam.sprite
        .setTint(color)
        .setPosition(x, beam.startY)
        .setScale(beam.baseScaleX, beam.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    this.spawnRing(x, y + 6, color, 72, 0.56, 0.98);
    this.spawnRing(x, y + 6, 0xffffff, 48, 0.4, 0.92);
    const levelLabel =
      getCurrentLanguage() === 'vi' ? `LÊN CẤP! Cấp ${level}` : `LEVEL UP! Lv${level}`;
    this.spawnFloatingText(
      x,
      y - 62,
      levelLabel,
      color === 0x38bdf8 ? '#7dd3fc' : '#fde047',
      1.3,
      true,
      1.25,
    );
    this.spawnBurst(x, y - 6, {
      count: 20,
      color,
      texture: 'vfx.spark',
      speedMin: 45,
      speedMax: 145,
      scaleStart: 0.58,
      scaleEnd: 0.06,
      duration: 0.65,
      gravity: -65,
      additive: true,
    });
  }

  /**
   * Radiant skyward resurrection beam when Hero respawns.
   */
  public spawnHeroRespawnBeam(x: number, y: number, heroId: HeroId): void {
    const primary =
      heroId === 'sir_roland' ? 0xfbbf24 : heroId === 'ignis' ? 0xf97316 : 0x38bdf8;
    const accent =
      heroId === 'sir_roland' ? 0xfef9c3 : heroId === 'ignis' ? 0xfde047 : 0x6ee7b7;

    const beam = this.acquirePillar();
    if (beam) {
      beam.active = true;
      beam.age = 0;
      beam.duration = 0.75;
      beam.startY = y + 16;
      beam.vy = -14;
      beam.baseScaleX = 1.0;
      beam.baseScaleY = 4.8;
      beam.sprite
        .setTint(primary)
        .setPosition(x, beam.startY)
        .setScale(beam.baseScaleX, beam.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    this.spawnRing(x, y + 6, primary, 76, 0.55, 0.95);
    this.spawnRing(x, y + 6, accent, 48, 0.42, 0.9);
    this.spawnBurst(x, y, {
      count: 22,
      color: accent,
      texture: 'vfx.spark',
      speedMin: 40,
      speedMax: 135,
      scaleStart: 0.58,
      scaleEnd: 0.05,
      duration: 0.68,
      gravity: -80,
      additive: true,
    });
  }

  /**
   * Ignis Ultimate — blazing Fire Phoenix (`vfx.phoenix` ADD blend) streaking from Ignis
   * across `target` and detonating into a molten crimson-gold Phoenix Nova shockwave!
   */
  public spawnHeroPhoenixNova(from: Vec2, target: Vec2, radius: number): void {
    const item = this.acquirePhoenix();
    const hasPhoenixTex = this.scene.textures.exists('vfx.phoenix');
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    const dist = Math.hypot(dx, dy);

    // Ensure a dramatic minimum swoop distance even if cast close to Ignis
    const startX = dist < 60 ? target.x - 140 : from.x;
    const startY = dist < 60 ? target.y - 75 : from.y - 26;
    const angle = Math.atan2(target.y - startY, target.x - startX);

    if (item) {
      item.active = true;
      item.age = 0;
      item.duration = 0.42;
      item.startX = startX;
      item.startY = startY;
      item.targetX = target.x;
      item.targetY = target.y;
      item.radius = Math.max(95, radius);
      item.trailTimer = 0;
      item.detonated = false;

      const tex = hasPhoenixTex ? 'vfx.phoenix' : 'proj.meteor';
      const baseScale = hasPhoenixTex ? 0.72 : 1.35;
      item.sprite
        .setTexture(tex)
        .setPosition(startX, startY)
        .setRotation(angle)
        .setScale(baseScale)
        .setTint(0xffffff)
        .setAlpha(0.98)
        .setVisible(true);
    }

    this.spawnRing(target.x, target.y, 0xf97316, radius, 0.55, 0.85);
    this.spawnFloatingText(
      target.x,
      target.y - 58,
      tStatic('vfx.heroUlt.ignis'),
      '#fdba74',
      1.38,
      true,
      1.2,
    );
  }

  /**
   * Elemental Tower Synergy visual burst + floating combo callout.
   */
  public spawnSynergyVfx(synergy: ElementalSynergyId, x: number, y: number): void {
    switch (synergy) {
      case 'shatter':
        this.spawnGroundDecal(x, y, 'frost', 62);
        this.spawnRing(x, y, 0x38bdf8, 82, 0.42, 0.96);
        this.spawnRing(x, y, 0xe0f2fe, 52, 0.28, 0.92);
        this.spawnBurst(x, y - 6, {
          count: 14,
          color: 0x7dd3fc,
          texture: 'vfx.crystal',
          speedMin: 75,
          speedMax: 195,
          scaleStart: 0.42,
          scaleEnd: 0.06,
          duration: 0.42,
          gravity: 95,
          additive: true,
        });
        this.spawnFloatingText(x, y - 40, tStatic('vfx.synergy.shatter'), '#7dd3fc', 1.24, true, 0.95);
        this.scene.cameras.main.shake(90, 0.003);
        break;
      case 'superconduct':
        this.spawnRing(x, y, 0x2dd4bf, 78, 0.42, 0.95);
        this.spawnRing(x, y, 0x4ade80, 48, 0.3, 0.9);
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI * 2 * i) / 4 + Math.random() * 0.5;
          this.spawnChainLightning(
            [
              { x, y },
              { x: x + Math.cos(a) * 46, y: y + Math.sin(a) * 34 },
            ],
            0x2dd4bf,
            3.2,
            0.22,
          );
        }
        this.spawnFloatingText(x, y - 40, tStatic('vfx.synergy.superconduct'), '#5eead4', 1.18, true, 0.95);
        break;
      case 'inferno':
        this.spawnGroundDecal(x, y, 'crater', 64);
        this.spawnRing(x, y, 0xef4444, 84, 0.46, 0.96);
        this.spawnRing(x, y, 0xfbbf24, 54, 0.32, 0.92);
        this.spawnBurst(x, y - 4, {
          count: 16,
          color: 0xf97316,
          texture: 'vfx.spark',
          speedMin: 65,
          speedMax: 180,
          scaleStart: 0.56,
          scaleEnd: 0.06,
          duration: 0.45,
          gravity: -40,
          additive: true,
        });
        this.spawnFloatingText(x, y - 42, tStatic('vfx.synergy.inferno'), '#fb923c', 1.26, true, 0.95);
        this.scene.cameras.main.shake(105, 0.0035);
        break;
      case 'holy_rally':
        this.spawnRing(x, y, 0xfde047, 56, 0.48, 0.82);
        this.spawnBurst(x, y, {
          count: 8,
          color: 0xfef08a,
          texture: 'vfx.spark',
          speedMin: 20,
          speedMax: 65,
          scaleStart: 0.36,
          scaleEnd: 0.04,
          duration: 0.5,
          gravity: -55,
          additive: true,
        });
        this.spawnFloatingText(x, y - 34, tStatic('vfx.synergy.holy_rally'), '#fef08a', 1.02, false, 0.9);
        break;
    }
  }

  /**
   * Kill-streak celebration burst + bold bonus gold banner + swooping coins.
   */
  public spawnKillStreakVfx(
    count: number,
    _label: string,
    bonusGold: number,
    x: number,
    y: number,
  ): void {
    this.spawnRing(x, y, 0xfbbf24, 72, 0.52, 0.95);
    this.spawnBurst(x, y - 10, {
      count: 16,
      color: 0xfde047,
      texture: 'vfx.spark',
      speedMin: 55,
      speedMax: 155,
      scaleStart: 0.52,
      scaleEnd: 0.06,
      duration: 0.52,
      gravity: 40,
      additive: true,
    });
    const banner = tStatic(
      count >= 25 ? 'vfx.killStreakRampage' : 'vfx.killStreak',
      { count, gold: bonusGold },
    );
    this.spawnFloatingText(x, y - 48, banner, '#fde047', 1.32, true, 1.35);
    if (bonusGold > 0) {
      this.spawnFlyingGold(x, y, bonusGold);
    }
  }

  /**
   * Charming Kingdom-Rush style speech/upgrade callout above hero or T4 tower.
   */
  public spawnBattleCallout(x: number, y: number, text: string, color = '#fef9c3'): void {
    this.spawnFloatingText(x, y - 54, `"${text}"`, color, 0.96, false, 1.45);
  }

  /**
   * Dramatic visual payoff for all 5 interactive map landmarks.
   */
  public spawnLandmarkVfx(
    kind: MapLandmarkKind,
    origin: Vec2,
    target: Vec2,
    radius: number,
  ): void {
    switch (kind) {
      case 'scout_windmill':
        this.spawnRing(origin.x, origin.y, 0xfbbf24, radius, 0.72, 0.85);
        this.spawnRing(origin.x, origin.y, 0xfef08a, radius * 0.65, 0.52, 0.8);
        this.spawnBurst(origin.x, origin.y - 16, {
          count: 18,
          color: 0xfde047,
          texture: 'vfx.spark',
          speedMin: 60,
          speedMax: 165,
          scaleStart: 0.45,
          scaleEnd: 0.06,
          duration: 0.62,
          gravity: -25,
          additive: true,
        });
        this.spawnFloatingText(origin.x, origin.y - 54, tStatic('vfx.landmark.scout_windmill'), '#fde047', 1.15, true, 1.3);
        break;
      case 'bog_snare':
        this.spawnRing(target.x, target.y, 0x10b981, radius, 0.6, 0.9);
        this.spawnRing(target.x, target.y, 0x6ee7b7, radius * 0.6, 0.44, 0.85);
        this.spawnBurst(target.x, target.y, {
          count: 20,
          color: 0x34d399,
          texture: 'vfx.circle',
          speedMin: 40,
          speedMax: 135,
          scaleStart: 0.42,
          scaleEnd: 0.08,
          duration: 0.65,
          gravity: 50,
          additive: true,
        });
        this.spawnFloatingText(target.x, target.y - 44, tStatic('vfx.landmark.bog_snare'), '#6ee7b7', 1.24, true, 1.15);
        break;
      case 'avalanche':
        this.spawnGroundDecal(target.x, target.y, 'frost', radius);
        this.spawnRing(target.x, target.y, 0x38bdf8, radius, 0.56, 0.95);
        this.spawnRing(target.x, target.y, 0xe0f2fe, radius * 0.7, 0.42, 0.92);
        this.spawnBurst(target.x, target.y - 40, {
          count: 24,
          color: 0xe0f2fe,
          texture: 'vfx.smoke',
          speedMin: 60,
          speedMax: 195,
          scaleStart: 0.75,
          scaleEnd: 1.2,
          duration: 0.68,
          gravity: 160,
          additive: false,
          angleCenter: Math.PI * 0.5,
          angleSpread: 1.1,
        });
        this.spawnBurst(target.x, target.y - 10, {
          count: 14,
          color: 0x7dd3fc,
          texture: 'vfx.crystal',
          speedMin: 70,
          speedMax: 185,
          scaleStart: 0.45,
          scaleEnd: 0.06,
          duration: 0.5,
          gravity: 120,
          additive: true,
        });
        this.spawnFloatingText(target.x, target.y - 48, tStatic('vfx.landmark.avalanche'), '#bae6fd', 1.32, true, 1.2);
        this.scene.cameras.main.shake(240, 0.0065);
        break;
      case 'magma_geyser':
        this.spawnGroundDecal(target.x, target.y, 'crater', radius);
        this.spawnExplosion(target.x, target.y, radius * 0.95);
        for (let i = 0; i < 3; i++) {
          const pillar = this.acquirePillar();
          if (!pillar) break;
          pillar.active = true;
          pillar.age = -i * 0.04;
          pillar.duration = 0.52;
          pillar.startY = target.y + 8;
          pillar.vy = -90;
          pillar.baseScaleX = 0.46;
          pillar.baseScaleY = 2.4;
          pillar.sprite
            .setTint(i === 1 ? 0xfef08a : 0xf97316)
            .setPosition(target.x + (i - 1) * 24, pillar.startY)
            .setScale(pillar.baseScaleX, pillar.baseScaleY)
            .setAlpha(0)
            .setVisible(true);
        }
        this.spawnFloatingText(target.x, target.y - 50, tStatic('vfx.landmark.magma_geyser'), '#fb923c', 1.28, true, 1.15);
        this.scene.cameras.main.shake(200, 0.0055);
        break;
      case 'royal_ballista': {
        // Giant blazing golden piercing bolt streaking across the central lane
        const startX = Math.max(40, origin.x - 420);
        const endX = Math.min(1240, Math.max(target.x, origin.x + 280));
        const laneY = target.y;
        this.spawnChainLightning(
          [
            { x: endX, y: laneY },
            { x: (startX + endX) * 0.5, y: laneY },
            { x: startX, y: laneY },
          ],
          0xfbbf24,
          9,
          0.34,
        );
        for (let i = 0; i < 5; i++) {
          const sx = Phaser.Math.Linear(endX, startX, i / 4);
          this.spawnRing(sx, laneY, 0xfef08a, 46, 0.36, 0.92);
          this.spawnBurst(sx, laneY, {
            count: 6,
            color: 0xfbbf24,
            texture: 'vfx.spark',
            speedMin: 55,
            speedMax: 160,
            scaleStart: 0.48,
            scaleEnd: 0.06,
            duration: 0.35,
            gravity: 0,
            additive: true,
          });
        }
        this.spawnFloatingText(origin.x, origin.y - 54, tStatic('vfx.landmark.royal_ballista'), '#fde047', 1.32, true, 1.2);
        this.scene.cameras.main.shake(220, 0.0065);
        break;
      }
    }
  }

  /**
   * Dramatic hero active skill cinematic (fallback entry point).
   */
  public spawnHeroSkillVfx(
    heroId: HeroId,
    _skillName: string,
    x: number,
    y: number,
    radius: number,
  ): void {
    if (heroId === 'sir_roland') {
      this.spawnHeroBastionSlam(x, y, radius);
    } else if (heroId === 'ignis') {
      this.spawnHeroPhoenixNova({ x: x - 110, y: y - 40 }, { x, y }, radius);
    } else {
      this.spawnHeroStarfallVolley(x, y, x, y, radius);
    }
  }

  /**
   * Dramatic Boss Warlord ability cinematic (`war_cry`, `tower_stun`, `summon`).
   */
  public spawnBossAbilityVfx(
    ability: 'war_cry' | 'tower_stun' | 'summon',
    x: number,
    y: number,
    radius: number,
  ): void {
    const label = tStatic(`vfx.boss.${ability}`);
    const ringColor = ability === 'tower_stun' ? 0xfacc15 : 0xef4444;

    this.spawnRing(x, y, 0xef4444, Math.max(95, radius), 0.58, 0.95);
    this.spawnRing(x, y, ringColor, Math.max(65, radius * 0.65), 0.44, 0.9);
    this.spawnFloatingText(x, y - 56, label, '#fca5a5', 1.32, true, 1.15);

    this.spawnBurst(x, y, {
      count: 20,
      color: ringColor,
      texture: 'vfx.spark',
      speedMin: 80,
      speedMax: 210,
      scaleStart: 0.6,
      scaleEnd: 0.1,
      duration: 0.52,
      gravity: 0,
      additive: true,
    });

    this.scene.cameras.main.shake(220, 0.006);
  }

  /**
   * Directional muzzle flash + smoke / elemental flare positioned at exact muzzle tip.
   */
  public spawnMuzzleFlash(
    x: number,
    y: number,
    angle: number,
    kind: 'artillery' | 'archer' | 'mage' | 'frost' | 'tesla' | 'alchemist' | 'sun',
  ): void {
    if (kind === 'artillery') {
      this.spawnRing(x, y, 0xfb923c, 28, 0.22, 0.94);
      this.spawnBurst(x, y, {
        count: 8,
        color: 0xfef08a,
        texture: 'vfx.spark',
        speedMin: 60,
        speedMax: 165,
        scaleStart: 0.48,
        scaleEnd: 0.05,
        duration: 0.22,
        gravity: 0,
        additive: true,
        angleCenter: angle,
        angleSpread: 0.65,
      });
      this.spawnBurst(x, y, {
        count: 7,
        color: 0x78716c,
        texture: 'vfx.smoke',
        speedMin: 28,
        speedMax: 95,
        scaleStart: 0.48,
        scaleEnd: 1.05,
        duration: 0.44,
        gravity: -28,
        additive: false,
        angleCenter: angle,
        angleSpread: 0.8,
      });
    } else if (kind === 'tesla') {
      this.spawnRing(x, y, 0x38bdf8, 40, 0.24, 0.96);
      this.spawnBurst(x, y, {
        count: 8,
        color: 0x7dd3fc,
        texture: 'vfx.spark',
        speedMin: 38,
        speedMax: 115,
        scaleStart: 0.44,
        duration: 0.24,
        gravity: 0,
        additive: true,
      });
    } else if (kind === 'alchemist') {
      this.spawnRing(x, y, 0x4ade80, 26, 0.24, 0.88);
      this.spawnBurst(x, y, {
        count: 6,
        color: 0x86efac,
        texture: 'vfx.circle',
        speedMin: 24,
        speedMax: 78,
        scaleStart: 0.28,
        scaleEnd: 0.04,
        duration: 0.3,
        gravity: 35,
        additive: true,
        angleCenter: angle,
        angleSpread: 0.85,
      });
    } else if (kind === 'sun') {
      this.spawnRing(x, y, 0xfef08a, 34, 0.24, 0.96);
      this.spawnBurst(x, y, {
        count: 8,
        color: 0xfde047,
        texture: 'vfx.spark',
        speedMin: 34,
        speedMax: 105,
        scaleStart: 0.44,
        scaleEnd: 0.05,
        duration: 0.26,
        gravity: 0,
        additive: true,
      });
    } else if (kind === 'mage' || kind === 'frost') {
      const color = kind === 'frost' ? 0x38bdf8 : 0xc084fc;
      this.spawnRing(x, y, color, 28, 0.24, 0.9);
      this.spawnBurst(x, y, {
        count: 6,
        color,
        texture: 'vfx.spark',
        speedMin: 28,
        speedMax: 85,
        scaleStart: 0.38,
        duration: 0.26,
        gravity: -15,
        additive: true,
      });
    } else {
      // Archer crisp bowstring glint
      this.spawnBurst(x, y, {
        count: 3,
        color: 0xfef08a,
        texture: 'vfx.spark',
        speedMin: 30,
        speedMax: 78,
        scaleStart: 0.28,
        duration: 0.16,
        gravity: 0,
        additive: true,
        angleCenter: angle,
        angleSpread: 0.55,
      });
    }
  }

  /**
   * Plague Alchemist emerald acid pool splash (or Wildfire amber-green burst).
   */
  public spawnAcidSplash(x: number, y: number, radius = 56, isWildfire = false): void {
    this.spawnGroundDecal(x, y, 'acid', radius);
    this.spawnRing(x, y, isWildfire ? 0xf97316 : 0x22c55e, radius, 0.36, 0.9);
    this.spawnRing(x, y, 0xbef264, radius * 0.62, 0.24, 0.85);
    this.spawnBurst(x, y, {
      count: 10,
      color: 0x4ade80,
      texture: 'vfx.circle',
      speedMin: 35,
      speedMax: 120,
      scaleStart: 0.32,
      scaleEnd: 0.06,
      duration: 0.4,
      gravity: 95,
      additive: true,
    });
    if (isWildfire) {
      this.spawnBurst(x, y, {
        count: 8,
        color: 0xf97316,
        texture: 'vfx.spark',
        speedMin: 45,
        speedMax: 135,
        scaleStart: 0.45,
        scaleEnd: 0.06,
        duration: 0.38,
        gravity: -30,
        additive: true,
      });
    }
  }

  /**
   * Sun Sanctum brilliant white-gold starburst impact.
   */
  public spawnSunImpact(x: number, y: number, radius = 48): void {
    this.spawnRing(x, y, 0xfbbf24, radius, 0.32, 0.94);
    this.spawnRing(x, y, 0xfef9c3, radius * 0.58, 0.22, 0.96);
    this.spawnBurst(x, y, {
      count: 9,
      color: 0xfef08a,
      texture: 'vfx.spark',
      speedMin: 40,
      speedMax: 130,
      scaleStart: 0.46,
      scaleEnd: 0.05,
      duration: 0.3,
      gravity: -15,
      additive: true,
    });
  }

  /**
   * Frost Spire icy sapphire impact ring + crystal burst.
   */
  public spawnFrostImpact(x: number, y: number, radius = 48): void {
    this.spawnGroundDecal(x, y, 'frost', radius);
    this.spawnRing(x, y, 0x38bdf8, radius, 0.34, 0.9);
    this.spawnBurst(x, y, {
      count: 8,
      color: 0xbae6fd,
      texture: 'vfx.crystal',
      speedMin: 35,
      speedMax: 115,
      scaleStart: 0.32,
      scaleEnd: 0.05,
      duration: 0.32,
      gravity: 65,
      additive: true,
    });
  }

  /**
   * Radiant skyward golden pillar of light + rising rune sparks when upgrading a tower.
   */
  public spawnUpgradeBeam(x: number, y: number): void {
    // Central radiant golden beam descending onto the tower
    const coreBeam = this.acquirePillar();
    if (coreBeam) {
      coreBeam.active = true;
      coreBeam.age = 0;
      coreBeam.duration = 0.62;
      coreBeam.startY = y + 18;
      coreBeam.vy = -12;
      coreBeam.baseScaleX = 0.92;
      coreBeam.baseScaleY = 4.2;
      coreBeam.sprite
        .setTint(0xfbbf24)
        .setPosition(x, coreBeam.startY)
        .setScale(coreBeam.baseScaleX, coreBeam.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    const innerBeam = this.acquirePillar();
    if (innerBeam) {
      innerBeam.active = true;
      innerBeam.age = 0;
      innerBeam.duration = 0.48;
      innerBeam.startY = y + 16;
      innerBeam.vy = -16;
      innerBeam.baseScaleX = 0.42;
      innerBeam.baseScaleY = 4.6;
      innerBeam.sprite
        .setTint(0xfef9c3)
        .setPosition(x, innerBeam.startY)
        .setScale(innerBeam.baseScaleX, innerBeam.baseScaleY)
        .setAlpha(0)
        .setVisible(true);
    }

    this.spawnRing(x, y + 6, 0xfbbf24, 66, 0.52, 0.95);
    this.spawnRing(x, y + 6, 0xfef08a, 44, 0.36, 0.9);
    this.spawnBurst(x, y + 6, {
      count: 18,
      color: 0xfde047,
      texture: 'vfx.spark',
      speedMin: 35,
      speedMax: 115,
      scaleStart: 0.55,
      scaleEnd: 0.05,
      duration: 0.62,
      gravity: -85,
      additive: true,
    });
  }

  /**
   * Subtle running/heavy footstep dust puffs for fast wolves, golems, and bosses.
   */
  public spawnFootstepDust(x: number, y: number, heavy: boolean): void {
    this.spawnBurst(x, y + 12, {
      count: heavy ? 4 : 2,
      color: heavy ? 0xa8a29e : 0xd6d3d1,
      texture: 'vfx.smoke',
      speedMin: heavy ? 18 : 10,
      speedMax: heavy ? 48 : 28,
      scaleStart: heavy ? 0.42 : 0.25,
      scaleEnd: heavy ? 0.78 : 0.48,
      duration: heavy ? 0.42 : 0.3,
      gravity: -14,
      additive: false,
    });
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
      additive: isUpgrade,
    });
  }

  public spawnSellBurst(x: number, y: number, refund: number): void {
    this.spawnGoldPopup(x, y - 10, refund);
    this.spawnFlyingGold(x, y, refund);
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
      additive: true,
    });
  }

  public spawnKillCoinBurst(x: number, y: number, gold: number): void {
    this.spawnGoldPopup(x, y, gold);
    this.spawnFlyingGold(x, y, gold);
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
      additive: true,
    });
  }

  public spawnExplosion(x: number, y: number, radius = 64): void {
    const explodeAnim = unitAnimKey('vfx.explosion_sheet', 'explode');
    const explodeTex = sheetTextureKey('vfx.explosion_sheet');

    // Leave persistent scorched crater decal on the battlefield
    this.spawnGroundDecal(x, y, 'crater', radius * 0.9);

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

    this.spawnRing(x, y, 0xf97316, radius, 0.36, 0.92);
    this.spawnRing(x, y, 0xfef08a, radius * 0.65, 0.25, 0.88);
    this.spawnBurst(x, y, {
      count: 11,
      color: 0xf97316,
      texture: 'vfx.spark',
      speedMin: 60,
      speedMax: 170,
      scaleStart: 0.55,
      scaleEnd: 0.08,
      duration: 0.4,
      gravity: 40,
      additive: true,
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
      additive: false,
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
    this.spawnRing(x, y, 0xfbbf24, radius * 0.7, 0.45, 0.85);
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
      additive: true,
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
      additive: true,
    });
  }

  public spawnMeteorVolley(x: number, y: number, radius: number): void {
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
      drop.age = -idx * 0.11;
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

  public spawnChainLightning(points: Vec2[], color = 0x38bdf8, width = 4, duration = 0.2): void {
    if (points.length < 2) return;
    if (this.activeBolts.length >= 28) {
      this.activeBolts.shift();
    }
    this.activeBolts.push({
      points: points.map((p) => ({ x: p.x, y: p.y })),
      age: 0,
      duration,
      color,
      width,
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

    // Update persistent ground decals
    for (const item of this.decalPool) {
      if (!item.active) continue;
      item.age += dt;
      const total = item.holdDuration + item.fadeDuration;
      if (item.age >= total) {
        item.active = false;
        item.sprite.setVisible(false);
        continue;
      }
      if (item.age > item.holdDuration) {
        const fadeT = (item.age - item.holdDuration) / item.fadeDuration;
        item.sprite.setAlpha(item.maxAlpha * (1 - fadeT));
      }
    }

    // Update flying gold coins swooping to HUD
    for (const coin of this.coinPool) {
      if (!coin.active) continue;
      coin.age += dt;
      if (coin.age < 0) continue;

      const total = coin.popDuration + coin.flyDuration;
      if (coin.age >= total) {
        coin.active = false;
        coin.sprite.setVisible(false);
        // Subtle golden arrival sparkle at HUD counter
        this.spawnBurst(coin.targetX, coin.targetY, {
          count: 3,
          color: 0xfef08a,
          texture: 'vfx.spark',
          speedMin: 20,
          speedMax: 55,
          scaleStart: 0.3,
          scaleEnd: 0.04,
          duration: 0.2,
          gravity: 0,
          additive: true,
        });
        continue;
      }

      if (coin.age <= coin.popDuration) {
        const t = coin.age / coin.popDuration;
        const ease = 1 - Math.pow(1 - t, 2);
        const cx = Phaser.Math.Linear(coin.startX, coin.popX, ease);
        const cy = Phaser.Math.Linear(coin.startY, coin.popY, ease) - Math.sin(t * Math.PI) * 14;
        coin.sprite
          .setPosition(cx, cy)
          .setScale(0.75 + Math.sin(t * Math.PI) * 0.25)
          .setAlpha(1);
      } else {
        const u = (coin.age - coin.popDuration) / coin.flyDuration;
        const ease = u * u * (3 - 2 * u); // smoothstep acceleration into HUD
        const omt = 1 - ease;
        const bx = omt * omt * coin.popX + 2 * omt * ease * coin.ctrlX + ease * ease * coin.targetX;
        const by = omt * omt * coin.popY + 2 * omt * ease * coin.ctrlY + ease * ease * coin.targetY;
        coin.sprite
          .setPosition(bx, by)
          .setScale(Phaser.Math.Linear(0.85, 0.52, ease))
          .setRotation(ease * Math.PI * 2.5);
      }
    }

    // Update hero skill light pillars
    for (const pillar of this.pillarPool) {
      if (!pillar.active) continue;
      pillar.age += dt;
      if (pillar.age < 0) continue;
      if (pillar.age >= pillar.duration) {
        pillar.active = false;
        pillar.sprite.setVisible(false);
        continue;
      }
      const t = pillar.age / pillar.duration;
      const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      pillar.sprite.y = pillar.startY + pillar.vy * pillar.age;
      pillar.sprite.setAlpha(Math.max(0, alpha * 0.85));
      pillar.sprite.setScale(pillar.baseScaleX * (1 + t * 0.4), pillar.baseScaleY * (1 - t * 0.2));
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
          additive: true,
        });
      }
    }

    // Update hero sword cleave smears
    for (const item of this.cleavePool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.sprite.setVisible(false);
        continue;
      }
      const t = item.age / item.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      item.sprite
        .setScale(Phaser.Math.Linear(item.startScale, item.endScale, ease))
        .setRotation(Phaser.Math.Linear(item.startRot, item.endRot, ease))
        .setAlpha(Math.max(0, 1 - t * t));
    }

    // Update hero sprint afterimages
    for (const item of this.afterimagePool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.sprite.setVisible(false);
        continue;
      }
      const t = item.age / item.duration;
      item.sprite.setAlpha(item.startAlpha * (1 - t));
    }

    // Update Lyra Starfall celestial lances
    for (const lance of this.starfallPool) {
      if (!lance.active) continue;
      lance.age += dt;
      if (lance.age < 0) continue;
      if (lance.age >= lance.duration) {
        lance.active = false;
        lance.sprite.setVisible(false);
        this.spawnGroundDecal(lance.targetX, lance.targetY, 'frost', 40);
        this.spawnRing(lance.targetX, lance.targetY, 0x38bdf8, 46, 0.34, 0.92);
        this.spawnBurst(lance.targetX, lance.targetY, {
          count: 8,
          color: 0x7dd3fc,
          texture: 'vfx.spark',
          speedMin: 45,
          speedMax: 135,
          scaleStart: 0.44,
          scaleEnd: 0.05,
          duration: 0.34,
          gravity: 20,
          additive: true,
        });
        continue;
      }
      const t = lance.age / lance.duration;
      const ease = t * t;
      lance.sprite
        .setVisible(true)
        .setPosition(
          Phaser.Math.Linear(lance.startX, lance.targetX, ease),
          Phaser.Math.Linear(lance.startY, lance.targetY, ease),
        )
        .setAlpha(0.75 + 0.25 * ease);
    }

    // Update soaring Fire Phoenixes (Ignis Phoenix Nova)
    for (const ph of this.phoenixPool) {
      if (!ph.active) continue;
      ph.age += dt;
      const t = ph.age / ph.duration;

      if (t >= 0.78 && !ph.detonated) {
        ph.detonated = true;
        this.spawnExplosion(ph.targetX, ph.targetY, ph.radius * 0.95);
        this.spawnRing(ph.targetX, ph.targetY, 0xef4444, ph.radius * 1.1, 0.58, 0.96);
        this.spawnRing(ph.targetX, ph.targetY, 0xfef08a, ph.radius * 0.72, 0.42, 0.94);
        this.spawnBurst(ph.targetX, ph.targetY, {
          count: 22,
          color: 0xf97316,
          texture: 'vfx.spark',
          speedMin: 75,
          speedMax: 220,
          scaleStart: 0.62,
          scaleEnd: 0.08,
          duration: 0.54,
          gravity: -35,
          additive: true,
        });
        this.scene.cameras.main.shake(220, 0.007);
      }

      if (t >= 1.15) {
        ph.active = false;
        ph.sprite.setVisible(false);
        continue;
      }

      const ease = Math.min(1.15, t);
      const px = Phaser.Math.Linear(ph.startX, ph.targetX, ease);
      const py =
        Phaser.Math.Linear(ph.startY, ph.targetY, ease) -
        Math.sin(Math.min(1, t) * Math.PI) * 32;
      const hasTex = this.scene.textures.exists('vfx.phoenix');
      const baseScale = hasTex ? 0.74 : 1.35;
      const flap = 1 + Math.sin(ph.age * 28) * 0.22;
      const alpha = t > 0.82 ? Math.max(0, 1 - (t - 0.82) / 0.33) : 1;

      ph.sprite
        .setPosition(px, py)
        .setScale(baseScale * (0.9 + 0.35 * Math.min(1, t)), baseScale * flap)
        .setAlpha(alpha);

      ph.trailTimer += dt;
      if (ph.trailTimer >= 0.024 && t < 0.92) {
        ph.trailTimer = 0;
        this.spawnBurst(px, py, {
          count: 2,
          color: Math.random() < 0.5 ? 0xf97316 : 0xfef08a,
          texture: 'vfx.spark',
          speedMin: 18,
          speedMax: 58,
          scaleStart: 0.46,
          scaleEnd: 0.05,
          duration: 0.3,
          gravity: -28,
          additive: true,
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

    // Update crescent melee slash arcs
    this.slashGraphics.clear();
    for (let i = this.activeSlashes.length - 1; i >= 0; i--) {
      const slash = this.activeSlashes[i];
      if (!slash) continue;
      slash.age += dt;
      if (slash.age >= slash.duration) {
        this.activeSlashes.splice(i, 1);
        continue;
      }
      const t = slash.age / slash.duration;
      const alpha = 1 - t * t;
      const r = slash.radius * (0.78 + t * 0.42);
      const startA = slash.angle - slash.sweep * 0.5;
      const endA = slash.angle + slash.sweep * 0.5;

      // Outer glowing crescent
      this.slashGraphics.lineStyle(6.5 * (1 - t * 0.45), slash.color, alpha * 0.72);
      this.slashGraphics.beginPath();
      this.slashGraphics.arc(slash.cx, slash.cy, r, startA, endA, false);
      this.slashGraphics.strokePath();

      // Inner bright white edge
      this.slashGraphics.lineStyle(2.5 * (1 - t * 0.4), 0xffffff, alpha);
      this.slashGraphics.beginPath();
      this.slashGraphics.arc(slash.cx, slash.cy, r + 1.5, startA + 0.14, endA - 0.14, false);
      this.slashGraphics.strokePath();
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
    this.slashGraphics.destroy();
    this.lightningGraphics.destroy();
    for (const item of this.textPool) item.text.destroy();
    for (const item of this.particlePool) item.sprite.destroy();
    for (const item of this.ringPool) item.sprite.destroy();
    for (const item of this.decalPool) item.sprite.destroy();
    for (const item of this.coinPool) item.sprite.destroy();
    for (const item of this.pillarPool) item.sprite.destroy();
    for (const item of this.meteorPool) item.sprite.destroy();
    for (const item of this.explosionPool) item.sprite.destroy();
    for (const item of this.deathPool) item.sprite.destroy();
    for (const item of this.cleavePool) item.sprite.destroy();
    for (const item of this.afterimagePool) item.sprite.destroy();
    for (const item of this.starfallPool) item.sprite.destroy();
    for (const item of this.phoenixPool) item.sprite.destroy();
    this.textPool.length = 0;
    this.particlePool.length = 0;
    this.ringPool.length = 0;
    this.decalPool.length = 0;
    this.coinPool.length = 0;
    this.pillarPool.length = 0;
    this.meteorPool.length = 0;
    this.explosionPool.length = 0;
    this.deathPool.length = 0;
    this.cleavePool.length = 0;
    this.afterimagePool.length = 0;
    this.starfallPool.length = 0;
    this.phoenixPool.length = 0;
    this.activeBolts.length = 0;
    this.activeSlashes.length = 0;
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
      const steps = Math.max(3, Math.min(8, Math.floor(dist / 22)));
      const nx = dist > 0.001 ? -(b.y - a.y) / dist : 0;
      const ny = dist > 0.001 ? (b.x - a.x) / dist : 0;
      const jitterMag = Math.min(18, Math.max(6, dist * 0.22));

      const jagged: Vec2[] = [a];
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        const jitter = (Math.random() - 0.5) * jitterMag;
        jagged.push({
          x: a.x + (b.x - a.x) * f + nx * jitter,
          y: a.y + (b.y - a.y) * f + ny * jitter,
        });
      }
      jagged.push(b);

      // Outer electric glow
      this.lightningGraphics.lineStyle(width + 4, color, alpha * 0.42);
      this.strokeChain(jagged);
      // Mid bright cyan
      this.lightningGraphics.lineStyle(width, color, alpha * 0.92);
      this.strokeChain(jagged);
      // Inner white core
      this.lightningGraphics.lineStyle(Math.max(1.4, width * 0.4), 0xffffff, alpha);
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

  private acquireDecal(): GroundDecalItem | null {
    for (const item of this.decalPool) {
      if (!item.active) return item;
    }
    let oldest = this.decalPool[0] ?? null;
    for (const item of this.decalPool) {
      if (oldest && item.age > oldest.age) oldest = item;
    }
    return oldest;
  }

  private acquireCoin(): FlyingCoinItem | null {
    for (const item of this.coinPool) {
      if (!item.active) return item;
    }
    return null;
  }

  private acquirePillar(): LightPillarItem | null {
    for (const item of this.pillarPool) {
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

  private acquireCleave(): CleaveSmearItem | null {
    for (const item of this.cleavePool) {
      if (!item.active) return item;
    }
    return this.cleavePool[0] ?? null;
  }

  private acquireAfterimage(): AfterimageItem | null {
    for (const item of this.afterimagePool) {
      if (!item.active) return item;
    }
    let oldest = this.afterimagePool[0] ?? null;
    for (const item of this.afterimagePool) {
      if (oldest && item.age > oldest.age) oldest = item;
    }
    return oldest;
  }

  private acquireStarfall(): StarfallLanceItem | null {
    for (const item of this.starfallPool) {
      if (!item.active) return item;
    }
    return this.starfallPool[0] ?? null;
  }

  private acquirePhoenix(): PhoenixFlightItem | null {
    for (const item of this.phoenixPool) {
      if (!item.active) return item;
    }
    return this.phoenixPool[0] ?? null;
  }
}
