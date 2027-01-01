import Phaser from 'phaser';
import type {
  BuildSlot,
  EnemyId,
  HeroId,
  LandmarkSnapshot,
  Vec2,
} from '@kingdom-bastion/shared';
import type {
  RenderAlly,
  RenderEnemy,
  RenderHero,
  RenderProjectile,
  RenderTower,
} from '../../engine';
import { getLandmarkText, tStatic } from '../../../i18n';
import { sheetTextureKey, unitAnimKey } from '../types';
import type { VfxPool } from '../vfx/VfxPool';

const DEPTH_SLOTS = 14;
const DEPTH_RALLY = 19;
const DEPTH_SHADOWS = 22;
const DEPTH_TOWERS_BASE = 28;
const DEPTH_UNITS_BASE = 32;
const DEPTH_PROJECTILE_TRAILS = 70;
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
    // 128x128 hand-painted regional enemies & single-frame fallbacks
    switch (enemyId) {
      case 'boss_warlord':
        return 0.68;
      case 'ember_brute':
        return 0.72;
      case 'void_drake':
        return 0.7;
      case 'frost_yeti':
        return 0.68;
      case 'forest_troll':
        return 0.64;
      case 'obsidian_knight':
      case 'plague_toad':
        return 0.6;
      case 'ice_banshee':
        return 0.56;
      case 'bog_stalker':
      case 'magma_hound':
        return 0.54;
      case 'goblin_sapper':
        return 0.48;
      default:
        return isBoss ? 0.68 : 0.56;
    }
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

function getTowerBaseScale(scene: Phaser.Scene, texKey: string, tier: number): number {
  const tex = scene.textures.exists(texKey) ? scene.textures.get(texKey) : null;
  const sourceWidth = tex?.getSourceImage()?.width ?? 192;
  // Calibrated for 192x192 painted towers (and fallback sizes): lush 94..112px height progression
  const targetPx = tier >= 4 ? 112 : tier === 3 ? 105 : tier === 2 ? 99 : 94;
  return targetPx / Math.max(64, sourceWidth);
}

function resolveTowerBaseKey(scene: Phaser.Scene, towerId: string): string {
  const openBaseKey = `tower.${towerId}_base`;
  if (scene.textures.exists(openBaseKey)) {
    return openBaseKey;
  }
  return `tower.${towerId}`;
}

function getTowerElementTint(towerId: string, baseType: RenderTower['baseType']): number {
  switch (towerId) {
    case 'archer_4a':
      return 0xfbbf24;
    case 'archer_4b':
      return 0x22c55e;
    case 'barracks_4a':
      return 0xfde047;
    case 'barracks_4b':
      return 0xc026d3;
    case 'mage_4a':
      return 0xa855f7;
    case 'mage_4b':
    case 'frost_4a':
    case 'frost_4b':
      return 0x38bdf8;
    case 'artillery_4a':
    case 'alchemist_4b':
      return 0xf97316;
    case 'artillery_4b':
    case 'tesla_4a':
    case 'tesla_4b':
      return 0x38bdf8;
    case 'alchemist_4a':
      return 0x22c55e;
    case 'sun_4a':
    case 'sun_4b':
      return 0xfde047;
    default:
      switch (baseType) {
        case 'mage':
          return 0xc084fc;
        case 'frost':
        case 'tesla':
          return 0x38bdf8;
        case 'alchemist':
          return 0x22c55e;
        case 'sun':
          return 0xfde047;
        case 'artillery':
          return 0xf97316;
        case 'barracks':
          return 0x60a5fa;
        default:
          return 0x4ade80;
      }
  }
}

interface TurretMountSpec {
  turretKey: string;
  offsetY: number;
  targetSizePx: number;
  barrelLength: number;
  hasDragonJawGlow?: boolean;
}

function getTurretSpec(towerId: string): TurretMountSpec | null {
  switch (towerId) {
    case 'artillery_1':
      // Open timber/stone deck pivot y ≈ 0.51 of 94px sprite (top at y - 60) -> y - 12
      return { turretKey: 'turret.cannon_1', offsetY: -12, targetSizePx: 54, barrelLength: 21 };
    case 'artillery_2':
      // Steel/brass turntable pivot y ≈ 0.46 of 99px sprite (top at y - 63) -> y - 18
      return { turretKey: 'turret.cannon_2', offsetY: -18, targetSizePx: 60, barrelLength: 24 };
    case 'artillery_3':
      // Geared bronze turret ring pivot y ≈ 0.33 of 105px sprite (top at y - 67) -> y - 33
      return { turretKey: 'turret.cannon_2', offsetY: -33, targetSizePx: 66, barrelLength: 26 };
    case 'artillery_4a':
      // Molten magma hearth pit pivot y ≈ 0.45 of 112px sprite (top at y - 72) -> y - 22
      return {
        turretKey: 'turret.dragon_mortar',
        offsetY: -22,
        targetSizePx: 72,
        barrelLength: 28,
        hasDragonJawGlow: true,
      };
    case 'archer_4a':
      // Marble battlements gilded ballista ring pivot y ≈ 0.23 of 112px sprite -> y - 46
      return { turretKey: 'turret.ballista', offsetY: -46, targetSizePx: 62, barrelLength: 24 };
    default:
      return null;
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
  private readonly baseScale: number;

  constructor(scene: Phaser.Scene, slots: ReadonlyArray<BuildSlot>) {
    const tex = scene.textures.exists('tower.slot') ? scene.textures.get('tower.slot') : null;
    const srcW = tex?.getSourceImage()?.width ?? 128;
    this.baseScale = 86 / Math.max(64, srcW);

    for (const slot of slots) {
      const sprite = scene.add
        .image(slot.x, slot.y, 'tower.slot')
        .setScale(this.baseScale)
        .setDepth(DEPTH_SLOTS);

      const ring = scene.add
        .image(slot.x, slot.y + 4, 'vfx.ring')
        .setBlendMode(Phaser.BlendModes.ADD)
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
        vis.sprite.setScale(this.baseScale * 1.09);
        vis.ring
          .setTint(0xfef08a)
          .setAlpha(0.75 + 0.2 * pulse)
          .setScale(1.3 + 0.08 * pulse, 0.8 + 0.05 * pulse);
      } else if (isHovered) {
        vis.sprite.setScale(this.baseScale * 1.05);
        vis.ring
          .setTint(0xfde047)
          .setAlpha(0.55 + 0.15 * pulse)
          .setScale(1.24, 0.76);
      } else {
        vis.sprite.setScale(this.baseScale);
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
// ANIMATED MODULAR MEDIEVAL FANTASY TOWERS
// ============================================================================

interface TowerVisual {
  instanceId: string;
  currentTowerId: string;
  baseType: RenderTower['baseType'];
  x: number;
  y: number;
  shadow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  baseSealContainer?: Phaser.GameObjects.Container;
  baseSealSprite?: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  stunRing: Phaser.GameObjects.Image;
  rallyFlag: Phaser.GameObjects.Image;
  // Rotating 3/4 aiming turret (artillery_1..3, artillery_4a, archer_4a)
  turretSprite?: Phaser.GameObjects.Image;
  turretJawGlow?: Phaser.GameObjects.Image;
  turretSpec: TurretMountSpec | null;
  // Hand-painted medieval archer crew (1 for T1-T2, 2 for T3 & Venom Ranger)
  archerCrew: Phaser.GameObjects.Image[];
  archerShootTimers: number[];
  nextShooterIdx: number;
  // Mage spire floating crystal / T4 tilted rune ring + orbiting wisps
  crystalSprite?: Phaser.GameObjects.Image;
  crystalHalo?: Phaser.GameObjects.Image;
  apexSealContainer?: Phaser.GameObjects.Container;
  apexSealSprite?: Phaser.GameObjects.Image;
  moteA?: Phaser.GameObjects.Image;
  moteB?: Phaser.GameObjects.Image;
  // Flickering medieval wall lanterns / gate torches / doorway glow
  lanternGlows: Phaser.GameObjects.Image[];
  doorGlow?: Phaser.GameObjects.Image;
  // Dynamic animation state
  aimAngle: number;
  popTimer: number;
  recoilTimer: number;
  turretKickTimer: number;
  flareTimer: number;
  ambientVfxTimer: number;
  phaseOffset: number;
}

const POP_DURATION = 0.32;
const TURRET_KICK_DURATION = 0.24;

export class TowerViewManager {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;
  private readonly visuals = new Map<string, TowerVisual>();
  private readonly rallyLineGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;
    this.rallyLineGraphics = scene.add.graphics().setDepth(DEPTH_RALLY);
  }

  public triggerAttack(towerInstanceId: string, angle?: number): void {
    const vis = this.visuals.get(towerInstanceId);
    if (!vis) return;

    if (angle !== undefined && Number.isFinite(angle)) {
      vis.aimAngle = angle;
    }

    vis.recoilTimer = vis.baseType === 'artillery' ? 0.2 : 0.14;
    vis.flareTimer = 0.26;

    if (vis.turretSprite) {
      vis.turretKickTimer = TURRET_KICK_DURATION;
    }

    // Trigger stylized painted bowman draw/release animation
    if (vis.archerCrew.length > 0) {
      const idx = vis.nextShooterIdx % vis.archerCrew.length;
      vis.nextShooterIdx = (idx + 1) % vis.archerCrew.length;
      vis.archerShootTimers[idx] = 0.24;
    }
  }

  public triggerUpgrade(towerInstanceId: string): void {
    const vis = this.visuals.get(towerInstanceId);
    if (vis) {
      vis.popTimer = POP_DURATION;
      vis.flareTimer = 0.35;
    }
  }

  /**
   * Computes exact world-space muzzle tip for spawning barrel flashes, smoke, and magic flares.
   */
  public getMuzzleWorldPos(
    towerInstanceId: string,
    fallback: Vec2,
    angle: number,
  ): Vec2 {
    const vis = this.visuals.get(towerInstanceId);
    if (!vis) {
      return { x: fallback.x, y: fallback.y - 24 };
    }

    if (vis.turretSpec && vis.turretSprite) {
      const len = vis.turretSpec.barrelLength;
      return {
        x: vis.x + Math.cos(angle) * len,
        y: vis.y + vis.turretSpec.offsetY + Math.sin(angle) * len * 0.72,
      };
    }

    if (vis.currentTowerId === 'artillery_4b' || vis.baseType === 'tesla') {
      return { x: vis.x, y: vis.y - 46 };
    }

    if (vis.baseType === 'sun') {
      return { x: vis.x, y: vis.y - 48 };
    }

    if (vis.baseType === 'frost') {
      return { x: vis.x, y: vis.y - 44 };
    }

    if (vis.baseType === 'alchemist') {
      return { x: vis.x, y: vis.y - 34 };
    }

    if (vis.baseType === 'mage') {
      const apexY =
        vis.currentTowerId === 'mage_4a' || vis.currentTowerId === 'mage_4b' ? 46 : 52;
      return { x: vis.x, y: vis.y - apexY };
    }

    if (vis.baseType === 'archer') {
      return {
        x: vis.x + Math.cos(angle) * 14,
        y: vis.y - 34 + Math.sin(angle) * 8,
      };
    }

    return { x: vis.x, y: vis.y - 22 };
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

      if (!vis) {
        vis = this.createTowerVisual(tower);
        this.visuals.set(tower.instanceId, vis);
      }

      if (vis.currentTowerId !== tower.towerId) {
        vis.currentTowerId = tower.towerId;
        vis.baseType = tower.baseType;
        vis.popTimer = POP_DURATION;
        vis.flareTimer = 0.35;
        this.rebuildTowerModules(vis, tower);
      }

      vis.x = tower.x;
      vis.y = tower.y;

      const isSelected = tower.instanceId === selectedTowerId;
      const baseTexKey = vis.sprite.texture.key;
      const baseScale = getTowerBaseScale(this.scene, baseTexKey, tower.tier);
      const towerDepth = yDepth(DEPTH_TOWERS_BASE, tower.y);

      // Smooth angle tracking for aiming turrets & bowmen
      if (Number.isFinite(tower.angle)) {
        const diff = Phaser.Math.Angle.Wrap(tower.angle - vis.aimAngle);
        vis.aimAngle = Phaser.Math.Angle.Wrap(vis.aimAngle + diff * Math.min(1, dt * 14));
      }

      if (vis.popTimer > 0) {
        vis.popTimer = Math.max(0, vis.popTimer - dt);
      }
      if (vis.recoilTimer > 0) {
        vis.recoilTimer = Math.max(0, vis.recoilTimer - dt);
      }
      if (vis.turretKickTimer > 0) {
        vis.turretKickTimer = Math.max(0, vis.turretKickTimer - dt);
      }
      if (vis.flareTimer > 0) {
        vis.flareTimer = Math.max(0, vis.flareTimer - dt);
      }

      // Elastic build / upgrade pop-in curve (0.32s: scaleY 0.2 -> 1.14 -> 1.0, scaleX 1.24 -> 0.94 -> 1.0)
      let popScaleX = 1;
      let popScaleY = 1;
      if (vis.popTimer > 0) {
        const p = 1 - vis.popTimer / POP_DURATION;
        if (p < 0.55) {
          const u = p / 0.55;
          const ease = 1 - Math.pow(1 - u, 2);
          popScaleX = Phaser.Math.Linear(1.24, 0.94, ease);
          popScaleY = Phaser.Math.Linear(0.2, 1.14, ease);
        } else {
          const u = (p - 0.55) / 0.45;
          const ease = u * u * (3 - 2 * u);
          popScaleX = Phaser.Math.Linear(0.94, 1.0, ease);
          popScaleY = Phaser.Math.Linear(1.14, 1.0, ease);
        }
      }

      const maxRecoil = tower.baseType === 'artillery' ? 0.2 : 0.14;
      const recoilT = vis.recoilTimer / maxRecoil;
      const spring = recoilT > 0 ? Math.sin(recoilT * Math.PI) * 0.75 : 0;
      const recoilScaleX = 1 + spring * 0.05;
      const recoilScaleY = 1 - spring * 0.06;

      // Anchor near base foundation (origin 0.5, 0.68) so pop-in rises cleanly from stone pad
      vis.sprite
        .setPosition(tower.x, tower.y + 4 + spring * 2)
        .setScale(baseScale * popScaleX * recoilScaleX, baseScale * popScaleY * recoilScaleY)
        .setDepth(towerDepth);

      vis.shadow.setPosition(tower.x, tower.y + 18);

      // Update Tier-4 rotating isometric magic rune seal beneath tower
      if (vis.baseSealContainer && vis.baseSealSprite) {
        vis.baseSealContainer.setPosition(tower.x, tower.y + 13).setDepth(DEPTH_SHADOWS + 1.5);
        vis.baseSealSprite.rotation += dt * 0.58;
        const sealPulse = 0.56 + 0.22 * pulse + (isSelected ? 0.18 : 0);
        vis.baseSealSprite.setAlpha(Math.min(1, sealPulse));
      }

      // Update animated modular turrets, archer crew, crystals, lanterns, Tesla arcs
      this.updateTowerModules(vis, tower, towerDepth, elapsedTime, dt, popScaleY);

      // Tier-4 aura or selected highlight (ADD blend)
      if (isSelected) {
        vis.aura
          .setPosition(tower.x, tower.y + 10)
          .setTint(0xfef08a)
          .setAlpha(0.5 + 0.2 * pulse)
          .setScale(1.65, 0.96);
      } else if (tower.tier >= 4) {
        vis.aura
          .setPosition(tower.x, tower.y + 10)
          .setTint(getTowerElementTint(tower.towerId, tower.baseType))
          .setAlpha(0.24 + 0.14 * pulse)
          .setScale(1.42, 0.84);
      } else {
        vis.aura.setAlpha(0);
      }

      // Stunned visual (Boss warlord tower stun)
      const isStunned = tower.stunnedUntil > elapsedTime;
      if (isStunned) {
        vis.stunRing
          .setVisible(true)
          .setPosition(tower.x, tower.y - 38)
          .setRotation(elapsedTime * 6)
          .setAlpha(0.8 + 0.2 * pulse)
          .setDepth(towerDepth + 3.5);
        vis.sprite.setTint(0x94a3b8);
        vis.turretSprite?.setTint(0x94a3b8);
      } else {
        vis.stunRing.setVisible(false);
        vis.sprite.clearTint();
        vis.turretSprite?.clearTint();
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
        this.destroyTowerVisual(vis);
        this.visuals.delete(id);
      }
    }
  }

  public destroy(): void {
    this.rallyLineGraphics.destroy();
    for (const vis of this.visuals.values()) {
      this.destroyTowerVisual(vis);
    }
    this.visuals.clear();
  }

  private createTowerVisual(tower: RenderTower): TowerVisual {
    const towerDepth = yDepth(DEPTH_TOWERS_BASE, tower.y);
    const baseTexKey = resolveTowerBaseKey(this.scene, tower.towerId);

    const shadow = this.scene.add
      .image(tower.x, tower.y + 18, 'vfx.shadow')
      .setScale(1.22, 1.02)
      .setAlpha(0.56)
      .setDepth(DEPTH_SHADOWS);

    const aura = this.scene.add
      .image(tower.x, tower.y + 10, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.42, 0.86)
      .setTint(0xfbbf24)
      .setAlpha(0)
      .setDepth(DEPTH_SHADOWS + 1);

    const sprite = this.scene.add
      .image(tower.x, tower.y + 4, baseTexKey)
      .setOrigin(0.5, 0.68)
      .setScale(getTowerBaseScale(this.scene, baseTexKey, tower.tier))
      .setDepth(towerDepth);

    const stunRing = this.scene.add
      .image(tower.x, tower.y - 38, 'vfx.ring')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.7, 0.35)
      .setTint(0xfacc15)
      .setVisible(false)
      .setDepth(towerDepth + 3.5);

    const rallyFlag = this.scene.add
      .image(tower.x, tower.y, 'vfx.flag')
      .setOrigin(0.35, 0.9)
      .setScale(0.75)
      .setVisible(false)
      .setDepth(DEPTH_RALLY + 1);

    const vis: TowerVisual = {
      instanceId: tower.instanceId,
      currentTowerId: tower.towerId,
      baseType: tower.baseType,
      x: tower.x,
      y: tower.y,
      shadow,
      aura,
      sprite,
      stunRing,
      rallyFlag,
      turretSpec: null,
      archerCrew: [],
      archerShootTimers: [],
      nextShooterIdx: 0,
      lanternGlows: [],
      aimAngle: Number.isFinite(tower.angle) ? tower.angle : 0,
      popTimer: POP_DURATION,
      recoilTimer: 0,
      turretKickTimer: 0,
      flareTimer: 0,
      ambientVfxTimer: 0.45 + Math.random() * 0.55,
      phaseOffset: Math.random() * Math.PI * 2,
    };

    this.rebuildTowerModules(vis, tower);
    return vis;
  }

  private clearTowerModules(vis: TowerVisual): void {
    vis.baseSealContainer?.destroy(true);
    vis.baseSealContainer = undefined;
    vis.baseSealSprite = undefined;

    vis.turretSprite?.destroy();
    vis.turretSprite = undefined;
    vis.turretJawGlow?.destroy();
    vis.turretJawGlow = undefined;
    vis.turretSpec = null;

    for (const a of vis.archerCrew) a.destroy();
    vis.archerCrew.length = 0;
    vis.archerShootTimers.length = 0;

    vis.crystalSprite?.destroy();
    vis.crystalSprite = undefined;
    vis.crystalHalo?.destroy();
    vis.crystalHalo = undefined;
    vis.apexSealContainer?.destroy(true);
    vis.apexSealContainer = undefined;
    vis.apexSealSprite = undefined;
    vis.moteA?.destroy();
    vis.moteA = undefined;
    vis.moteB?.destroy();
    vis.moteB = undefined;

    for (const l of vis.lanternGlows) l.destroy();
    vis.lanternGlows.length = 0;
    vis.doorGlow?.destroy();
    vis.doorGlow = undefined;
  }

  private rebuildTowerModules(vis: TowerVisual, tower: RenderTower): void {
    this.clearTowerModules(vis);

    const depth = yDepth(DEPTH_TOWERS_BASE, tower.y);
    const baseTexKey = resolveTowerBaseKey(this.scene, tower.towerId);
    vis.sprite.setTexture(baseTexKey);

    const elementTint = getTowerElementTint(tower.towerId, tower.baseType);

    // 1. Tier-4 Rotating Isometric Magic Rune Seal beneath tower foundation
    if (tower.tier >= 4) {
      const sealKey = this.scene.textures.exists('topper.rune_seal')
        ? 'topper.rune_seal'
        : 'vfx.ring';
      const sealTex = this.scene.textures.get(sealKey);
      const srcW = sealTex?.getSourceImage()?.width ?? 192;
      const sealScale = 112 / Math.max(64, srcW);

      const sealImg = this.scene.add
        .image(0, 0, sealKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(elementTint)
        .setScale(sealScale)
        .setAlpha(0.72);

      // Container squashes to true 3/4 isometric ellipse while inner image spins cleanly
      const container = this.scene.add
        .container(tower.x, tower.y + 13, [sealImg])
        .setScale(1, 0.56)
        .setDepth(DEPTH_SHADOWS + 1.5);

      vis.baseSealContainer = container;
      vis.baseSealSprite = sealImg;
    }

    // 2. Rotating 3/4 Medieval Turret (Artillery T1-T3, Hellfire Dragon Mortar, Royal Ballista)
    const turretSpec = getTurretSpec(tower.towerId);
    if (turretSpec && this.scene.textures.exists(turretSpec.turretKey)) {
      vis.turretSpec = turretSpec;
      const tex = this.scene.textures.get(turretSpec.turretKey);
      const srcW = tex?.getSourceImage()?.width ?? 128;
      const tScale = turretSpec.targetSizePx / Math.max(64, srcW);

      vis.turretSprite = this.scene.add
        .image(tower.x, tower.y + turretSpec.offsetY, turretSpec.turretKey)
        .setOrigin(0.5, 0.55)
        .setScale(tScale)
        .setDepth(depth + 1.6);

      if (turretSpec.hasDragonJawGlow) {
        vis.turretJawGlow = this.scene.add
          .image(tower.x, tower.y + turretSpec.offsetY, 'vfx.soft_glow')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xf97316)
          .setScale(0.46)
          .setAlpha(0.6)
          .setDepth(depth + 1.9);
      }
      return;
    }

    // 3. Hand-Painted Medieval Archer Crew (archer_1, archer_2, archer_3, archer_4b)
    if (tower.baseType === 'archer' && tower.towerId !== 'archer_4a') {
      const isVenom = tower.towerId === 'archer_4b';
      const idleKey = isVenom ? 'topper.venom_archer_idle' : 'topper.archer_idle';
      if (this.scene.textures.exists(idleKey)) {
        const crewCount = tower.tier >= 3 ? 2 : 1;
        const tex = this.scene.textures.get(idleKey);
        const srcW = tex?.getSourceImage()?.width ?? 64;
        const aScale = (tower.tier >= 3 ? 34 : 36) / Math.max(32, srcW);

        for (let i = 0; i < crewCount; i++) {
          const crewSprite = this.scene.add
            .image(tower.x, tower.y - 32, idleKey)
            .setOrigin(0.5, 0.78)
            .setScale(aScale)
            .setDepth(depth + 1.5);
          vis.archerCrew.push(crewSprite);
          vis.archerShootTimers.push(0);
        }
      }

      // Warm flickering medieval wall lanterns on Tier-3 Royal Archer Watchkeep
      if (tower.towerId === 'archer_3') {
        this.addLanternGlow(vis, tower.x - 19, tower.y - 8, 0xfbbf24, 0.34, depth + 1.3);
        this.addLanternGlow(vis, tower.x + 19, tower.y - 8, 0xfbbf24, 0.34, depth + 1.3);
      }
      return;
    }

    // 4. Living Fantasy Mage Spires (mage_1..3 levitating painted crystal; mage_4a/4b apex rune ring & charge)
    if (tower.baseType === 'mage') {
      const isT4 = tower.tier >= 4;
      const isFrost = tower.towerId === 'mage_4b';
      const primary = isFrost ? 0x38bdf8 : 0xc084fc;
      const accent = isFrost ? 0xe0f2fe : 0xf5d0fe;

      vis.crystalHalo = this.scene.add
        .image(tower.x, tower.y - 48, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(primary)
        .setScale(isT4 ? 0.72 : 0.56)
        .setAlpha(0.55)
        .setDepth(depth + 1.2);

      if (!isT4) {
        // Levitate hand-painted Arcane Crystal gracefully above spire pinnacle / open T3 chalice
        const crystalKey = this.scene.textures.exists('topper.crystal_arcane')
          ? 'topper.crystal_arcane'
          : 'vfx.crystal';
        const cTex = this.scene.textures.get(crystalKey);
        const srcW = cTex?.getSourceImage()?.width ?? 128;
        const targetCrystalPx = tower.tier === 3 ? 44 : tower.tier === 2 ? 32 : 28;
        vis.crystalSprite = this.scene.add
          .image(tower.x, tower.y - 52, crystalKey)
          .setScale(targetCrystalPx / Math.max(32, srcW))
          .setDepth(depth + 1.6);
      } else {
        // Tier-4 Arcane Spire & Frost Sanctum: rotating tilted ADD rune ring around painted apex!
        const sealKey = this.scene.textures.exists('topper.rune_seal')
          ? 'topper.rune_seal'
          : 'vfx.ring';
        const sTex = this.scene.textures.get(sealKey);
        const srcW = sTex?.getSourceImage()?.width ?? 192;
        const sScale = 64 / Math.max(64, srcW);

        const apexImg = this.scene.add
          .image(0, 0, sealKey)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(primary)
          .setScale(sScale)
          .setAlpha(0.72);
        const apexContainer = this.scene.add
          .container(tower.x, tower.y - 46, [apexImg])
          .setScale(1, 0.44)
          .setDepth(depth + 1.5);

        vis.apexSealContainer = apexContainer;
        vis.apexSealSprite = apexImg;
      }

      vis.moteA = this.scene.add
        .image(tower.x, tower.y - 48, 'vfx.spark')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(primary)
        .setScale(0.25)
        .setDepth(depth + 1.8);
      vis.moteB = this.scene.add
        .image(tower.x, tower.y - 48, 'vfx.spark')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(accent)
        .setScale(0.23)
        .setDepth(depth + 1.8);
      return;
    }

    // 5. Living Medieval Barracks (flickering torches/lanterns, golden doorway, holy/shadow ambience)
    if (tower.baseType === 'barracks') {
      vis.doorGlow = this.scene.add
        .image(tower.x, tower.y + 4, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(tower.towerId === 'barracks_4b' ? 0xc026d3 : 0xfbbf24)
        .setScale(0.56, 0.36)
        .setAlpha(0.32)
        .setDepth(depth + 0.9);

      if (tower.towerId === 'barracks_3' || tower.towerId === 'barracks_4a') {
        // Twin warm flickering medieval gatehouse torches
        const torchTint = tower.towerId === 'barracks_4a' ? 0xfef08a : 0xfb923c;
        this.addLanternGlow(vis, tower.x - 17, tower.y - 2, torchTint, 0.36, depth + 1.4);
        this.addLanternGlow(vis, tower.x + 17, tower.y - 2, torchTint, 0.36, depth + 1.4);
      } else if (tower.towerId === 'barracks_4b') {
        // Twin eerie crimson-violet braziers on Shadow Guild
        this.addLanternGlow(vis, tower.x - 16, tower.y - 4, 0xf43f5e, 0.34, depth + 1.4);
        this.addLanternGlow(vis, tower.x + 16, tower.y - 4, 0xc026d3, 0.34, depth + 1.4);
      } else {
        // Warm medieval entrance lantern on T1/T2 guardhouse
        this.addLanternGlow(vis, tower.x + 11, tower.y - 4, 0xfb923c, 0.32, depth + 1.4);
      }
      return;
    }

    // 6. Tesla Coil (artillery_4b) & Storm Conduit (tesla_1..4b): pulsing electric plasma orb
    if (tower.towerId === 'artillery_4b' || tower.baseType === 'tesla') {
      vis.crystalHalo = this.scene.add
        .image(tower.x, tower.y - 46, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(tower.towerId === 'tesla_4b' ? 0x7dd3fc : 0x38bdf8)
        .setScale(tower.tier >= 4 ? 0.72 : 0.48 + tower.tier * 0.06)
        .setAlpha(0.6)
        .setDepth(depth + 1.5);
      return;
    }

    // 7. Frost Spire (frost_1..4b): icy sapphire crystal shimmer + orbiting frost motes
    if (tower.baseType === 'frost') {
      const tint = tower.towerId === 'frost_4b' ? 0x7dd3fc : 0x38bdf8;
      vis.crystalHalo = this.scene.add
        .image(tower.x, tower.y - 44, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(tint)
        .setScale(0.5 + tower.tier * 0.06)
        .setAlpha(0.5)
        .setDepth(depth + 1.3);
      vis.moteA = this.scene.add
        .image(tower.x, tower.y - 44, 'vfx.spark')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xbae6fd)
        .setScale(0.24)
        .setDepth(depth + 1.6);
      vis.moteB = this.scene.add
        .image(tower.x, tower.y - 44, 'vfx.spark')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0x38bdf8)
        .setScale(0.22)
        .setDepth(depth + 1.6);
      return;
    }

    // 8. Plague Alchemist (alchemist_1..4b): glowing bubbling cauldron aura
    if (tower.baseType === 'alchemist') {
      const isWildfire = tower.towerId === 'alchemist_4b';
      vis.crystalHalo = this.scene.add
        .image(tower.x, tower.y - 30, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(isWildfire ? 0xf97316 : 0x22c55e)
        .setScale(0.52 + tower.tier * 0.05)
        .setAlpha(0.48)
        .setDepth(depth + 1.4);
      return;
    }

    // 9. Sun Sanctum (sun_1..4b): radiant golden solar halo + tilted rotating solar rune ring on T3-T4
    if (tower.baseType === 'sun') {
      vis.crystalHalo = this.scene.add
        .image(tower.x, tower.y - 48, 'vfx.soft_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xfde047)
        .setScale(0.58 + tower.tier * 0.07)
        .setAlpha(0.6)
        .setDepth(depth + 1.3);
      if (tower.tier >= 3) {
        const sealKey = this.scene.textures.exists('topper.rune_seal')
          ? 'topper.rune_seal'
          : 'vfx.ring';
        const sTex = this.scene.textures.get(sealKey);
        const srcW = sTex?.getSourceImage()?.width ?? 192;
        const apexImg = this.scene.add
          .image(0, 0, sealKey)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xfbbf24)
          .setScale(58 / Math.max(64, srcW))
          .setAlpha(0.68);
        const apexContainer = this.scene.add
          .container(tower.x, tower.y - 48, [apexImg])
          .setScale(1, 0.44)
          .setDepth(depth + 1.5);
        vis.apexSealContainer = apexContainer;
        vis.apexSealSprite = apexImg;
      }
    }
  }

  private addLanternGlow(
    vis: TowerVisual,
    x: number,
    y: number,
    tint: number,
    scale: number,
    depth: number,
  ): void {
    const glow = this.scene.add
      .image(x, y, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale(scale)
      .setAlpha(0.75)
      .setDepth(depth);
    vis.lanternGlows.push(glow);
  }

  private updateTowerModules(
    vis: TowerVisual,
    tower: RenderTower,
    depth: number,
    elapsedTime: number,
    dt: number,
    popScaleY: number,
  ): void {
    const t = elapsedTime + vis.phaseOffset;
    const flare = vis.flareTimer / 0.26;
    const popOffset = (1 - popScaleY) * 18;

    // 1. Rotating 3/4 Medieval Turret (Cannon / Dragon Mortar / Royal Ballista)
    if (vis.turretSprite && vis.turretSpec) {
      const flipX = Math.cos(vis.aimAngle) < 0;
      const pitch =
        Phaser.Math.Clamp(Math.sin(vis.aimAngle) * 0.34, -0.34, 0.34) * (flipX ? -1 : 1);

      const kickFrac = vis.turretKickTimer / TURRET_KICK_DURATION;
      // Fast snap-back kick then spring settle
      const kickCurve = kickFrac > 0 ? Math.sin(kickFrac * Math.PI) : 0;
      const kickX = -Math.cos(vis.aimAngle) * 7 * kickCurve;
      const kickY = -Math.sin(vis.aimAngle) * 5 * kickCurve;

      const tx = tower.x + kickX;
      const ty = tower.y + vis.turretSpec.offsetY + popOffset + kickY;
      const tex = this.scene.textures.get(vis.turretSpec.turretKey);
      const srcW = tex?.getSourceImage()?.width ?? 128;
      const baseTurretScale = vis.turretSpec.targetSizePx / Math.max(64, srcW);

      vis.turretSprite
        .setPosition(tx, ty)
        .setFlipX(flipX)
        .setRotation(pitch)
        .setScale(
          baseTurretScale * (1 - kickCurve * 0.08),
          baseTurretScale * (1 + kickCurve * 0.06) * Math.min(1.15, popScaleY),
        )
        .setDepth(depth + 1.6);

      // Pulsing molten lava glow inside Hellfire Dragon Mortar's jaw
      if (vis.turretJawGlow) {
        const jawX = tx + Math.cos(vis.aimAngle) * 18;
        const jawY = ty + Math.sin(vis.aimAngle) * 12;
        const lavaPulse = 0.5 + 0.5 * Math.sin(t * 6.5);
        vis.turretJawGlow
          .setPosition(jawX, jawY)
          .setTint(flare > 0.25 ? 0xfef9c3 : 0xf97316)
          .setScale(0.38 + lavaPulse * 0.14 + flare * 0.52)
          .setAlpha(0.5 + lavaPulse * 0.25 + flare * 0.35)
          .setDepth(depth + 1.9);
      }
      return;
    }

    // 2. Hand-Painted Medieval Archer Crew
    if (vis.archerCrew.length > 0) {
      const isVenom = tower.towerId === 'archer_4b';
      const idleKey = isVenom ? 'topper.venom_archer_idle' : 'topper.archer_idle';
      const shootKey = isVenom ? 'topper.venom_archer_shoot' : 'topper.archer_shoot';
      const hasShoot = this.scene.textures.exists(shootKey);

      const flipX = Math.cos(vis.aimAngle) < 0;
      const lean =
        Phaser.Math.Clamp(Math.sin(vis.aimAngle) * 0.14, -0.14, 0.14) * (flipX ? -1 : 1);
      const deckY =
        tower.towerId === 'archer_4b'
          ? -33
          : tower.towerId === 'archer_3'
            ? -31
            : tower.towerId === 'archer_2'
              ? -28
              : -26;

      for (let i = 0; i < vis.archerCrew.length; i++) {
        const archer = vis.archerCrew[i];
        if (!archer) continue;
        const timer = Math.max(0, (vis.archerShootTimers[i] ?? 0) - dt);
        vis.archerShootTimers[i] = timer;

        const shooting = timer > 0 && hasShoot;
        const desiredKey = shooting ? shootKey : idleKey;
        if (archer.texture.key !== desiredKey) {
          archer.setTexture(desiredKey);
        }

        const sideOffset =
          vis.archerCrew.length === 2 ? (i === 0 ? -11 : 11) : 0;
        const breathe = shooting ? 0 : Math.sin(t * 3.2 + i * 1.4) * 1.1;

        archer
          .setPosition(tower.x + sideOffset, tower.y + deckY + popOffset + breathe)
          .setFlipX(flipX)
          .setRotation(shooting ? lean * 1.4 : lean * 0.5)
          .setDepth(depth + 1.5);
      }

      // Warm wall lantern flicker on Archer T3
      this.updateLanternFlicker(vis, t, tower.x, tower.y);
      return;
    }

    // 3. Living Fantasy Mage Spires
    if (tower.baseType === 'mage') {
      const isT4 = tower.tier >= 4;
      const chargeLevel = Phaser.Math.Clamp(1 - tower.cooldownRatio, 0, 1);
      const apexY = isT4 ? tower.y - 46 : tower.y - (tower.tier === 3 ? 52 : 50);
      const bobY = Math.sin(t * 3.3) * 3.8;

      if (vis.crystalSprite) {
        const cTex = this.scene.textures.get(vis.crystalSprite.texture.key);
        const srcW = cTex?.getSourceImage()?.width ?? 128;
        const targetPx = tower.tier === 3 ? 44 : tower.tier === 2 ? 32 : 28;
        const baseCScale = targetPx / Math.max(32, srcW);
        vis.crystalSprite
          .setPosition(tower.x, apexY + bobY + popOffset)
          .setScale(baseCScale * (1 + flare * 0.25 + chargeLevel * 0.06))
          .setDepth(depth + 1.6);
      }

      if (vis.apexSealContainer && vis.apexSealSprite) {
        vis.apexSealContainer
          .setPosition(tower.x, apexY + bobY * 0.4 + popOffset)
          .setDepth(depth + 1.5);
        vis.apexSealSprite.rotation -= dt * (1.2 + chargeLevel * 1.8 + flare * 3.0);
        vis.apexSealSprite.setAlpha(0.45 + chargeLevel * 0.35 + flare * 0.2);
      }

      if (vis.crystalHalo) {
        vis.crystalHalo
          .setPosition(tower.x, apexY + bobY * 0.7 + popOffset)
          .setScale((isT4 ? 0.62 : 0.52) + chargeLevel * 0.22 + flare * 0.55)
          .setAlpha(0.35 + chargeLevel * 0.32 + flare * 0.38)
          .setDepth(depth + 1.2);
      }

      if (vis.moteA && vis.moteB) {
        const orbitR = (isT4 ? 20 : 17) - chargeLevel * 4 + flare * 7;
        const speed = 2.6 + chargeLevel * 2.2 + flare * 3.0;
        vis.moteA
          .setPosition(
            tower.x + Math.cos(t * speed) * orbitR,
            apexY + bobY * 0.6 + Math.sin(t * speed) * (orbitR * 0.46),
          )
          .setAlpha(0.7 + chargeLevel * 0.2 + flare * 0.1)
          .setDepth(depth + 1.8);
        vis.moteB
          .setPosition(
            tower.x + Math.cos(t * speed + Math.PI) * orbitR,
            apexY + bobY * 0.6 + Math.sin(t * speed + Math.PI) * (orbitR * 0.46),
          )
          .setAlpha(0.7 + chargeLevel * 0.2 + flare * 0.1)
          .setDepth(depth + 1.8);
      }
      return;
    }

    // 4. Living Medieval Barracks
    if (tower.baseType === 'barracks') {
      if (vis.doorGlow) {
        const glowPulse = 0.5 + 0.5 * Math.sin(t * 2.8);
        vis.doorGlow
          .setPosition(tower.x, tower.y + 4)
          .setAlpha(0.22 + glowPulse * 0.2)
          .setDepth(depth + 0.9);
      }
      this.updateLanternFlicker(vis, t, tower.x, tower.y);

      // Rising holy motes for Paladin Keep / shadow wisps for Shadow Guild
      if (tower.towerId === 'barracks_4a' || tower.towerId === 'barracks_4b') {
        vis.ambientVfxTimer -= dt;
        if (vis.ambientVfxTimer <= 0) {
          const isPaladin = tower.towerId === 'barracks_4a';
          vis.ambientVfxTimer = isPaladin ? 0.55 + Math.random() * 0.45 : 0.48 + Math.random() * 0.4;
          this.vfx.spawnBurst(
            tower.x + (Math.random() - 0.5) * 34,
            tower.y + (Math.random() - 0.5) * 14,
            {
              count: 1,
              color: isPaladin ? 0xfef08a : 0xc026d3,
              texture: isPaladin ? 'vfx.spark' : 'vfx.soft_glow',
              speedMin: 12,
              speedMax: 28,
              scaleStart: isPaladin ? 0.28 : 0.22,
              scaleEnd: 0.04,
              duration: 0.72,
              gravity: -42,
              additive: true,
              angleCenter: -Math.PI / 2,
              angleSpread: 0.7,
            },
          );
        }
      }
      return;
    }

    // 5. Tesla Coil (artillery_4b) & Storm Conduit (tesla_1..4b): crackling cyan electric arcs
    if ((tower.towerId === 'artillery_4b' || tower.baseType === 'tesla') && vis.crystalHalo) {
      const orbY = tower.y - 46 + popOffset;
      const coilPulse = 0.5 + 0.5 * Math.sin(t * 8.2);
      const baseGlow = tower.tier >= 4 ? 0.64 : 0.46 + tower.tier * 0.05;
      vis.crystalHalo
        .setPosition(tower.x, orbY)
        .setScale(baseGlow + coilPulse * 0.14 + flare * 0.65)
        .setAlpha(0.55 + coilPulse * 0.24 + flare * 0.24)
        .setDepth(depth + 1.5);

      vis.ambientVfxTimer -= dt;
      if (vis.ambientVfxTimer <= 0) {
        const strands = tower.tier >= 3 || tower.towerId === 'artillery_4b' ? 2 : 1;
        vis.ambientVfxTimer = (tower.tier >= 3 ? 0.45 : 0.72) + Math.random() * 0.55;
        for (let s = 0; s < strands; s++) {
          const a = Math.random() * Math.PI * 2;
          const r = 16 + Math.random() * 16;
          this.vfx.spawnChainLightning(
            [
              { x: tower.x, y: orbY },
              { x: tower.x + Math.cos(a) * r, y: orbY + Math.sin(a) * r },
            ],
            s === 0 ? 0x38bdf8 : 0xe0f2fe,
            2.1,
            0.14,
          );
        }
      }
      return;
    }

    // 6. Frost Spire (frost_1..4b): icy shimmer + orbiting frost motes
    if (tower.baseType === 'frost' && vis.crystalHalo) {
      const apexY = tower.y - 44 + popOffset;
      const frostPulse = 0.5 + 0.5 * Math.sin(t * 4.0);
      vis.crystalHalo
        .setPosition(tower.x, apexY)
        .setScale(0.48 + tower.tier * 0.05 + frostPulse * 0.12 + flare * 0.45)
        .setAlpha(0.42 + frostPulse * 0.2 + flare * 0.35)
        .setDepth(depth + 1.3);

      if (vis.moteA && vis.moteB) {
        const orbitR = 16 + flare * 5;
        vis.moteA
          .setPosition(
            tower.x + Math.cos(t * 2.4) * orbitR,
            apexY + Math.sin(t * 2.4) * (orbitR * 0.45),
          )
          .setDepth(depth + 1.6);
        vis.moteB
          .setPosition(
            tower.x + Math.cos(t * 2.4 + Math.PI) * orbitR,
            apexY + Math.sin(t * 2.4 + Math.PI) * (orbitR * 0.45),
          )
          .setDepth(depth + 1.6);
      }

      vis.ambientVfxTimer -= dt;
      if (vis.ambientVfxTimer <= 0) {
        vis.ambientVfxTimer = 0.65 + Math.random() * 0.55;
        this.vfx.spawnBurst(tower.x + (Math.random() - 0.5) * 28, apexY + 4, {
          count: 1,
          color: 0xe0f2fe,
          texture: 'vfx.spark',
          speedMin: 8,
          speedMax: 22,
          scaleStart: 0.24,
          scaleEnd: 0.04,
          duration: 0.65,
          gravity: 24,
          additive: true,
        });
      }
      return;
    }

    // 7. Plague Alchemist (alchemist_1..4b): bubbling cauldron glow + rising toxic/wildfire bubbles
    if (tower.baseType === 'alchemist' && vis.crystalHalo) {
      const isWildfire = tower.towerId === 'alchemist_4b';
      const vatY = tower.y - 30 + popOffset;
      const bubblePulse = 0.5 + 0.5 * Math.sin(t * 6.0);
      vis.crystalHalo
        .setPosition(tower.x, vatY)
        .setScale(0.46 + tower.tier * 0.05 + bubblePulse * 0.14 + flare * 0.45)
        .setAlpha(0.4 + bubblePulse * 0.24 + flare * 0.32)
        .setDepth(depth + 1.4);

      vis.ambientVfxTimer -= dt;
      if (vis.ambientVfxTimer <= 0) {
        vis.ambientVfxTimer = 0.42 + Math.random() * 0.4;
        this.vfx.spawnBurst(tower.x + (Math.random() - 0.5) * 24, vatY, {
          count: 1,
          color: isWildfire ? (Math.random() < 0.5 ? 0xf97316 : 0x4ade80) : 0x86efac,
          texture: isWildfire ? 'vfx.spark' : 'vfx.circle',
          speedMin: 12,
          speedMax: 30,
          scaleStart: isWildfire ? 0.28 : 0.18,
          scaleEnd: 0.03,
          duration: 0.6,
          gravity: -45,
          additive: true,
          angleCenter: -Math.PI / 2,
          angleSpread: 0.8,
        });
      }
      return;
    }

    // 8. Sun Sanctum (sun_1..4b): radiant golden solar halo + rotating solar rune ring + rising light motes
    if (tower.baseType === 'sun' && vis.crystalHalo) {
      const sunY = tower.y - 48 + popOffset;
      const sunPulse = 0.5 + 0.5 * Math.sin(t * 3.8);
      vis.crystalHalo
        .setPosition(tower.x, sunY)
        .setTint(flare > 0.3 ? 0xfef9c3 : 0xfde047)
        .setScale(0.56 + tower.tier * 0.06 + sunPulse * 0.16 + flare * 0.6)
        .setAlpha(0.48 + sunPulse * 0.24 + flare * 0.3)
        .setDepth(depth + 1.3);

      if (vis.apexSealContainer && vis.apexSealSprite) {
        vis.apexSealContainer.setPosition(tower.x, sunY).setDepth(depth + 1.5);
        vis.apexSealSprite.rotation += dt * (1.1 + flare * 3.0);
        vis.apexSealSprite.setAlpha(0.5 + sunPulse * 0.22 + flare * 0.28);
      }

      vis.ambientVfxTimer -= dt;
      if (vis.ambientVfxTimer <= 0) {
        vis.ambientVfxTimer = 0.55 + Math.random() * 0.5;
        this.vfx.spawnBurst(tower.x + (Math.random() - 0.5) * 26, sunY + 6, {
          count: 1,
          color: 0xfef08a,
          texture: 'vfx.spark',
          speedMin: 12,
          speedMax: 28,
          scaleStart: 0.28,
          scaleEnd: 0.04,
          duration: 0.65,
          gravity: -42,
          additive: true,
          angleCenter: -Math.PI / 2,
          angleSpread: 0.6,
        });
      }
    }
  }

  private updateLanternFlicker(vis: TowerVisual, t: number, _tx: number, _ty: number): void {
    for (let i = 0; i < vis.lanternGlows.length; i++) {
      const glow = vis.lanternGlows[i];
      if (!glow) continue;
      const flicker = 0.72 + 0.28 * Math.sin(t * (10.5 + i * 2.3) + i * 1.9);
      glow.setAlpha(0.55 + flicker * 0.38);
      glow.setScale(0.3 + flicker * 0.12);
    }
  }

  private destroyTowerVisual(vis: TowerVisual): void {
    this.clearTowerModules(vis);
    vis.shadow.destroy();
    vis.aura.destroy();
    vis.sprite.destroy();
    vis.stunRing.destroy();
    vis.rallyFlag.destroy();
  }
}

// ============================================================================
// ENEMIES (MULTI-FRAME ANIMATED SPRITES + HIT JOLT + FOOTSTEP DUST)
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
  joltX: number;
  joltY: number;
  joltTimer: number;
  dustTimer: number;
  lastScale: number;
  lastDepth: number;
}

export class EnemyViewManager {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;
  private readonly active = new Map<string, EnemyVisual>();
  private readonly freePool: EnemyVisual[] = [];
  private readonly hpGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;
    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS);
  }

  /**
   * Applies a brief directional knockback micro-jolt (2-3.5px) + white flash on hit.
   */
  public triggerHitJolt(
    enemyInstanceId: string,
    isCrit = false,
    dirX?: number,
    dirY?: number,
  ): void {
    const vis = this.active.get(enemyInstanceId);
    if (!vis) return;
    vis.flashTimer = isCrit ? 0.11 : 0.08;
    vis.joltTimer = 0.11;
    const mag = isCrit ? 3.8 : 2.4;
    if (dirX !== undefined && dirY !== undefined) {
      const len = Math.hypot(dirX, dirY);
      if (len > 0.001) {
        vis.joltX = (dirX / len) * mag;
        vis.joltY = (dirY / len) * mag;
        return;
      }
    }
    vis.joltX = vis.facingRight ? -mag : mag;
    vis.joltY = -1.2;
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
        vis.flashTimer = Math.max(vis.flashTimer, 0.08);
      }
      vis.lastHp = enemy.hp;
      if (vis.flashTimer > 0) {
        vis.flashTimer = Math.max(0, vis.flashTimer - dt);
      }
      if (vis.joltTimer > 0) {
        vis.joltTimer = Math.max(0, vis.joltTimer - dt);
      }

      if (Math.abs(enemy.vx) > 2) {
        vis.facingRight = enemy.vx >= 0;
      }

      const speedMag = Math.hypot(enemy.vx, enemy.vy);
      const moving = speedMag > 3 && !enemy.stunned;
      const engaged = Boolean(enemy.engagedById) && !enemy.stunned;

      // Subtle dust/ember puffs for fast sprinters and heavy titans
      if (moving && !enemy.isFlying) {
        const isHeavyTitan =
          enemy.enemyId === 'golem' ||
          enemy.enemyId === 'boss_warlord' ||
          enemy.enemyId === 'ember_brute' ||
          enemy.enemyId === 'frost_yeti' ||
          enemy.enemyId === 'forest_troll' ||
          enemy.enemyId === 'obsidian_knight';
        const isFastSprinter =
          enemy.enemyId === 'wolf' ||
          enemy.enemyId === 'goblin_sapper' ||
          enemy.enemyId === 'bog_stalker' ||
          enemy.enemyId === 'magma_hound';

        if (isHeavyTitan || isFastSprinter) {
          vis.dustTimer -= dt;
          if (vis.dustTimer <= 0) {
            vis.dustTimer = isHeavyTitan ? 0.52 : 0.26;
            if (enemy.enemyId === 'magma_hound' || enemy.enemyId === 'ember_brute') {
              this.vfx.spawnBurst(enemy.x, enemy.y + 12, {
                count: isHeavyTitan ? 3 : 2,
                color: 0xf97316,
                texture: 'vfx.spark',
                speedMin: 12,
                speedMax: 36,
                scaleStart: isHeavyTitan ? 0.34 : 0.24,
                scaleEnd: 0.04,
                duration: 0.32,
                gravity: -22,
                additive: true,
              });
            } else {
              this.vfx.spawnFootstepDust(enemy.x, enemy.y, isHeavyTitan);
            }
          }
        }
      }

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
      const joltFactor = vis.joltTimer / 0.11;
      const drawX = enemy.x + vis.joltX * joltFactor;
      const spriteY = enemy.y - flyLift - bob + vis.joltY * joltFactor;

      // Ground shadow
      vis.shadow
        .setVisible(true)
        .setPosition(enemy.x, enemy.y + (enemy.isFlying ? 12 : 14))
        .setScale(
          enemy.isBoss ? 1.25 : enemy.isFlying ? 0.5 : 0.62,
          enemy.isBoss ? 1.0 : enemy.isFlying ? 0.42 : 0.55,
        )
        .setAlpha(enemy.isFlying ? 0.34 : 0.48);

      // Boss crimson aura ring (ADD blend)
      if (enemy.isBoss) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5);
        vis.bossAura
          .setVisible(true)
          .setPosition(enemy.x, enemy.y + 8)
          .setScale(1.65 + pulse * 0.16, 0.95 + pulse * 0.1)
          .setAlpha(0.55 + pulse * 0.25);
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
        .setPosition(drawX, spriteY)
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
      : enemy.enemyId === 'ember_brute' || enemy.enemyId === 'void_drake'
        ? 48
        : enemy.enemyId === 'frost_yeti' || enemy.enemyId === 'forest_troll'
          ? 44
          : enemy.enemyId === 'wyvern' ||
              enemy.enemyId === 'obsidian_knight' ||
              enemy.enemyId === 'plague_toad'
            ? 41
            : enemy.enemyId === 'golem' || enemy.enemyId === 'ice_banshee'
              ? 38
              : 31;
    const bx = enemy.x - barW / 2;
    const by = spriteY - offsetY;

    this.hpGraphics.fillStyle(0x0f172a, 0.85);
    this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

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
      reused.joltTimer = 0;
      reused.joltX = 0;
      reused.joltY = 0;
      reused.dustTimer = 0.2;
      return reused;
    }

    const shadow = this.scene.add
      .image(0, 0, 'vfx.shadow')
      .setDepth(DEPTH_SHADOWS);

    const bossAura = this.scene.add
      .image(0, 0, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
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
      joltX: 0,
      joltY: 0,
      joltTimer: 0,
      dustTimer: 0.2,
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
// ARTICULATED HERO RIG (SIR ROLAND & LYRA — 60 FPS MULTI-PART ANIMATION)
// ============================================================================

interface HeroRigCalibration {
  rigScale: number;
  bodyX: number;
  bodyY: number;
  capeX: number;
  capeY: number;
  capeOriginX: number;
  capeOriginY: number;
  legBackX: number;
  legFrontX: number;
  legY: number;
  shieldX: number;
  shieldY: number;
  swordX: number;
  swordY: number;
  swordOriginX: number;
  swordOriginY: number;
  bowX: number;
  bowY: number;
  staffX: number;
  staffY: number;
  staffOriginX: number;
  staffOriginY: number;
}

const ROLAND_RIG: HeroRigCalibration = {
  rigScale: 0.54,
  bodyX: 0,
  bodyY: -92,
  capeX: -4,
  capeY: -99,
  capeOriginX: 0.67,
  capeOriginY: 0.23,
  legBackX: -13.5,
  legFrontX: 13.5,
  legY: -53,
  shieldX: -27,
  shieldY: -72,
  swordX: 23,
  swordY: -80,
  swordOriginX: 40 / 128,
  swordOriginY: 88 / 128,
  bowX: 31,
  bowY: -80,
  staffX: 24,
  staffY: -76,
  staffOriginX: 0.5,
  staffOriginY: 0.68,
};

const LYRA_RIG: HeroRigCalibration = {
  rigScale: 0.54,
  bodyX: 0,
  bodyY: -92,
  capeX: -4,
  capeY: -99,
  capeOriginX: 0.67,
  capeOriginY: 0.22,
  legBackX: -11.5,
  legFrontX: 11.5,
  legY: -53,
  shieldX: -27,
  shieldY: -72,
  swordX: 23,
  swordY: -80,
  swordOriginX: 0.3125,
  swordOriginY: 0.6875,
  bowX: 31,
  bowY: -80,
  staffX: 24,
  staffY: -76,
  staffOriginX: 0.5,
  staffOriginY: 0.68,
};

const IGNIS_RIG: HeroRigCalibration = {
  rigScale: 0.54,
  bodyX: 0,
  bodyY: -92,
  capeX: -4,
  capeY: -99,
  capeOriginX: 0.67,
  capeOriginY: 0.22,
  legBackX: -11.5,
  legFrontX: 11.5,
  legY: -53,
  shieldX: -27,
  shieldY: -72,
  swordX: 23,
  swordY: -80,
  swordOriginX: 0.3125,
  swordOriginY: 0.6875,
  bowX: 31,
  bowY: -80,
  staffX: 37,
  staffY: -73,
  staffOriginX: 0.5,
  staffOriginY: 0.68,
};

function getHeroCalibration(heroId: HeroId): HeroRigCalibration {
  if (heroId === 'sir_roland') return ROLAND_RIG;
  if (heroId === 'ignis') return IGNIS_RIG;
  return LYRA_RIG;
}

function getHeroAccentColor(heroId: HeroId): number {
  if (heroId === 'sir_roland') return 0xfbbf24;
  if (heroId === 'ignis') return 0xf97316;
  return 0x38bdf8;
}

export class HeroView {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;

  private readonly shadow: Phaser.GameObjects.Image;
  private readonly auraGlow: Phaser.GameObjects.Image;
  private readonly auraSealContainer: Phaser.GameObjects.Container;
  private readonly auraSealSprite: Phaser.GameObjects.Image;

  // Articulated multi-part rig (when hero.* painted parts are loaded)
  private readonly rigContainer: Phaser.GameObjects.Container;
  private readonly capePart: Phaser.GameObjects.Image;
  private readonly legBackPart: Phaser.GameObjects.Image;
  private readonly legFrontPart: Phaser.GameObjects.Image;
  private readonly swordPart: Phaser.GameObjects.Image;
  private readonly bodyPart: Phaser.GameObjects.Image;
  private readonly shieldPart: Phaser.GameObjects.Image;
  private readonly bowPart: Phaser.GameObjects.Image;
  private readonly arrowChargePart: Phaser.GameObjects.Image;
  private readonly staffPart: Phaser.GameObjects.Image;
  private readonly staffFlameGlow: Phaser.GameObjects.Image;
  private readonly bowMoteA: Phaser.GameObjects.Image;
  private readonly bowMoteB: Phaser.GameObjects.Image;

  // Memorial statue/sigil while respawning
  private readonly memorialSprite: Phaser.GameObjects.Image;

  // Fallback spritesheet when painted parts aren't loaded
  private readonly fallbackSprite: Phaser.GameObjects.Sprite;

  // Move destination beacon
  private readonly beaconGraphics: Phaser.GameObjects.Graphics;
  private beaconTarget: Vec2 | null = null;

  // Overhead HUD (HP bar, Level badge, Respawn timer)
  private readonly hpGraphics: Phaser.GameObjects.Graphics;
  private readonly levelBadgeBg: Phaser.GameObjects.Arc;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly respawnText: Phaser.GameObjects.Text;

  private currentHeroId: HeroId | null = null;
  private hasArticulatedParts = false;
  private isFallbackSheet = false;
  private wasDead = false;
  private lastLevel = -1;
  private lastX = 0;
  private lastY = 0;
  private facingRight = true;

  // Combat & movement animation state
  private attackTimer = 0;
  private attackDuration = 0.36;
  private attackAngle = 0;
  private comboIndex = 0;
  private cleaveFiredForAttack = false;
  private bashRingFiredForAttack = false;

  private skillTimer = 0;
  private skillDuration = 0.46;
  private skillImpactFired = false;
  private skillTarget: Vec2 = { x: 0, y: 0 };
  private skillRadius = 90;

  private afterimageTimer = 0;
  private dustTimer = 0;
  private memorialMoteTimer = 0;
  private staffEmberTimer = 0;

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;

    this.shadow = scene.add
      .image(0, 0, 'vfx.shadow')
      .setScale(0.86, 0.72)
      .setAlpha(0.54)
      .setDepth(DEPTH_SHADOWS);

    this.auraGlow = scene.add
      .image(0, 0, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfbbf24)
      .setScale(1.25, 0.72)
      .setAlpha(0.38)
      .setDepth(DEPTH_SHADOWS + 1);

    const sealKey = scene.textures.exists('topper.rune_seal')
      ? 'topper.rune_seal'
      : 'vfx.ring';
    const sealTex = scene.textures.get(sealKey);
    const sealSrcW = sealTex?.getSourceImage()?.width ?? 192;
    this.auraSealSprite = scene.add
      .image(0, 0, sealKey)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfbbf24)
      .setScale(82 / Math.max(64, sealSrcW))
      .setAlpha(0.76);
    this.auraSealContainer = scene.add
      .container(0, 0, [this.auraSealSprite])
      .setScale(1, 0.54)
      .setDepth(DEPTH_SHADOWS + 1.8);

    // Articulated rig layers (ordered back -> front)
    this.capePart = scene.add.image(-4, -99, 'vfx.circle').setOrigin(0.67, 0.23);
    this.legBackPart = scene.add.image(-13.5, -53, 'vfx.circle').setOrigin(0.5, 0.16).setTint(0xd1d5db);
    this.legFrontPart = scene.add.image(13.5, -53, 'vfx.circle').setOrigin(0.5, 0.16);
    this.bodyPart = scene.add.image(0, -92, 'vfx.circle').setOrigin(0.5, 0.5);
    this.shieldPart = scene.add.image(-27, -72, 'vfx.circle').setOrigin(0.5, 0.5);
    this.swordPart = scene.add.image(23, -80, 'vfx.circle').setOrigin(0.3125, 0.6875);
    this.bowPart = scene.add.image(31, -80, 'vfx.circle').setOrigin(0.5, 0.5).setScale(0.92);
    this.arrowChargePart = scene.add
      .image(31, -80, 'vfx.circle')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setOrigin(0.25, 0.5)
      .setVisible(false);
    this.staffPart = scene.add
      .image(25, -72, 'vfx.circle')
      .setOrigin(0.5, 0.68)
      .setVisible(false);
    this.staffFlameGlow = scene.add
      .image(25, -124, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf97316)
      .setScale(0.75)
      .setVisible(false);

    this.rigContainer = scene.add.container(0, 0, [
      this.capePart,
      this.legBackPart,
      this.legFrontPart,
      this.bodyPart,
      this.shieldPart,
      this.swordPart,
      this.bowPart,
      this.arrowChargePart,
      this.staffPart,
      this.staffFlameGlow,
    ]);

    this.bowMoteA = scene.add
      .image(0, 0, 'vfx.spark')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x38bdf8)
      .setScale(0.24)
      .setVisible(false);
    this.bowMoteB = scene.add
      .image(0, 0, 'vfx.spark')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xe0f2fe)
      .setScale(0.22)
      .setVisible(false);

    this.memorialSprite = scene.add
      .image(0, 0, 'vfx.circle')
      .setOrigin(0.5, 0.86)
      .setVisible(false);

    const initial = resolveUnitTexture(scene, 'hero.sir_roland');
    this.isFallbackSheet = initial.isSheet;
    this.fallbackSprite = scene.add
      .sprite(0, 0, initial.texKey)
      .setOrigin(0.5, 0.58)
      .setScale(initial.isSheet ? 1.08 : 0.66)
      .setVisible(false);

    this.beaconGraphics = scene.add.graphics().setDepth(DEPTH_RALLY);
    this.hpGraphics = scene.add.graphics().setDepth(DEPTH_HP_BARS + 2);

    this.levelBadgeBg = scene.add
      .circle(0, 0, 10.5, 0x1e293b, 0.95)
      .setStrokeStyle(1.8, 0xfbbf24, 1)
      .setDepth(DEPTH_HP_BARS + 3);

    this.levelText = scene.add
      .text(0, 0, '1', {
        fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fef08a',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH_HP_BARS + 4);

    this.respawnText = scene.add
      .text(0, 0, '', {
        fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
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

  public triggerAttack(angle?: number): void {
    if (angle !== undefined && Number.isFinite(angle)) {
      this.attackAngle = angle;
      this.facingRight = Math.cos(angle) >= 0;
    }
    this.comboIndex = (this.comboIndex + 1) % 2;
    this.attackDuration = this.currentHeroId === 'lyra' ? 0.3 : 0.36;
    this.attackTimer = this.attackDuration;
    this.cleaveFiredForAttack = false;
    this.bashRingFiredForAttack = false;
  }

  public triggerSkill(targetPos: Vec2, radius: number): void {
    this.skillTarget = { x: targetPos.x, y: targetPos.y };
    this.skillRadius = Math.max(60, radius);
    this.skillDuration = this.currentHeroId === 'sir_roland' ? 0.46 : 0.44;
    this.skillTimer = this.skillDuration;
    this.skillImpactFired = false;

    const dx = targetPos.x - this.lastX;
    if (Math.abs(dx) > 4) {
      this.facingRight = dx >= 0;
    }
  }

  public triggerRespawn(): void {
    if (!this.currentHeroId) return;
    this.vfx.spawnHeroRespawnBeam(this.lastX, this.lastY, this.currentHeroId);
  }

  public setMoveBeacon(target: Vec2): void {
    this.beaconTarget = { x: target.x, y: target.y };
  }

  public sync(hero: RenderHero, elapsedTime: number, dt: number): void {
    if (this.currentHeroId !== hero.heroId) {
      this.configureHeroRig(hero.heroId);
    }

    // Level-Up celebration!
    if (this.lastLevel > 0 && hero.level > this.lastLevel) {
      this.vfx.spawnHeroLevelUp(hero.x, hero.y, hero.level, getHeroAccentColor(hero.heroId));
    }
    if (this.lastLevel !== hero.level) {
      this.lastLevel = hero.level;
      this.levelText.setText(`${hero.level}`);
    }

    this.lastX = hero.x;
    this.lastY = hero.y;

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.5);
    const distToTarget = Math.hypot(hero.targetX - hero.x, hero.targetY - hero.y);
    const moving = !hero.isDead && distToTarget > 4;

    if (moving) {
      const dx = hero.targetX - hero.x;
      if (Math.abs(dx) > 2) this.facingRight = dx >= 0;
    } else if (this.attackTimer <= 0 && this.skillTimer <= 0) {
      this.facingRight = hero.facingRight;
    }

    // Clear move beacon once arrived or hero dies
    if (this.beaconTarget) {
      const distBeacon = Math.hypot(this.beaconTarget.x - hero.x, this.beaconTarget.y - hero.y);
      if (distBeacon <= 14 || hero.isDead) {
        this.beaconTarget = null;
      }
    }
    this.drawMoveBeacon(hero.heroId, elapsedTime);

    // Tick timers
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
    }
    if (this.skillTimer > 0) {
      this.skillTimer = Math.max(0, this.skillTimer - dt);
    }

    const depth = yDepth(DEPTH_UNITS_BASE + 1.5, hero.y);

    // Subtle aura growth at Lv 4 / 7 / 10
    const lvlTierScale =
      hero.level >= 10 ? 1.26 : hero.level >= 7 ? 1.16 : hero.level >= 4 ? 1.08 : 1.0;

    // Ground isometric rotating magic rune seal
    const sealTint = getHeroAccentColor(hero.heroId);
    this.auraSealContainer
      .setPosition(hero.x, hero.y + 11)
      .setScale(lvlTierScale, 0.54 * lvlTierScale)
      .setDepth(DEPTH_SHADOWS + 1.8);
    this.auraSealSprite
      .setTint(sealTint)
      .setAlpha(hero.isDead ? 0.28 : 0.64 + 0.22 * pulse);
    this.auraSealSprite.rotation += dt * (hero.heroId === 'lyra' ? -0.75 : 0.68);

    this.auraGlow
      .setPosition(hero.x, hero.y + 10)
      .setTint(sealTint)
      .setScale(1.22 * lvlTierScale, 0.7 * lvlTierScale)
      .setAlpha(hero.isDead ? 0.14 : 0.34 + 0.16 * pulse);

    // Handle Fallen Memorial State
    if (hero.isDead) {
      this.rigContainer.setVisible(false);
      this.fallbackSprite.setVisible(false);
      this.bowMoteA.setVisible(false);
      this.bowMoteB.setVisible(false);

      const memorialKey =
        hero.heroId === 'sir_roland'
          ? 'hero.roland_memorial'
          : hero.heroId === 'ignis'
            ? 'hero.ignis_memorial'
            : 'hero.lyra_memorial';
      const hasMemorial = this.scene.textures.exists(memorialKey);

      if (hasMemorial) {
        const hover = hero.heroId === 'lyra' ? Math.sin(elapsedTime * 3.2) * 4 : 0;
        this.memorialSprite
          .setTexture(memorialKey)
          .setPosition(hero.x, hero.y + 10 - hover)
          .setScale(0.68)
          .setAlpha(0.85 + pulse * 0.15)
          .setDepth(depth)
          .setVisible(true);
      } else {
        this.memorialSprite.setVisible(false);
        this.fallbackSprite
          .setVisible(true)
          .setPosition(hero.x, hero.y)
          .setAlpha(0.42)
          .setTint(0x94a3b8)
          .setDepth(depth);
        if (this.isFallbackSheet && !this.wasDead) {
          playUnitAnim(this.scene, this.fallbackSprite, `hero.${hero.heroId}`, 'death', {
            restartIfFinished: true,
          });
        }
      }

      // Rising ember / starlight motes around fallen memorial
      this.memorialMoteTimer -= dt;
      if (this.memorialMoteTimer <= 0) {
        this.memorialMoteTimer = 0.28;
        this.vfx.spawnBurst(hero.x + (Math.random() - 0.5) * 26, hero.y + 4, {
          count: 1,
          color: sealTint,
          texture: 'vfx.spark',
          speedMin: 14,
          speedMax: 34,
          scaleStart: 0.3,
          scaleEnd: 0.04,
          duration: 0.7,
          gravity: -48,
          additive: true,
          angleCenter: -Math.PI / 2,
          angleSpread: 0.7,
        });
      }

      this.shadow.setPosition(hero.x, hero.y + 14).setScale(0.75, 0.62).setAlpha(0.4);
      this.hpGraphics.clear();
      this.levelBadgeBg.setVisible(false);
      this.levelText.setVisible(false);
      this.respawnText
        .setVisible(true)
        .setPosition(hero.x, hero.y - 54)
        .setText(tStatic('common.secondsShort', { sec: Math.ceil(hero.respawnRemaining) }));

      this.wasDead = true;
      return;
    }

    this.wasDead = false;
    this.memorialSprite.setVisible(false);

    // Ultimate leap parabolic height
    let jumpHeight = 0;
    let skillProgress = 0;
    if (this.skillTimer > 0) {
      skillProgress = 1 - this.skillTimer / this.skillDuration;
      const peakH =
        hero.heroId === 'sir_roland' ? 42 : hero.heroId === 'ignis' ? 34 : 36;
      jumpHeight = Math.sin(skillProgress * Math.PI) * peakH;

      // Trigger ultimate impact VFX at exact dramatic peak/slam moment
      if (!this.skillImpactFired) {
        if (hero.heroId === 'sir_roland' && skillProgress >= 0.82) {
          this.skillImpactFired = true;
          this.vfx.spawnHeroBastionSlam(hero.x, hero.y, this.skillRadius);
        } else if (hero.heroId === 'lyra' && skillProgress >= 0.32) {
          this.skillImpactFired = true;
          this.vfx.spawnHeroStarfallVolley(
            hero.x,
            hero.y - jumpHeight,
            this.skillTarget.x,
            this.skillTarget.y,
            this.skillRadius,
          );
        } else if (hero.heroId === 'ignis' && skillProgress >= 0.3) {
          this.skillImpactFired = true;
          this.vfx.spawnHeroPhoenixNova(
            { x: hero.x, y: hero.y - jumpHeight },
            this.skillTarget,
            this.skillRadius,
          );
        }
      }
    }

    // Ground shadow shrinks smoothly while airborne during ultimate leap!
    const shadowScale = Math.max(0.42, 1 - jumpHeight / 80);
    this.shadow
      .setPosition(hero.x, hero.y + 14)
      .setScale(0.86 * shadowScale, 0.72 * shadowScale)
      .setAlpha(0.54 * shadowScale);

    // Sprint afterimage ghosts & trail sparks
    if (moving) {
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.072;
        const bodyTex = this.hasArticulatedParts
          ? hero.heroId === 'sir_roland'
            ? 'hero.roland_body'
            : hero.heroId === 'ignis'
              ? 'hero.ignis_body'
              : 'hero.lyra_body'
          : this.fallbackSprite.texture.key;
        const ghostTint =
          hero.heroId === 'sir_roland'
            ? 0x60a5fa
            : hero.heroId === 'ignis'
              ? 0xf97316
              : 0x38bdf8;
        this.vfx.spawnAfterimageGhost(
          bodyTex,
          hero.x,
          hero.y - 36 - jumpHeight,
          !this.facingRight,
          this.hasArticulatedParts ? 0.54 : 0.96,
          ghostTint,
          this.facingRight ? 0.14 : -0.14,
          depth - 1,
        );
      }
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.22;
        if (hero.heroId === 'lyra') {
          this.vfx.spawnBurst(hero.x, hero.y + 10, {
            count: 2,
            color: 0x6ee7b7,
            texture: 'vfx.spark',
            speedMin: 16,
            speedMax: 44,
            scaleStart: 0.26,
            scaleEnd: 0.04,
            duration: 0.32,
            gravity: -18,
            additive: true,
          });
        } else if (hero.heroId === 'ignis') {
          this.vfx.spawnBurst(hero.x, hero.y + 10, {
            count: 2,
            color: 0xfb923c,
            texture: 'vfx.spark',
            speedMin: 16,
            speedMax: 48,
            scaleStart: 0.3,
            scaleEnd: 0.04,
            duration: 0.36,
            gravity: -35,
            additive: true,
          });
        } else {
          this.vfx.spawnFootstepDust(hero.x, hero.y, false);
        }
      }
    }

    // Periodic rising flame ember motes around Ignis's staff
    if (hero.heroId === 'ignis') {
      this.staffEmberTimer -= dt;
      if (this.staffEmberTimer <= 0) {
        this.staffEmberTimer = 0.22;
        const sign = this.facingRight ? 1 : -1;
        this.vfx.spawnBurst(hero.x + sign * 14, hero.y - 52 - jumpHeight, {
          count: 1,
          color: Math.random() < 0.5 ? 0xf97316 : 0xfde047,
          texture: 'vfx.spark',
          speedMin: 12,
          speedMax: 34,
          scaleStart: 0.28,
          scaleEnd: 0.04,
          duration: 0.55,
          gravity: -55,
          additive: true,
          angleCenter: -Math.PI / 2,
          angleSpread: 0.9,
        });
      }
    }

    if (this.hasArticulatedParts) {
      this.fallbackSprite.setVisible(false);
      this.updateArticulatedRig(hero, elapsedTime, moving, jumpHeight, skillProgress, depth);
    } else {
      this.rigContainer.setVisible(false);
      this.bowMoteA.setVisible(false);
      this.bowMoteB.setVisible(false);
      this.updateFallbackHeroSprite(hero, elapsedTime, moving, jumpHeight, depth);
    }

    // Crisp overhead HP bar + golden Level badge
    this.hpGraphics.clear();
    const barW = 46;
    const barH = 5.5;
    const bx = hero.x - barW / 2 + 5;
    const by = hero.y - (this.hasArticulatedParts ? 82 : 44) - jumpHeight;
    const ratio = hero.maxHp > 0 ? Math.max(0, Math.min(1, hero.hp / hero.maxHp)) : 0;

    this.hpGraphics.fillStyle(0x0f172a, 0.9);
    this.hpGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    if (ratio > 0) {
      this.hpGraphics.fillStyle(ratio > 0.35 ? 0x4ade80 : 0xf97316, 1);
      this.hpGraphics.fillRect(bx, by, Math.max(1, barW * ratio), barH);
    }
    this.hpGraphics.lineStyle(1, sealTint, 0.95);
    this.hpGraphics.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);

    this.levelBadgeBg
      .setVisible(true)
      .setStrokeStyle(1.8, sealTint, 1)
      .setPosition(bx - 9, by + barH / 2);
    this.levelText.setVisible(true).setPosition(bx - 9, by + barH / 2);
    this.respawnText.setVisible(false);
  }

  public destroy(): void {
    this.shadow.destroy();
    this.auraGlow.destroy();
    this.auraSealContainer.destroy(true);
    this.rigContainer.destroy(true);
    this.bowMoteA.destroy();
    this.bowMoteB.destroy();
    this.memorialSprite.destroy();
    this.fallbackSprite.destroy();
    this.beaconGraphics.destroy();
    this.hpGraphics.destroy();
    this.levelBadgeBg.destroy();
    this.levelText.destroy();
    this.respawnText.destroy();
  }

  private configureHeroRig(heroId: HeroId): void {
    this.currentHeroId = heroId;
    const isRoland = heroId === 'sir_roland';
    const isIgnis = heroId === 'ignis';

    const requiredKeys = isRoland
      ? [
          'hero.roland_body',
          'hero.roland_cape',
          'hero.roland_leg',
          'hero.roland_shield',
          'hero.roland_sword',
        ]
      : isIgnis
        ? ['hero.ignis_body', 'hero.ignis_cape', 'hero.ignis_leg', 'hero.ignis_staff']
        : [
            'hero.lyra_body',
            'hero.lyra_cape',
            'hero.lyra_leg',
            'hero.lyra_bow',
            'hero.lyra_arrow_charge',
          ];

    this.hasArticulatedParts = requiredKeys.every((k) => this.scene.textures.exists(k));

    if (this.hasArticulatedParts) {
      const cal = getHeroCalibration(heroId);
      const bodyKey = isRoland
        ? 'hero.roland_body'
        : isIgnis
          ? 'hero.ignis_body'
          : 'hero.lyra_body';
      const capeKey = isRoland
        ? 'hero.roland_cape'
        : isIgnis
          ? 'hero.ignis_cape'
          : 'hero.lyra_cape';
      const legKey = isRoland
        ? 'hero.roland_leg'
        : isIgnis
          ? 'hero.ignis_leg'
          : 'hero.lyra_leg';

      this.bodyPart.setTexture(bodyKey).setPosition(cal.bodyX, cal.bodyY);
      this.capePart
        .setTexture(capeKey)
        .setOrigin(cal.capeOriginX, cal.capeOriginY)
        .setPosition(cal.capeX, cal.capeY);
      this.legBackPart.setTexture(legKey).setPosition(cal.legBackX, cal.legY);
      this.legFrontPart.setTexture(legKey).setPosition(cal.legFrontX, cal.legY);

      this.swordPart.setVisible(false);
      this.shieldPart.setVisible(false);
      this.bowPart.setVisible(false);
      this.arrowChargePart.setVisible(false);
      this.staffPart.setVisible(false);
      this.staffFlameGlow.setVisible(false);

      if (isRoland) {
        this.swordPart
          .setTexture('hero.roland_sword')
          .setOrigin(cal.swordOriginX, cal.swordOriginY)
          .setPosition(cal.swordX, cal.swordY)
          .setVisible(true);
        this.shieldPart
          .setTexture('hero.roland_shield')
          .setPosition(cal.shieldX, cal.shieldY)
          .setVisible(true);
      } else if (isIgnis) {
        this.staffPart
          .setTexture('hero.ignis_staff')
          .setOrigin(cal.staffOriginX, cal.staffOriginY)
          .setPosition(cal.staffX, cal.staffY)
          .setVisible(true);
        this.staffFlameGlow.setVisible(true);
      } else {
        this.bowPart
          .setTexture('hero.lyra_bow')
          .setPosition(cal.bowX, cal.bowY)
          .setVisible(true);
        this.arrowChargePart
          .setTexture('hero.lyra_arrow_charge')
          .setPosition(cal.bowX, cal.bowY)
          .setVisible(false);
      }
    } else {
      const resolved = resolveUnitTexture(this.scene, `hero.${heroId}`);
      this.isFallbackSheet = resolved.isSheet;
      this.fallbackSprite.anims.stop();
      this.fallbackSprite.setTexture(resolved.texKey);
    }
  }

  private updateArticulatedRig(
    hero: RenderHero,
    t: number,
    moving: boolean,
    jumpHeight: number,
    skillProgress: number,
    depth: number,
  ): void {
    const isRoland = hero.heroId === 'sir_roland';
    const isIgnis = hero.heroId === 'ignis';
    const cal = getHeroCalibration(hero.heroId);
    const facingSign = this.facingRight ? 1 : -1;

    // Base breathing & sprint stride
    const strideFreq = isRoland ? 12 : 14.5;
    const stride = moving ? Math.sin(t * strideFreq) : 0;
    const strideBob = moving ? Math.abs(Math.sin(t * strideFreq)) * 5 : Math.sin(t * 3.0) * 1.8;

    let rigLean = moving ? 0.14 : 0;
    let lungeX = 0;

    // Leg articulation
    if (this.skillTimer > 0) {
      // Heroic airborne tuck
      this.legFrontPart.setRotation(-0.42);
      this.legBackPart.setRotation(0.35);
    } else if (moving) {
      this.legFrontPart.setRotation(stride * 0.62);
      this.legBackPart.setRotation(-stride * 0.62);
    } else {
      this.legFrontPart.setRotation(0);
      this.legBackPart.setRotation(0);
    }

    // Cape fluid billowing
    const capeBaseRot = moving ? 0.36 : 0.04;
    const capeWave = Math.sin(t * (moving ? 14 : 3.4)) * (moving ? 0.16 : 0.08);
    this.capePart.setRotation(capeBaseRot + capeWave);
    this.capePart.setScale(moving ? 1.12 : 1.0, 1.0 + Math.sin(t * 4.5) * 0.03);

    // Body breathing
    this.bodyPart.setPosition(cal.bodyX, cal.bodyY - strideBob * 0.5);

    if (isRoland) {
      this.bowMoteA.setVisible(false);
      this.bowMoteB.setVisible(false);

      let swordRot = -0.08 + Math.sin(t * 2.6) * 0.06;
      let swordOffX = 0;
      let swordOffY = 0;
      let shieldOffX = moving ? 6 : 0;
      let shieldOffY = 0;
      let shieldRot = moving ? 0.08 : 0;

      if (this.skillTimer > 0) {
        // BASTION SLAM: blazing gold airborne raise -> massive overhead slam!
        const blazing = skillProgress > 0.12 && skillProgress < 0.88;
        this.bodyPart.setTint(blazing ? 0xfef9c3 : 0xffffff);
        this.swordPart.setTint(0xfef08a);
        this.shieldPart.setTint(0xfef08a);

        if (skillProgress < 0.68) {
          const raise = Math.min(1, skillProgress / 0.45);
          swordRot = Phaser.Math.Linear(-0.1, -1.9, raise);
          swordOffY = -12 * raise;
          shieldOffY = -10 * raise;
          rigLean = -0.14 * raise;
        } else {
          const slam = (skillProgress - 0.68) / 0.32;
          swordRot = Phaser.Math.Linear(-1.9, 1.75, Math.min(1, slam * 1.4));
          rigLean = 0.24;
          swordOffX = 16;
        }
      } else {
        this.bodyPart.clearTint();
        this.swordPart.clearTint();
        this.shieldPart.clearTint();

        if (this.attackTimer > 0) {
          const p = 1 - this.attackTimer / this.attackDuration;
          if (this.comboIndex === 0) {
            // Combo 1: Heavy Overhead 210° Cleave
            if (p < 0.3) {
              const u = p / 0.3;
              swordRot = Phaser.Math.Linear(-0.1, -1.75, u);
              rigLean = -0.14 * u;
            } else if (p < 0.68) {
              const u = (p - 0.3) / 0.38;
              const ease = u * u * (3 - 2 * u);
              swordRot = Phaser.Math.Linear(-1.75, 1.9, ease);
              rigLean = Phaser.Math.Linear(-0.14, 0.22, ease);
              lungeX = Math.sin(u * Math.PI) * 10;
              swordOffX = 14 * ease;

              if (!this.cleaveFiredForAttack && u >= 0.32) {
                this.cleaveFiredForAttack = true;
                this.vfx.spawnHeroCleave(
                  hero.x,
                  hero.y - 28,
                  this.attackAngle,
                  0xfbbf24,
                  0.66,
                  false,
                );
              }
            } else {
              const u = (p - 0.68) / 0.32;
              swordRot = Phaser.Math.Linear(1.9, -0.08, u);
              rigLean = Phaser.Math.Linear(0.22, 0, u);
            }
          } else {
            // Combo 2: Shield Bash + Upward Cross-Slash
            if (p < 0.36) {
              const u = p / 0.36;
              const punch = Math.sin(u * Math.PI);
              shieldOffX = 24 * punch;
              shieldRot = -0.18 * punch;
              swordRot = 1.45 * u;
              lungeX = 7 * punch;
              if (!this.bashRingFiredForAttack && u >= 0.45) {
                this.bashRingFiredForAttack = true;
                this.vfx.spawnRing(
                  hero.x + facingSign * 26,
                  hero.y - 26,
                  0xfde047,
                  32,
                  0.22,
                  0.88,
                );
              }
            } else if (p < 0.74) {
              const u = (p - 0.36) / 0.38;
              const ease = 1 - Math.pow(1 - u, 2);
              swordRot = Phaser.Math.Linear(1.5, -1.45, ease);
              rigLean = 0.16 * (1 - u);
              swordOffX = 12 * Math.sin(u * Math.PI);
              if (!this.cleaveFiredForAttack && u >= 0.25) {
                this.cleaveFiredForAttack = true;
                this.vfx.spawnHeroCleave(
                  hero.x,
                  hero.y - 28,
                  this.attackAngle,
                  0xfef08a,
                  0.62,
                  true,
                );
              }
            } else {
              const u = (p - 0.74) / 0.26;
              swordRot = Phaser.Math.Linear(-1.45, -0.08, u);
            }
          }
        }
      }

      this.swordPart
        .setPosition(cal.swordX + swordOffX, cal.swordY - strideBob * 0.5 + swordOffY)
        .setRotation(swordRot);
      this.shieldPart
        .setPosition(cal.shieldX + shieldOffX, cal.shieldY - strideBob * 0.4 + shieldOffY)
        .setRotation(shieldRot);
    } else if (isIgnis) {
      // IGNIS — Pyromancer Staff Cast & Phoenix Nova Leap
      this.bowMoteA.setVisible(false);
      this.bowMoteB.setVisible(false);

      let staffRot = 0.08 + Math.sin(t * 2.8) * 0.06;
      let staffOffX = 0;
      let staffOffY = 0;
      let flameScale = 0.72 + Math.sin(t * 7.5) * 0.12;

      if (this.skillTimer > 0) {
        // Blazing white-orange airborne Phoenix Nova cast!
        this.bodyPart.setTint(skillProgress < 0.85 ? 0xfed7aa : 0xffffff);
        staffRot = Phaser.Math.Linear(-0.55, 0.55, Math.min(1, skillProgress * 1.4));
        staffOffY = -14 * Math.sin(skillProgress * Math.PI);
        flameScale = 1.45 + Math.sin(skillProgress * Math.PI) * 0.55;
      } else {
        this.bodyPart.clearTint();
        if (this.attackTimer > 0) {
          const p = 1 - this.attackTimer / this.attackDuration;
          if (p < 0.42) {
            const u = p / 0.42;
            staffRot = Phaser.Math.Linear(0.08, -0.45, u);
            staffOffY = -10 * u;
            flameScale = 0.85 + u * 0.65;
          } else {
            const u = (p - 0.42) / 0.58;
            const snap = Math.sin(u * Math.PI);
            staffRot = Phaser.Math.Linear(-0.45, 0.52, Math.min(1, u * 1.6));
            staffOffX = 12 * snap;
            flameScale = 1.4 - u * 0.65;
            if (!this.cleaveFiredForAttack) {
              this.cleaveFiredForAttack = true;
              const tipX = hero.x + facingSign * 22;
              const tipY = hero.y - 52;
              this.vfx.spawnRing(tipX, tipY, 0xf97316, 26, 0.22, 0.92);
              this.vfx.spawnBurst(tipX, tipY, {
                count: 6,
                color: 0xfef08a,
                texture: 'vfx.spark',
                speedMin: 40,
                speedMax: 115,
                scaleStart: 0.42,
                scaleEnd: 0.04,
                duration: 0.24,
                gravity: -20,
                additive: true,
                angleCenter: this.attackAngle,
                angleSpread: 0.9,
              });
            }
          }
        }
      }

      const sx = cal.staffX + staffOffX;
      const sy = cal.staffY - strideBob * 0.45 + staffOffY;
      this.staffPart.setPosition(sx, sy).setRotation(staffRot);
      // Position ADD flame glow cleanly at the top flame cradle of Ignis's staff
      const tipOffX = Math.sin(staffRot) * 56;
      const tipOffY = -Math.cos(staffRot) * 56;
      this.staffFlameGlow
        .setVisible(true)
        .setPosition(sx + tipOffX, sy + tipOffY)
        .setTint(this.skillTimer > 0 ? 0xfef08a : 0xf97316)
        .setScale(flameScale)
        .setAlpha(0.72 + Math.sin(t * 11) * 0.2);
    } else {
      // LYRA — Elven Starlight Arcane Archer
      let localBowAngle = Math.sin(t * 2.4) * 0.05;
      let bowRecoilX = 0;

      if (this.skillTimer > 0) {
        // Aim blazing arcane bow skyward during Starfall Volley leap
        localBowAngle = -1.2;
        this.bodyPart.setTint(0xe0f2fe);
        this.arrowChargePart
          .setVisible(skillProgress < 0.6)
          .setPosition(cal.bowX + 4, cal.bowY - 12)
          .setRotation(localBowAngle)
          .setScale(0.95 + Math.sin(skillProgress * Math.PI) * 0.45)
          .setAlpha(0.95);
      } else {
        this.bodyPart.clearTint();

        if (this.attackTimer > 0) {
          const p = 1 - this.attackTimer / this.attackDuration;
          // Convert world attackAngle into container-local angle (mirrored if facing left)
          const rawLocal = this.facingRight
            ? this.attackAngle
            : Phaser.Math.Angle.Wrap(Math.PI - this.attackAngle);
          localBowAngle = Phaser.Math.Clamp(rawLocal, -1.15, 1.15);

          if (p < 0.5) {
            // Draw taut & charge glowing cyan starlight arrow on bowstring
            const draw = p / 0.5;
            bowRecoilX = -3 * draw;
            this.arrowChargePart
              .setVisible(true)
              .setPosition(
                cal.bowX - Math.cos(localBowAngle) * (8 * draw),
                cal.bowY - strideBob * 0.4 - Math.sin(localBowAngle) * (8 * draw),
              )
              .setRotation(localBowAngle)
              .setScale(0.35 + draw * 0.8, 0.5 + draw * 0.55)
              .setAlpha(0.55 + draw * 0.45);
          } else {
            // Release snap + bow recoil + cyan wind-ring at bow tip!
            const rel = (p - 0.5) / 0.5;
            bowRecoilX = -7 * Math.sin(rel * Math.PI);
            this.arrowChargePart
              .setVisible(rel < 0.35)
              .setPosition(
                cal.bowX + Math.cos(localBowAngle) * (24 * rel),
                cal.bowY - strideBob * 0.4 + Math.sin(localBowAngle) * (24 * rel),
              )
              .setRotation(localBowAngle)
              .setAlpha(1 - rel * 2.5);

            if (!this.cleaveFiredForAttack) {
              this.cleaveFiredForAttack = true;
              const tipX = hero.x + Math.cos(this.attackAngle) * 24;
              const tipY = hero.y - 36 + Math.sin(this.attackAngle) * 18;
              this.vfx.spawnRing(tipX, tipY, 0x38bdf8, 22, 0.2, 0.9);
            }
          }
        } else {
          this.arrowChargePart.setVisible(false);
        }
      }

      this.bowPart
        .setPosition(cal.bowX + bowRecoilX, cal.bowY - strideBob * 0.4)
        .setRotation(localBowAngle);

      // 2 glowing cyan starlight motes orbiting Lyra's bow!
      const bowWorldX = hero.x + facingSign * 14;
      const bowWorldY = hero.y - 38 - jumpHeight;
      this.bowMoteA
        .setVisible(true)
        .setPosition(
          bowWorldX + Math.cos(t * 3.4) * 16,
          bowWorldY + Math.sin(t * 3.4) * 9,
        )
        .setDepth(depth + 1);
      this.bowMoteB
        .setVisible(true)
        .setPosition(
          bowWorldX + Math.cos(t * 3.4 + Math.PI) * 16,
          bowWorldY + Math.sin(t * 3.4 + Math.PI) * 9,
        )
        .setDepth(depth + 1);
    }

    this.rigContainer
      .setVisible(true)
      .setPosition(hero.x + facingSign * lungeX, hero.y + 12 - jumpHeight)
      .setScale(facingSign * cal.rigScale, cal.rigScale)
      .setRotation(facingSign * rigLean)
      .setDepth(depth);
  }

  private updateFallbackHeroSprite(
    hero: RenderHero,
    elapsedTime: number,
    moving: boolean,
    jumpHeight: number,
    depth: number,
  ): void {
    const assetKey = `hero.${hero.heroId}`;
    if (this.isFallbackSheet) {
      const attackAnimKey = unitAnimKey(assetKey, 'attack');
      const isFinishingAttack =
        this.fallbackSprite.anims.currentAnim?.key === attackAnimKey &&
        this.fallbackSprite.anims.isPlaying;

      if (hero.attacking || this.attackTimer > 0) {
        playUnitAnim(this.scene, this.fallbackSprite, assetKey, 'attack', {
          restartIfFinished: true,
        });
      } else if (moving) {
        playUnitAnim(this.scene, this.fallbackSprite, assetKey, 'walk');
      } else if (!isFinishingAttack) {
        playUnitAnim(this.scene, this.fallbackSprite, assetKey, 'idle');
      }
    }

    const bob = this.isFallbackSheet ? 0 : Math.sin(elapsedTime * 4) * 2;
    this.fallbackSprite
      .setVisible(true)
      .setPosition(hero.x, hero.y - bob - jumpHeight)
      .setFlipX(!this.facingRight)
      .setScale(this.isFallbackSheet ? 1.08 : 0.66)
      .setAlpha(1)
      .clearTint()
      .setDepth(depth);
  }

  private drawMoveBeacon(heroId: HeroId, t: number): void {
    this.beaconGraphics.clear();
    if (!this.beaconTarget) return;

    const { x, y } = this.beaconTarget;
    const color = getHeroAccentColor(heroId);
    const pulse = 0.5 + 0.5 * Math.sin(t * 8);
    const r = 16 + pulse * 5;

    // Pulsing ellipse rally ring
    this.beaconGraphics.lineStyle(2.5, color, 0.72 + pulse * 0.28);
    this.beaconGraphics.strokeEllipse(x, y + 6, r * 2, r * 1.1);
    this.beaconGraphics.lineStyle(1.5, 0xffffff, 0.6);
    this.beaconGraphics.strokeEllipse(x, y + 6, r * 1.15, r * 0.64);

    // Bouncing downward rally chevron above destination
    const bob = Math.sin(t * 9) * 4;
    const cy = y - 14 + bob;
    this.beaconGraphics.lineStyle(3, color, 0.95);
    this.beaconGraphics.beginPath();
    this.beaconGraphics.moveTo(x - 8, cy - 6);
    this.beaconGraphics.lineTo(x, cy + 2);
    this.beaconGraphics.lineTo(x + 8, cy - 6);
    this.beaconGraphics.strokePath();
  }
}

// ============================================================================
// POOLED PROJECTILES WITH TAPERING RIBBON TRAILS
// ============================================================================

interface ProjectileVisual {
  sprite: Phaser.GameObjects.Image;
  startX: number;
  startY: number;
  totalDist: number;
  kind: RenderProjectile['kind'];
  isWildfire?: boolean;
  trail: Vec2[];
}

const MAX_TRAIL_POINTS = 7;

export class ProjectileViewManager {
  private readonly scene: Phaser.Scene;
  private readonly vfx: VfxPool;
  private readonly active = new Map<string, ProjectileVisual>();
  private readonly freePool: Phaser.GameObjects.Image[] = [];
  private readonly seenLightningIds = new Set<string>();
  private readonly wildfireProjectileIds = new Set<string>();
  private readonly trailGraphics: Phaser.GameObjects.Graphics;
  private readonly glowTrailGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, vfx: VfxPool) {
    this.scene = scene;
    this.vfx = vfx;

    this.trailGraphics = scene.add.graphics().setDepth(DEPTH_PROJECTILE_TRAILS);
    this.glowTrailGraphics = scene.add
      .graphics()
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_PROJECTILE_TRAILS + 0.5);

    for (let i = 0; i < 60; i++) {
      const sprite = scene.add
        .image(0, 0, 'proj.arrow')
        .setDepth(DEPTH_PROJECTILES)
        .setVisible(false);
      this.freePool.push(sprite);
    }
  }

  /**
   * Tags an `acid_flask` projectile fired by `alchemist_4b` (Wildfire Chemist)
   * so its flight trail and impact detonation emit fiery amber-green wildfire VFX.
   */
  public markWildfireProjectile(projectileId: string): void {
    this.wildfireProjectileIds.add(projectileId);
  }

  public sync(projectiles: ReadonlyArray<RenderProjectile>): void {
    const seen = new Set<string>();
    this.trailGraphics.clear();
    this.glowTrailGraphics.clear();

    for (const proj of projectiles) {
      seen.add(proj.instanceId);

      // Tesla chain lightning is rendered via jagged ADD arc VFX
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
          isWildfire: this.wildfireProjectileIds.has(proj.instanceId),
          trail: [],
        };
        this.active.set(proj.instanceId, vis);
      }

      let drawY = proj.y;
      let scale = 0.5;
      let rotation = proj.angle;

      if (proj.kind === 'cannonball' || proj.kind === 'acid_flask') {
        const remainingDist = Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y);
        const progress = Math.max(0, Math.min(1, 1 - remainingDist / vis.totalDist));
        const arcLift = Math.sin(progress * Math.PI) * Math.min(64, vis.totalDist * 0.26);
        drawY -= arcLift;
        scale =
          (proj.kind === 'acid_flask' ? 0.65 : 0.44) + Math.sin(progress * Math.PI) * 0.22;
        rotation = progress * Math.PI * (proj.kind === 'acid_flask' ? 3.5 : 3);
        if (Math.random() < 0.42) {
          const isAcid = proj.kind === 'acid_flask';
          const wildfireSpark = isAcid && vis.isWildfire && Math.random() < 0.55;
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 1,
            color: wildfireSpark ? 0xf97316 : isAcid ? 0x4ade80 : 0xf97316,
            texture: wildfireSpark ? 'vfx.spark' : isAcid ? 'vfx.circle' : 'vfx.spark',
            speedMin: 8,
            speedMax: 24,
            scaleStart: wildfireSpark ? 0.26 : isAcid ? 0.16 : 0.26,
            scaleEnd: 0.04,
            duration: 0.22,
            gravity: wildfireSpark ? -14 : isAcid ? 30 : -15,
            additive: true,
          });
        }
      } else if (proj.kind === 'sun_beam') {
        scale = 0.82;
        if (Math.random() < 0.6) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 1,
            color: 0xfef08a,
            texture: 'vfx.spark',
            speedMin: 8,
            speedMax: 28,
            scaleStart: 0.3,
            scaleEnd: 0.04,
            duration: 0.2,
            gravity: 0,
            additive: true,
          });
        }
      } else if (proj.kind === 'meteor') {
        scale = 0.88;
        if (Math.random() < 0.7) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 2,
            color: 0xfb923c,
            texture: 'vfx.spark',
            speedMin: 12,
            speedMax: 42,
            scaleStart: 0.44,
            scaleEnd: 0.05,
            duration: 0.24,
            gravity: -20,
            additive: true,
          });
        }
      } else if (proj.kind === 'fireball') {
        scale = 0.62;
        if (Math.random() < 0.6) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 2,
            color: Math.random() < 0.5 ? 0xf97316 : 0xfef08a,
            texture: 'vfx.spark',
            speedMin: 10,
            speedMax: 36,
            scaleStart: 0.34,
            scaleEnd: 0.04,
            duration: 0.22,
            gravity: -18,
            additive: true,
          });
        }
      } else if (proj.kind === 'magic_bolt' || proj.kind === 'frost_bolt') {
        scale = 0.48;
        if (Math.random() < 0.35) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 1,
            color: proj.kind === 'frost_bolt' ? 0x7dd3fc : 0xd8b4fe,
            texture: 'vfx.spark',
            speedMin: 6,
            speedMax: 20,
            scaleStart: 0.22,
            scaleEnd: 0.03,
            duration: 0.2,
            gravity: 0,
            additive: true,
          });
        }
      } else if (proj.kind === 'venom_arrow') {
        scale = 0.5;
        if (Math.random() < 0.28) {
          this.vfx.spawnBurst(proj.x, drawY, {
            count: 1,
            color: 0x4ade80,
            texture: 'vfx.circle',
            speedMin: 5,
            speedMax: 16,
            scaleStart: 0.14,
            scaleEnd: 0.02,
            duration: 0.22,
            gravity: 35,
            additive: true,
          });
        }
      } else {
        scale = 0.5;
      }

      // Append position to ribbon trail buffer
      const lastPt = vis.trail[vis.trail.length - 1];
      if (!lastPt || Math.hypot(proj.x - lastPt.x, drawY - lastPt.y) >= 3) {
        vis.trail.push({ x: proj.x, y: drawY });
        if (vis.trail.length > MAX_TRAIL_POINTS) {
          vis.trail.shift();
        }
      }

      this.drawRibbonTrail(vis);

      vis.sprite
        .setPosition(proj.x, drawY)
        .setRotation(rotation)
        .setScale(scale);
    }

    // Recycle completed projectiles
    for (const [id, vis] of this.active) {
      if (!seen.has(id)) {
        if (vis.kind === 'cannonball') {
          this.vfx.spawnExplosion(vis.sprite.x, vis.sprite.y, 62);
          this.scene.cameras.main.shake(95, 0.003);
        } else if (vis.kind === 'meteor') {
          this.vfx.spawnExplosion(vis.sprite.x, vis.sprite.y, 108);
          this.scene.cameras.main.shake(190, 0.0065);
        } else if (vis.kind === 'fireball') {
          this.vfx.spawnRing(vis.sprite.x, vis.sprite.y, 0xf97316, 46, 0.3, 0.9);
          this.vfx.spawnBurst(vis.sprite.x, vis.sprite.y, {
            count: 10,
            color: 0xf97316,
            texture: 'vfx.spark',
            speedMin: 45,
            speedMax: 135,
            scaleStart: 0.44,
            scaleEnd: 0.06,
            duration: 0.32,
            gravity: -15,
            additive: true,
          });
        } else if (vis.kind === 'frost_bolt') {
          this.vfx.spawnFrostImpact(vis.sprite.x, vis.sprite.y, 48);
        } else if (vis.kind === 'acid_flask') {
          this.vfx.spawnAcidSplash(
            vis.sprite.x,
            vis.sprite.y,
            vis.isWildfire ? 68 : 58,
            Boolean(vis.isWildfire),
          );
          this.wildfireProjectileIds.delete(id);
        } else if (vis.kind === 'sun_beam') {
          this.vfx.spawnSunImpact(vis.sprite.x, vis.sprite.y, 48);
        }
        vis.sprite.setVisible(false);
        vis.trail.length = 0;
        this.freePool.push(vis.sprite);
        this.active.delete(id);
      }
    }

    if (this.seenLightningIds.size > 128) {
      for (const id of this.seenLightningIds) {
        if (!seen.has(id)) this.seenLightningIds.delete(id);
      }
    }
    if (this.wildfireProjectileIds.size > 128) {
      for (const id of this.wildfireProjectileIds) {
        if (!seen.has(id)) this.wildfireProjectileIds.delete(id);
      }
    }
  }

  public destroy(): void {
    this.trailGraphics.destroy();
    this.glowTrailGraphics.destroy();
    for (const vis of this.active.values()) {
      vis.sprite.destroy();
    }
    for (const sprite of this.freePool) {
      sprite.destroy();
    }
    this.active.clear();
    this.freePool.length = 0;
    this.seenLightningIds.clear();
    this.wildfireProjectileIds.clear();
  }

  private drawRibbonTrail(vis: ProjectileVisual): void {
    const pts = vis.trail;
    if (pts.length < 2) return;

    let color = 0xf8fafc;
    let maxW = 2.4;
    let maxA = 0.52;
    let additive = true;

    switch (vis.kind) {
      case 'arrow':
        color = 0xf8fafc;
        maxW = 2.4;
        maxA = 0.55;
        additive = true;
        break;
      case 'venom_arrow':
        color = 0x4ade80;
        maxW = 3.2;
        maxA = 0.72;
        additive = true;
        break;
      case 'magic_bolt':
        color = 0xc084fc;
        maxW = 4.6;
        maxA = 0.78;
        additive = true;
        break;
      case 'frost_bolt':
        color = 0x38bdf8;
        maxW = 4.6;
        maxA = 0.78;
        additive = true;
        break;
      case 'cannonball':
        color = 0x57534e;
        maxW = 6.0;
        maxA = 0.45;
        additive = false;
        break;
      case 'meteor':
        color = 0xf97316;
        maxW = 11.5;
        maxA = 0.85;
        additive = true;
        break;
      case 'fireball':
        color = 0xf97316;
        maxW = 7.2;
        maxA = 0.84;
        additive = true;
        break;
      case 'acid_flask':
        color = vis.isWildfire ? 0xf97316 : 0x4ade80;
        maxW = vis.isWildfire ? 5.2 : 4.4;
        maxA = vis.isWildfire ? 0.82 : 0.72;
        additive = true;
        break;
      case 'sun_beam':
        color = 0xfbbf24;
        maxW = 6.8;
        maxA = 0.92;
        additive = true;
        break;
      default:
        break;
    }

    const g = additive ? this.glowTrailGraphics : this.trailGraphics;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!a || !b) continue;
      const frac = (i + 1) / pts.length;
      g.lineStyle(Math.max(1, maxW * frac), color, maxA * frac);
      g.lineBetween(a.x, a.y, b.x, b.y);
      if (vis.kind === 'meteor' || vis.kind === 'fireball' || vis.kind === 'sun_beam') {
        const coreW = vis.kind === 'meteor' ? 4.5 : vis.kind === 'sun_beam' ? 3.2 : 2.8;
        const coreCol = vis.kind === 'sun_beam' ? 0xffffff : 0xfef08a;
        g.lineStyle(Math.max(1, coreW * frac), coreCol, 0.94 * frac);
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
    }
  }
}

// ============================================================================
// INTERACTIVE MAP LANDMARK VIEW
// ============================================================================

export class LandmarkView {
  private readonly scene: Phaser.Scene;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly readyRing: Phaser.GameObjects.Image;
  private readonly auraGlow: Phaser.GameObjects.Image;
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly badgeBg: Phaser.GameObjects.Rectangle;
  private readonly badgeText: Phaser.GameObjects.Text;
  private currentId: string | null = null;
  private lastLandmark: LandmarkSnapshot | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.shadow = scene.add
      .image(0, 0, 'vfx.shadow')
      .setScale(1.1, 0.9)
      .setAlpha(0.5)
      .setDepth(DEPTH_SHADOWS)
      .setVisible(false);

    this.readyRing = scene.add
      .image(0, 0, 'vfx.ring')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfbbf24)
      .setScale(1.35, 0.8)
      .setDepth(DEPTH_SHADOWS + 1.2)
      .setVisible(false);

    this.auraGlow = scene.add
      .image(0, 0, 'vfx.soft_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfbbf24)
      .setScale(1.2)
      .setDepth(DEPTH_SHADOWS + 1.5)
      .setVisible(false);

    this.sprite = scene.add
      .image(0, 0, 'tower.slot')
      .setOrigin(0.5, 0.78)
      .setVisible(false);

    this.nameText = scene.add
      .text(0, 0, '', {
        fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fef3c7',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH_HP_BARS + 3)
      .setVisible(false);

    this.badgeBg = scene.add
      .rectangle(0, 0, 68, 18, 0x0f172a, 0.88)
      .setStrokeStyle(1.4, 0xfbbf24, 0.9)
      .setDepth(DEPTH_HP_BARS + 2)
      .setVisible(false);

    this.badgeText = scene.add
      .text(0, 0, '', {
        fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
        fontSize: '10.5px',
        fontStyle: 'bold',
        color: '#fef08a',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH_HP_BARS + 3)
      .setVisible(false);
  }

  public refreshLanguage(): void {
    if (this.lastLandmark) {
      this.updateLabels(this.lastLandmark);
    }
  }

  public sync(landmark: LandmarkSnapshot | null, elapsedTime: number): void {
    this.lastLandmark = landmark;
    if (!landmark) {
      this.setVisible(false);
      return;
    }

    const { texKey, accent } = this.resolveLandmarkStyle(landmark.kind);
    if (this.currentId !== landmark.id) {
      this.currentId = landmark.id;
      this.sprite.setTexture(texKey);
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.5);
    const depth = yDepth(DEPTH_TOWERS_BASE, landmark.y);
    const tex = this.scene.textures.get(texKey);
    const srcW = tex?.getSourceImage()?.width ?? 160;
    const baseScale = 96 / Math.max(64, srcW);

    const isActive = landmark.activeRemaining > 0;
    const isReady = landmark.ready;

    this.shadow
      .setVisible(true)
      .setPosition(landmark.x, landmark.y + 18);

    this.readyRing
      .setVisible(isReady || isActive)
      .setPosition(landmark.x, landmark.y + 12)
      .setTint(isActive ? accent : 0xfbbf24)
      .setScale(
        (isActive ? 1.55 : 1.32) + pulse * 0.14,
        (isActive ? 0.92 : 0.78) + pulse * 0.08,
      )
      .setAlpha(isActive ? 0.8 + pulse * 0.2 : 0.45 + pulse * 0.35);

    this.auraGlow
      .setVisible(true)
      .setPosition(landmark.x, landmark.y - 6)
      .setTint(accent)
      .setScale(isActive ? 1.5 + pulse * 0.25 : 1.0 + pulse * 0.12)
      .setAlpha(isActive ? 0.65 + pulse * 0.25 : isReady ? 0.28 + pulse * 0.16 : 0.1);

    const activeScalePulse = isActive ? 1 + Math.sin(elapsedTime * 10) * 0.04 : 1;
    this.sprite
      .setVisible(true)
      .setPosition(landmark.x, landmark.y + 16)
      .setScale(baseScale * activeScalePulse)
      .setTint(isReady || isActive ? 0xffffff : 0x94a3b8)
      .setDepth(depth);

    this.updateLabels(landmark, accent);
  }

  public destroy(): void {
    this.shadow.destroy();
    this.readyRing.destroy();
    this.auraGlow.destroy();
    this.sprite.destroy();
    this.nameText.destroy();
    this.badgeBg.destroy();
    this.badgeText.destroy();
  }

  private updateLabels(landmark: LandmarkSnapshot, accentOverride?: number): void {
    const accent = accentOverride ?? this.resolveLandmarkStyle(landmark.kind).accent;
    const isActive = landmark.activeRemaining > 0;
    const isReady = landmark.ready;

    const localizedName = getLandmarkText(landmark.kind).name;
    this.nameText
      .setVisible(true)
      .setPosition(landmark.x, landmark.y - 54)
      .setText(localizedName);

    let label =
      landmark.cost > 0
        ? tStatic('common.goldValue', { gold: landmark.cost })
        : tStatic('common.free');
    let borderColor = 0xfbbf24;
    let textColor = '#fef08a';
    if (isActive) {
      label = tStatic('common.secondsShort', { sec: Math.ceil(landmark.activeRemaining) });
      borderColor = accent;
      textColor = '#6ee7b7';
    } else if (!isReady) {
      label = tStatic('common.secondsShort', { sec: Math.ceil(landmark.cooldownRemaining) });
      borderColor = 0x64748b;
      textColor = '#cbd5e1';
    }

    const pillW = Math.max(58, label.length * 7.5 + 16);
    this.badgeBg
      .setVisible(true)
      .setSize(pillW, 18)
      .setPosition(landmark.x, landmark.y + 28)
      .setStrokeStyle(1.4, borderColor, 0.92);
    this.badgeText
      .setVisible(true)
      .setPosition(landmark.x, landmark.y + 28)
      .setText(label)
      .setColor(textColor);
  }

  private setVisible(v: boolean): void {
    this.shadow.setVisible(v);
    this.readyRing.setVisible(v);
    this.auraGlow.setVisible(v);
    this.sprite.setVisible(v);
    this.nameText.setVisible(v);
    this.badgeBg.setVisible(v);
    this.badgeText.setVisible(v);
  }

  private resolveLandmarkStyle(kind: LandmarkSnapshot['kind']): {
    texKey: string;
    accent: number;
  } {
    const pick = (preferred: string): string =>
      this.scene.textures.exists(preferred) ? preferred : 'tower.slot';

    switch (kind) {
      case 'scout_windmill':
        return { texKey: pick('landmark.scout_windmill'), accent: 0xfbbf24 };
      case 'royal_ballista':
        return { texKey: pick('landmark.royal_ballista'), accent: 0xfde047 };
      case 'bog_snare':
        return { texKey: pick('landmark.rune_shrine'), accent: 0x10b981 };
      case 'avalanche':
        return { texKey: pick('landmark.rune_shrine'), accent: 0x38bdf8 };
      case 'magma_geyser':
        return { texKey: pick('landmark.rune_shrine'), accent: 0xf97316 };
    }
  }
}

// ============================================================================
// UTILITY GEOMETRY HELPERS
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

export function drawDashedCircle(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  color: number,
  alpha: number,
  lineWidth = 2.5,
  dashPx = 12,
  gapPx = 8,
): void {
  if (radius <= 2) return;
  const circumference = Math.PI * 2 * radius;
  const count = Math.max(12, Math.round(circumference / (dashPx + gapPx)));
  const stepAngle = (Math.PI * 2) / count;
  const dashAngle = stepAngle * (dashPx / (dashPx + gapPx));

  g.lineStyle(lineWidth, color, alpha);
  for (let i = 0; i < count; i++) {
    const startA = i * stepAngle;
    g.beginPath();
    g.arc(cx, cy, radius, startA, startA + dashAngle, false);
    g.strokePath();
  }
}
