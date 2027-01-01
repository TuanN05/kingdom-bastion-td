import Phaser from 'phaser';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  sampleSmoothPath,
  type GameEngineEvent,
  type MapDefinition,
  type Vec2,
} from '@kingdom-bastion/shared';
import type { RenderState } from '../../engine';
import { subscribeLanguage, tStatic } from '../../../i18n';
import { BIOME_PALETTES, type BattleSceneBridge } from '../types';
import { CameraInputController } from '../input/CameraInputController';
import { AmbientWeather } from '../vfx/AmbientWeather';
import { VfxPool } from '../vfx/VfxPool';
import {
  AllyViewManager,
  BuildSlotViewManager,
  EnemyViewManager,
  HeroView,
  LandmarkView,
  ProjectileViewManager,
  TowerViewManager,
  drawDashedCircle,
  drawDashedLine,
} from '../views/EntityViews';
import { BATTLE_SCENE_KEY } from './PreloadScene';

interface PortalVisual {
  x: number;
  y: number;
  dirAngle: number;
  propSprite?: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  sparkTimer: number;
}

interface GateVisual {
  x: number;
  y: number;
  propSprite?: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  torchLeft: Phaser.GameObjects.Image;
  torchRight: Phaser.GameObjects.Image;
  flashTimer: number;
}

const DEPTH_MAP_BG = 0;
const DEPTH_PATH_DECOR = 4;
const DEPTH_PATH_PREVIEW = 8;
const DEPTH_PORTALS = 11;
const DEPTH_TACTICAL_OVERLAY = 62;

export class BattleScene extends Phaser.Scene {
  private bridge: BattleSceneBridge;
  private cameraInput!: CameraInputController;
  private vfx!: VfxPool;
  private weather!: AmbientWeather;

  private slotViews!: BuildSlotViewManager;
  private towerViews!: TowerViewManager;
  private enemyViews!: EnemyViewManager;
  private allyViews!: AllyViewManager;
  private heroView!: HeroView;
  private landmarkView!: LandmarkView;
  private projectileViews!: ProjectileViewManager;

  private pathDecorGraphics!: Phaser.GameObjects.Graphics;
  private pathPreviewGraphics!: Phaser.GameObjects.Graphics;
  private portalDecorGraphics!: Phaser.GameObjects.Graphics;
  private overlayGraphics!: Phaser.GameObjects.Graphics;

  private smoothPaths: Vec2[][] = [];
  private portals: PortalVisual[] = [];
  private gates: GateVisual[] = [];
  private unsubscribeEngine: (() => void) | null = null;
  private unsubscribeLanguage: (() => void) | null = null;

  private lastRenderState: RenderState | null = null;
  private pointerWorld: Vec2 = { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2 };
  private hoveredSlotId: string | null = null;
  private visualTime = 0;
  private lastHeroCalloutAt = -10;
  private lastTowerCalloutAt = -10;

  constructor(bridge: BattleSceneBridge) {
    super({ key: BATTLE_SCENE_KEY });
    this.bridge = bridge;
  }

  public init(data?: { bridge?: BattleSceneBridge }): void {
    if (data?.bridge) {
      this.bridge = data.bridge;
    }
  }

  public create(): void {
    const initialState = this.bridge.engine.getRenderState();
    this.lastRenderState = initialState;
    const map = initialState.map;

    this.cameras.main.setBackgroundColor('#0f172a');

    // Pre-compute canonical quadratic Bezier smoothed paths matching engine + painted maps 1:1
    this.smoothPaths = map.paths.map((p) => sampleSmoothPath(p.waypoints));

    // Map background image
    this.add
      .image(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, map.backgroundKey)
      .setDisplaySize(LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .setDepth(DEPTH_MAP_BG);

    // Decorative subtle path trim, prep-phase path preview, portals, and bastion gate
    this.pathDecorGraphics = this.add.graphics().setDepth(DEPTH_PATH_DECOR);
    this.pathPreviewGraphics = this.add.graphics().setDepth(DEPTH_PATH_PREVIEW);
    this.portalDecorGraphics = this.add.graphics().setDepth(DEPTH_PORTALS + 2);
    this.overlayGraphics = this.add.graphics().setDepth(DEPTH_TACTICAL_OVERLAY);

    this.drawPathOverlay(map);
    this.createPortalsAndGates(map);

    // Sub-managers
    this.vfx = new VfxPool(this);
    this.weather = new AmbientWeather(this, map.biome);
    this.slotViews = new BuildSlotViewManager(this, map.buildSlots);
    this.towerViews = new TowerViewManager(this, this.vfx);
    this.enemyViews = new EnemyViewManager(this, this.vfx);
    this.allyViews = new AllyViewManager(this, this.vfx);
    this.heroView = new HeroView(this, this.vfx);
    this.landmarkView = new LandmarkView(this);
    this.projectileViews = new ProjectileViewManager(this, this.vfx);

    // Camera + PC/Touch input
    this.cameraInput = new CameraInputController(this, {
      onTap: (wx, wy, sx, sy) => this.handleTap(wx, wy, sx, sy),
      onRightClick: () => {
        if (this.bridge.getInteractionMode() !== 'default') {
          this.bridge.resetInteractionMode();
          this.bridge.audio.playSfx('sfx.ui_click');
        }
      },
      onPointerMove: (wx, wy) => {
        this.pointerWorld.x = wx;
        this.pointerWorld.y = wy;
        this.updateHoveredSlot(wx, wy);
      },
    });

    // Subscribe to engine events for instant visual/VFX feedback
    this.unsubscribeEngine = this.bridge.engine.subscribe((event) => {
      this.handleEngineEvent(event);
    });

    // Live mid-battle language updates (EN <-> VI) refresh persistent on-map labels immediately
    this.unsubscribeLanguage = subscribeLanguage(() => {
      this.landmarkView?.refreshLanguage();
    });

    // Initial frame sync
    this.syncFromRenderState(initialState, 0);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanup();
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.cleanup();
    });
  }

  public override update(_time: number, delta: number): void {
    // Clamp max delta to 50ms to prevent tab-switch or pause-resume jumps
    const dt = Math.min(Math.max(delta / 1000, 0), 0.05);
    this.visualTime += dt;

    // Advance core game simulation
    this.bridge.engine.step(dt);

    const state = this.bridge.engine.getRenderState();
    this.lastRenderState = state;

    this.syncFromRenderState(state, dt);
    this.vfx.update(dt);
    this.weather.update(dt);
  }

  public worldToScreen(x: number, y: number): { x: number; y: number } {
    if (!this.cameraInput) {
      return { x, y };
    }
    return this.cameraInput.worldToScreen(x, y);
  }

  private syncFromRenderState(state: RenderState, dt: number): void {
    const occupiedSlots = new Set<string>();
    for (const t of state.towers) {
      occupiedSlots.add(t.slotId);
    }

    const selectedTowerId = this.bridge.getSelectedTowerId();
    const selectedSlotId = this.bridge.getSelectedSlotId();

    this.slotViews.sync(occupiedSlots, selectedSlotId, this.hoveredSlotId, this.visualTime);
    this.towerViews.sync(state.towers, selectedTowerId, state.elapsedTime, dt);
    this.enemyViews.sync(state.enemies, state.elapsedTime, dt);
    this.allyViews.sync(state.allies, state.elapsedTime);
    this.heroView.sync(state.hero, state.elapsedTime, dt);
    this.landmarkView.sync(state.landmark ?? null, this.visualTime);
    this.projectileViews.sync(state.projectiles);
    this.vfx.syncGroundZones(state.groundZones, state.elapsedTime);

    this.updatePortalsAndGates(dt);
    this.updatePrepPathPreview(state);
    this.drawTacticalOverlays(state);
  }

  private handleTap(worldX: number, worldY: number, _screenX: number, _screenY: number): void {
    const mode = this.bridge.getInteractionMode();

    // Targeting modes route directly to ground click handler
    if (mode !== 'default') {
      this.bridge.callbacks.onGroundClick(worldX, worldY);
      return;
    }

    const state = this.lastRenderState ?? this.bridge.engine.getRenderState();

    // 1. Hero hit check
    if (!state.hero.isDead) {
      const heroDist = Math.hypot(worldX - state.hero.x, worldY - state.hero.y);
      if (heroDist <= 38) {
        this.bridge.callbacks.onHeroClick();
        return;
      }
    }

    // 1b. Interactive Map Landmark hit check
    if (state.landmark) {
      const lmDist = Math.hypot(worldX - state.landmark.x, worldY - state.landmark.y);
      if (lmDist <= 48) {
        this.bridge.callbacks.onLandmarkClick?.();
        return;
      }
    }

    // 2. Existing tower hit check (closest within 44px)
    let hitTowerId: string | null = null;
    let hitTowerPos: Vec2 | null = null;
    let bestTowerDist = 44;
    for (const tower of state.towers) {
      const d = Math.hypot(worldX - tower.x, worldY - tower.y);
      if (d < bestTowerDist) {
        bestTowerDist = d;
        hitTowerId = tower.instanceId;
        hitTowerPos = { x: tower.x, y: tower.y };
      }
    }
    if (hitTowerId && hitTowerPos) {
      const screenPos = this.cameraInput.worldToScreen(hitTowerPos.x, hitTowerPos.y);
      this.bridge.callbacks.onTowerClick(hitTowerId, screenPos.x, screenPos.y);
      return;
    }

    // 3. Unoccupied build slot hit check (closest within 46px)
    const occupied = new Set(state.towers.map((t) => t.slotId));
    let hitSlotId: string | null = null;
    let hitSlotPos: Vec2 | null = null;
    let bestSlotDist = 46;
    for (const slot of state.map.buildSlots) {
      if (occupied.has(slot.id)) continue;
      const d = Math.hypot(worldX - slot.x, worldY - slot.y);
      if (d < bestSlotDist) {
        bestSlotDist = d;
        hitSlotId = slot.id;
        hitSlotPos = { x: slot.x, y: slot.y };
      }
    }
    if (hitSlotId && hitSlotPos) {
      const screenPos = this.cameraInput.worldToScreen(hitSlotPos.x, hitSlotPos.y);
      this.bridge.callbacks.onSlotClick(hitSlotId, screenPos.x, screenPos.y);
      return;
    }

    // 4. Open ground click
    this.bridge.callbacks.onGroundClick(worldX, worldY);
  }

  private updateHoveredSlot(worldX: number, worldY: number): void {
    const state = this.lastRenderState;
    if (!state) {
      this.hoveredSlotId = null;
      return;
    }
    const occupied = new Set(state.towers.map((t) => t.slotId));
    let bestId: string | null = null;
    let bestDist = 44;
    for (const slot of state.map.buildSlots) {
      if (occupied.has(slot.id)) continue;
      const d = Math.hypot(worldX - slot.x, worldY - slot.y);
      if (d < bestDist) {
        bestDist = d;
        bestId = slot.id;
      }
    }
    this.hoveredSlotId = bestId;
  }

  private handleEngineEvent(event: GameEngineEvent): void {
    if (!this.vfx) return;

    switch (event.type) {
      case 'TOWER_BUILT':
        this.vfx.spawnBuildDust(event.position.x, event.position.y, false);
        break;
      case 'TOWER_UPGRADED':
        this.towerViews.triggerUpgrade(event.instanceId);
        this.vfx.spawnUpgradeBeam(event.position.x, event.position.y);
        if (event.toTowerId.includes('_4') && this.visualTime - this.lastTowerCalloutAt >= 4) {
          this.lastTowerCalloutAt = this.visualTime;
          const key = `vfx.t4Upgrade.${event.toTowerId}`;
          const line = tStatic(key);
          if (line && line !== key) {
            this.vfx.spawnBattleCallout(event.position.x, event.position.y, line, '#fde68a');
          }
        }
        break;
      case 'TOWER_SOLD':
        this.vfx.spawnSellBurst(event.position.x, event.position.y, event.refund);
        break;
      case 'PROJECTILE_FIRED': {
        const angle =
          event.angle ?? Math.atan2(event.to.y - event.from.y, event.to.x - event.from.x);
        if (event.sourceId.startsWith('hero:')) {
          this.heroView.triggerAttack(angle);
        } else {
          this.towerViews.triggerAttack(event.sourceId, angle);
        }
        const muzzle = event.sourceId.startsWith('hero:')
          ? { x: event.from.x + Math.cos(angle) * 20, y: event.from.y - 34 + Math.sin(angle) * 12 }
          : this.towerViews.getMuzzleWorldPos(event.sourceId, event.from, angle);

        if (event.projectileKey === 'proj.lightning') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'tesla');
        } else if (event.projectileKey === 'proj.cannonball') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'artillery');
        } else if (event.projectileKey === 'proj.acid_flask') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'alchemist');
          if (event.towerId === 'alchemist_4b') {
            this.projectileViews.markWildfireProjectile(event.projectileId);
            this.vfx.spawnBurst(muzzle.x, muzzle.y, {
              count: 4,
              color: 0xf97316,
              texture: 'vfx.spark',
              speedMin: 24,
              speedMax: 72,
              scaleStart: 0.34,
              duration: 0.24,
              gravity: -18,
              additive: true,
            });
          }
        } else if (event.projectileKey === 'proj.sun_beam') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'sun');
        } else if (event.projectileKey === 'proj.frost_bolt') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'frost');
        } else if (event.projectileKey === 'proj.magic_bolt') {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'mage');
        } else if (
          event.projectileKey === 'proj.arrow' ||
          event.projectileKey === 'proj.venom_arrow'
        ) {
          this.vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, angle, 'archer');
        }
        break;
      }
      case 'MELEE_STRIKE': {
        if (event.attackerKind === 'hero') {
          const strikeAngle = Math.atan2(event.to.y - event.from.y, event.to.x - event.from.x);
          this.heroView.triggerAttack(strikeAngle);
        }
        const slashColor =
          event.attackerKind === 'hero'
            ? 0xfbbf24
            : event.attackerKind === 'ally'
              ? 0x38bdf8
              : event.isBoss
                ? 0xef4444
                : 0xf87171;
        const slashScale = event.isBoss ? 1.55 : event.isCrit ? 1.3 : 1.0;
        this.vfx.spawnMeleeSlash(event.from, event.to, slashColor, slashScale);
        break;
      }
      case 'HERO_SKILL_USED':
        this.heroView.triggerSkill(event.position, event.radius);
        break;
      case 'BOSS_ABILITY':
        this.vfx.spawnBossAbilityVfx(
          event.ability,
          event.position.x,
          event.position.y,
          event.radius,
        );
        break;
      case 'DAMAGE_DEALT':
        if (this.bridge.getShowDamageNumbers()) {
          this.vfx.spawnDamageNumber(
            event.position.x,
            event.position.y,
            event.amount,
            event.damageType,
            event.isCrit,
          );
        }
        this.enemyViews.triggerHitJolt(event.targetId, event.isCrit);
        if (event.isCrit) {
          this.vfx.spawnBurst(event.position.x, event.position.y - 6, {
            count: 7,
            color: 0xfde047,
            texture: 'vfx.spark',
            speedMin: 48,
            speedMax: 120,
            scaleStart: 0.48,
            duration: 0.3,
            gravity: 30,
            additive: true,
          });
          this.cameras.main.shake(70, 0.0022);
        } else if (event.damageType === 'magic') {
          this.vfx.spawnBurst(event.position.x, event.position.y - 6, {
            count: 4,
            color: 0xc084fc,
            texture: 'vfx.spark',
            speedMin: 25,
            speedMax: 70,
            scaleStart: 0.34,
            duration: 0.26,
            gravity: 0,
            additive: true,
          });
        }
        break;
      case 'ENEMY_KILLED': {
        const pose = this.enemyViews.getLastPose(event.enemyInstanceId);
        if (pose) {
          this.vfx.spawnUnitDeath(
            pose.assetKey,
            pose.x,
            pose.y,
            pose.flipX,
            pose.scale,
            pose.depth,
          );
        } else {
          this.vfx.spawnUnitDeath(
            `enemy.${event.enemyId}`,
            event.position.x,
            event.position.y,
            false,
            event.enemyId === 'boss_warlord' ? 1.04 : 0.96,
          );
        }
        this.vfx.spawnKillCoinBurst(event.position.x, event.position.y, event.goldReward);
        break;
      }
      case 'ENEMY_LEAKED':
        this.cameras.main.shake(170, 0.005);
        for (const gate of this.gates) {
          gate.flashTimer = 0.65;
          this.vfx.spawnFloatingText(
            gate.x - 24,
            gate.y - 24,
            `-${event.livesLost} ❤`,
            '#f87171',
            1.15,
            true,
            1.05,
          );
          break;
        }
        break;
      case 'ENEMY_SPAWNED':
        if (event.isBoss) {
          this.vfx.spawnBossStunRing(event.position.x, event.position.y, 125);
          this.cameras.main.shake(260, 0.006);
        }
        break;
      case 'SPELL_CAST':
        if (event.spellId === 'meteor_strike') {
          this.vfx.spawnRing(event.target.x, event.target.y, 0xf97316, event.radius, 0.55, 0.92);
          this.vfx.spawnRing(event.target.x, event.target.y, 0xfef08a, event.radius * 0.65, 0.45, 0.85);
        } else if (event.spellId === 'reinforcements') {
          this.vfx.spawnReinforcementsVfx(event.target.x, event.target.y, event.radius);
        }
        break;
      case 'HERO_MOVED': {
        this.heroView.setMoveBeacon(event.target);
        const heroAccent =
          event.heroId === 'ignis'
            ? 0xf97316
            : event.heroId === 'lyra'
              ? 0x38bdf8
              : 0xfbbf24;
        this.vfx.spawnMoveMarker(event.target.x, event.target.y, heroAccent);
        if (this.visualTime - this.lastHeroCalloutAt >= 4.2) {
          this.lastHeroCalloutAt = this.visualTime;
          const heroPos = this.lastRenderState?.hero ?? event.target;
          const line = tStatic(`vfx.heroMove.${event.heroId}`);
          const txtColor =
            event.heroId === 'ignis'
              ? '#fdba74'
              : event.heroId === 'lyra'
                ? '#bae6fd'
                : '#fef08a';
          this.vfx.spawnBattleCallout(heroPos.x, heroPos.y, line, txtColor);
        }
        break;
      }
      case 'HERO_RESPAWNED':
        this.heroView.triggerRespawn();
        break;
      case 'SYNERGY_TRIGGERED':
        this.vfx.spawnSynergyVfx(event.synergy, event.position.x, event.position.y);
        break;
      case 'LANDMARK_ACTIVATED':
        this.vfx.spawnLandmarkVfx(event.kind, event.position, event.targetPos, event.radius);
        break;
      case 'KILL_STREAK':
        this.vfx.spawnKillStreakVfx(
          event.count,
          event.label,
          event.bonusGold,
          event.position.x,
          event.position.y,
        );
        break;
      default:
        break;
    }
  }

  private drawPathOverlay(map: MapDefinition): void {
    const palette = BIOME_PALETTES[map.biome];
    this.pathDecorGraphics.clear();

    // Very subtle smoothed road rim highlight aligned 1:1 with curved painted roads
    for (const pts of this.smoothPaths) {
      if (pts.length < 2) continue;

      this.pathDecorGraphics.lineStyle(46, palette.roadBorder, 0.09);
      this.strokePath(this.pathDecorGraphics, pts);

      this.pathDecorGraphics.lineStyle(2, palette.roadCenter, 0.12);
      this.strokePath(this.pathDecorGraphics, pts);
    }
  }

  private createPortalsAndGates(map: MapDefinition): void {
    const palette = BIOME_PALETTES[map.biome];
    const hasPortalProp = this.textures.exists('prop.spawn_portal');
    const hasGateProp = this.textures.exists('prop.bastion_gate');
    const seenSpawns = new Set<string>();
    const seenExits = new Set<string>();

    for (const pts of this.smoothPaths) {
      const start = pts[0];
      const next = pts[1];
      const end = pts[pts.length - 1];

      if (start && next) {
        const spawnKey = `${Math.round(start.x / 24)}:${Math.round(start.y / 24)}`;
        if (!seenSpawns.has(spawnKey)) {
          seenSpawns.add(spawnKey);
          const px = Phaser.Math.Clamp(start.x, 32, LOGICAL_WIDTH - 32);
          const py = Phaser.Math.Clamp(start.y, 38, LOGICAL_HEIGHT - 38);
          const dirAngle = Math.atan2(next.y - start.y, next.x - start.x);

          const glow = this.add
            .image(px, py, 'vfx.soft_glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(palette.portalColor)
            .setScale(1.35)
            .setAlpha(0.72)
            .setDepth(DEPTH_PORTALS);

          const ring = this.add
            .image(px, py, 'vfx.ring')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(palette.portalCore)
            .setScale(0.8)
            .setAlpha(0.85)
            .setDepth(DEPTH_PORTALS + 0.4);

          let propSprite: Phaser.GameObjects.Image | undefined;
          if (hasPortalProp) {
            const tex = this.textures.get('prop.spawn_portal');
            const srcW = tex?.getSourceImage()?.width ?? 160;
            propSprite = this.add
              .image(px, py, 'prop.spawn_portal')
              .setScale(86 / Math.max(64, srcW))
              .setDepth(DEPTH_PORTALS + 1);
          }

          this.portals.push({
            x: px,
            y: py,
            dirAngle,
            propSprite,
            glow,
            ring,
            sparkTimer: 0.2,
          });
        }
      }

      if (end) {
        const exitKey = `${Math.round(end.x / 24)}:${Math.round(end.y / 24)}`;
        if (!seenExits.has(exitKey)) {
          seenExits.add(exitKey);
          const gx = Phaser.Math.Clamp(end.x, 42, LOGICAL_WIDTH - 42);
          const gy = Phaser.Math.Clamp(end.y, 44, LOGICAL_HEIGHT - 44);

          const glow = this.add
            .image(gx, gy, 'vfx.soft_glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xfbbf24)
            .setScale(1.4)
            .setAlpha(0.48)
            .setDepth(DEPTH_PORTALS);

          let propSprite: Phaser.GameObjects.Image | undefined;
          if (hasGateProp) {
            const tex = this.textures.get('prop.bastion_gate');
            const srcW = tex?.getSourceImage()?.width ?? 160;
            propSprite = this.add
              .image(gx, gy - 4, 'prop.bastion_gate')
              .setScale(106 / Math.max(64, srcW))
              .setDepth(DEPTH_PORTALS + 1);
          }

          // Twin flickering warm torchlight ADD glows on both gate piers
          const torchLeft = this.add
            .image(gx - 22, gy - 14, 'vfx.soft_glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xfb923c)
            .setScale(0.45)
            .setAlpha(0.75)
            .setDepth(DEPTH_PORTALS + 1.5);

          const torchRight = this.add
            .image(gx + 22, gy - 14, 'vfx.soft_glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xfb923c)
            .setScale(0.45)
            .setAlpha(0.75)
            .setDepth(DEPTH_PORTALS + 1.5);

          this.gates.push({
            x: gx,
            y: gy,
            propSprite,
            glow,
            torchLeft,
            torchRight,
            flashTimer: 0,
          });
        }
      }
    }
  }

  private updatePortalsAndGates(dt: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.visualTime * 4.2);
    this.portalDecorGraphics.clear();

    for (const portal of this.portals) {
      portal.glow.setScale(1.18 + pulse * 0.28).setAlpha(0.54 + pulse * 0.3);
      portal.ring
        .setRotation(this.visualTime * 2.4)
        .setScale(0.72 + pulse * 0.16);
      if (portal.propSprite) {
        portal.propSprite.setScale(
          portal.propSprite.scaleX,
          portal.propSprite.scaleX * (0.98 + pulse * 0.04),
        );
      }

      // Periodically emit drifting dark/violet portal sparks
      portal.sparkTimer -= dt;
      if (portal.sparkTimer <= 0 && this.vfx) {
        portal.sparkTimer = 0.28 + Math.random() * 0.24;
        this.vfx.spawnBurst(portal.x, portal.y, {
          count: 1,
          color: 0xd946ef,
          texture: 'vfx.spark',
          speedMin: 18,
          speedMax: 44,
          scaleStart: 0.3,
          scaleEnd: 0.04,
          duration: 0.55,
          gravity: -18,
          additive: true,
          angleCenter: portal.dirAngle,
          angleSpread: 1.8,
        });
      }

      // Animated directional chevron indicating enemy march direction
      const shift = Math.sin(this.visualTime * 5) * 4;
      const cx = portal.x + Math.cos(portal.dirAngle) * (30 + shift);
      const cy = portal.y + Math.sin(portal.dirAngle) * (30 + shift);
      const leftA = portal.dirAngle + Math.PI * 0.78;
      const rightA = portal.dirAngle - Math.PI * 0.78;

      this.portalDecorGraphics.lineStyle(3, 0xfef08a, 0.75 + pulse * 0.25);
      this.portalDecorGraphics.beginPath();
      this.portalDecorGraphics.moveTo(cx + Math.cos(leftA) * 10, cy + Math.sin(leftA) * 10);
      this.portalDecorGraphics.lineTo(cx, cy);
      this.portalDecorGraphics.lineTo(cx + Math.cos(rightA) * 10, cy + Math.sin(rightA) * 10);
      this.portalDecorGraphics.strokePath();
    }

    // Bastion castle gatehouse at path exit
    for (const gate of this.gates) {
      if (gate.flashTimer > 0) {
        gate.flashTimer = Math.max(0, gate.flashTimer - dt);
      }
      const leaking = gate.flashTimer > 0;
      const flickerA = 0.7 + 0.3 * Math.sin(this.visualTime * 11.3);
      const flickerB = 0.7 + 0.3 * Math.cos(this.visualTime * 13.7);

      gate.glow
        .setTint(leaking ? 0xef4444 : 0xfbbf24)
        .setScale(leaking ? 1.85 : 1.2 + pulse * 0.16)
        .setAlpha(leaking ? 0.88 : 0.4 + pulse * 0.18);

      gate.torchLeft
        .setTint(leaking ? 0xef4444 : 0xfb923c)
        .setScale(0.38 + flickerA * 0.16)
        .setAlpha(0.6 + flickerA * 0.35);
      gate.torchRight
        .setTint(leaking ? 0xef4444 : 0xfb923c)
        .setScale(0.38 + flickerB * 0.16)
        .setAlpha(0.6 + flickerB * 0.35);

      if (gate.propSprite) {
        if (leaking) {
          gate.propSprite.setTint(0xfca5a5);
        } else {
          gate.propSprite.clearTint();
        }
      } else {
        // Fallback stylized archway crest if prop.bastion_gate is unavailable
        const x = gate.x;
        const y = gate.y;
        this.portalDecorGraphics.fillStyle(leaking ? 0x991b1b : 0x1e293b, 0.92);
        this.portalDecorGraphics.fillRoundedRect(x - 16, y - 24, 32, 48, 8);
        this.portalDecorGraphics.lineStyle(2.5, leaking ? 0xfca5a5 : 0xfbbf24, 0.95);
        this.portalDecorGraphics.strokeRoundedRect(x - 16, y - 24, 32, 48, 8);

        this.portalDecorGraphics.fillStyle(leaking ? 0xef4444 : 0x2563eb, 0.95);
        this.portalDecorGraphics.beginPath();
        this.portalDecorGraphics.moveTo(x - 9, y - 10);
        this.portalDecorGraphics.lineTo(x + 9, y - 10);
        this.portalDecorGraphics.lineTo(x + 9, y + 2);
        this.portalDecorGraphics.lineTo(x, y + 12);
        this.portalDecorGraphics.lineTo(x - 9, y + 2);
        this.portalDecorGraphics.closePath();
        this.portalDecorGraphics.fillPath();
        this.portalDecorGraphics.lineStyle(1.5, 0xfef08a, 0.95);
        this.portalDecorGraphics.strokePath();
      }
    }
  }

  private updatePrepPathPreview(state: RenderState): void {
    this.pathPreviewGraphics.clear();
    if (state.phase !== 'prep') return;

    const dashLen = 14;
    const gapLen = 12;
    const period = dashLen + gapLen;
    const scrollOffset = (this.visualTime * 42) % period;

    this.pathPreviewGraphics.lineStyle(3, 0xfef08a, 0.45);

    for (const pts of this.smoothPaths) {
      let accum = -scrollOffset;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (!a || !b) continue;

        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 1) continue;
        const dx = (b.x - a.x) / segLen;
        const dy = (b.y - a.y) / segLen;

        // Fixed-stride loop advancing by `period` — immune to floating-point ULP stalls
        const initialPhase = ((accum % period) + period) % period;
        for (let d = -initialPhase; d < segLen; d += period) {
          const start = Math.max(0, d);
          const end = Math.min(segLen, d + dashLen);
          if (end > start + 0.25) {
            this.pathPreviewGraphics.lineBetween(
              a.x + dx * start,
              a.y + dy * start,
              a.x + dx * end,
              a.y + dy * end,
            );
          }
        }
        accum += segLen;
      }
    }
  }

  private drawTacticalOverlays(state: RenderState): void {
    this.overlayGraphics.clear();

    const selectedTowerId = this.bridge.getSelectedTowerId();
    const upgradePreviewRange = this.bridge.getUpgradePreviewRange();
    const mode = this.bridge.getInteractionMode();
    const previewRadius = this.bridge.getPreviewRadius();
    const pulse = 0.5 + 0.5 * Math.sin(this.visualTime * 6);

    // 1. Selected tower range circle + optional dashed emerald upgrade-range preview ring
    let selectedTower = null;
    if (selectedTowerId) {
      selectedTower = state.towers.find((t) => t.instanceId === selectedTowerId) ?? null;
    }

    if (selectedTower) {
      const rangeColor = selectedTower.baseType === 'barracks' ? 0x60a5fa : 0xfbbf24;
      this.overlayGraphics.fillStyle(rangeColor, 0.11);
      this.overlayGraphics.fillCircle(selectedTower.x, selectedTower.y, selectedTower.range);
      this.overlayGraphics.lineStyle(2, rangeColor, 0.65);
      this.overlayGraphics.strokeCircle(selectedTower.x, selectedTower.y, selectedTower.range);

      if (upgradePreviewRange !== null && upgradePreviewRange > 0) {
        this.overlayGraphics.fillStyle(0x34d399, 0.06);
        this.overlayGraphics.fillCircle(selectedTower.x, selectedTower.y, upgradePreviewRange);
        drawDashedCircle(
          this.overlayGraphics,
          selectedTower.x,
          selectedTower.y,
          upgradePreviewRange,
          0x34d399,
          0.78 + pulse * 0.2,
          2.6,
          12,
          8,
        );
      }
    }

    // 2. Active targeting reticle / AOE preview ring
    if (mode === 'default') return;

    const px = this.pointerWorld.x;
    const py = this.pointerWorld.y;

    if (mode === 'cast_meteor') {
      const r = previewRadius > 0 ? previewRadius : 115;
      this.overlayGraphics.fillStyle(0xf97316, 0.18 + 0.06 * pulse);
      this.overlayGraphics.fillCircle(px, py, r);
      this.overlayGraphics.lineStyle(3, 0xfb923c, 0.9);
      this.overlayGraphics.strokeCircle(px, py, r);
      this.overlayGraphics.lineStyle(1.5, 0xfef08a, 0.85);
      this.overlayGraphics.strokeCircle(px, py, r * 0.45);
      this.drawCrosshair(px, py, 16, 0xfef08a);
    } else if (mode === 'cast_reinforcements') {
      const r = previewRadius > 0 ? previewRadius : 56;
      this.overlayGraphics.fillStyle(0x38bdf8, 0.2 + 0.06 * pulse);
      this.overlayGraphics.fillCircle(px, py, r);
      this.overlayGraphics.lineStyle(2.5, 0x7dd3fc, 0.92);
      this.overlayGraphics.strokeCircle(px, py, r);
      this.drawCrosshair(px, py, 12, 0xe0f2fe);
    } else if (mode === 'set_rally') {
      let inRange = true;
      if (selectedTower) {
        const dist = Math.hypot(px - selectedTower.x, py - selectedTower.y);
        inRange = dist <= selectedTower.range;
        drawDashedLine(
          this.overlayGraphics,
          selectedTower.x,
          selectedTower.y,
          px,
          py,
          8,
          6,
          inRange ? 0x60a5fa : 0xf87171,
          0.85,
        );
      }
      const color = inRange ? 0x60a5fa : 0xef4444;
      this.overlayGraphics.fillStyle(color, 0.22);
      this.overlayGraphics.fillCircle(px, py, 24);
      this.overlayGraphics.lineStyle(2.5, color, 0.95);
      this.overlayGraphics.strokeCircle(px, py, 24);
      this.drawCrosshair(px, py, 10, color);
    } else if (mode === 'cast_hero_ult') {
      const isIgnis = state.hero.heroId === 'ignis';
      const isLyra = state.hero.heroId === 'lyra';
      const r = previewRadius > 0 ? previewRadius : isIgnis ? 135 : 110;
      const primary = isIgnis ? 0xf97316 : isLyra ? 0x38bdf8 : 0xfbbf24;
      const accent = isIgnis ? 0xfef08a : isLyra ? 0xe0f2fe : 0xfef9c3;

      this.overlayGraphics.fillStyle(primary, 0.18 + 0.06 * pulse);
      this.overlayGraphics.fillCircle(px, py, r);
      this.overlayGraphics.lineStyle(3, primary, 0.92);
      this.overlayGraphics.strokeCircle(px, py, r);
      drawDashedCircle(this.overlayGraphics, px, py, r * 0.62, accent, 0.85, 2, 10, 8);
      this.drawCrosshair(px, py, 16, accent);
    } else if (mode === 'move_hero') {
      if (!state.hero.isDead) {
        drawDashedLine(
          this.overlayGraphics,
          state.hero.x,
          state.hero.y,
          px,
          py,
          8,
          6,
          0xfbbf24,
          0.75,
        );
      }
      this.overlayGraphics.fillStyle(0xfbbf24, 0.2);
      this.overlayGraphics.fillCircle(px, py, 22 + pulse * 4);
      this.overlayGraphics.lineStyle(2.5, 0xfef08a, 0.95);
      this.overlayGraphics.strokeCircle(px, py, 22 + pulse * 4);
      this.drawCrosshair(px, py, 10, 0xfef08a);
    }
  }

  private drawCrosshair(x: number, y: number, arm: number, color: number): void {
    this.overlayGraphics.lineStyle(2, color, 0.9);
    this.overlayGraphics.lineBetween(x - arm, y, x - 4, y);
    this.overlayGraphics.lineBetween(x + 4, y, x + arm, y);
    this.overlayGraphics.lineBetween(x, y - arm, x, y - 4);
    this.overlayGraphics.lineBetween(x, y + 4, x, y + arm);
  }

  private strokePath(
    g: Phaser.GameObjects.Graphics,
    waypoints: ReadonlyArray<Vec2>,
  ): void {
    const first = waypoints[0];
    if (!first) return;
    g.beginPath();
    g.moveTo(first.x, first.y);
    for (let i = 1; i < waypoints.length; i++) {
      const p = waypoints[i];
      if (p) g.lineTo(p.x, p.y);
    }
    g.strokePath();
  }

  private cleanup(): void {
    if (this.unsubscribeEngine) {
      this.unsubscribeEngine();
      this.unsubscribeEngine = null;
    }
    if (this.unsubscribeLanguage) {
      this.unsubscribeLanguage();
      this.unsubscribeLanguage = null;
    }
    this.cameraInput?.destroy();
    this.slotViews?.destroy();
    this.towerViews?.destroy();
    this.enemyViews?.destroy();
    this.allyViews?.destroy();
    this.heroView?.destroy();
    this.landmarkView?.destroy();
    this.projectileViews?.destroy();
    this.weather?.destroy();
    this.vfx?.destroy();

    for (const p of this.portals) {
      p.propSprite?.destroy();
      p.glow.destroy();
      p.ring.destroy();
    }
    for (const g of this.gates) {
      g.propSprite?.destroy();
      g.glow.destroy();
      g.torchLeft.destroy();
      g.torchRight.destroy();
    }
    this.portals.length = 0;
    this.gates.length = 0;
  }
}
