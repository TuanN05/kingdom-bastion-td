import Phaser from 'phaser';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  type GameEngineEvent,
  type MapDefinition,
  type Vec2,
} from '@kingdom-bastion/shared';
import type { RenderState } from '../../engine';
import { BIOME_PALETTES, type BattleSceneBridge } from '../types';
import { CameraInputController } from '../input/CameraInputController';
import { VfxPool } from '../vfx/VfxPool';
import {
  AllyViewManager,
  BuildSlotViewManager,
  EnemyViewManager,
  HeroView,
  ProjectileViewManager,
  TowerViewManager,
  drawDashedLine,
} from '../views/EntityViews';
import { BATTLE_SCENE_KEY } from './PreloadScene';

interface PortalVisual {
  x: number;
  y: number;
  dirAngle: number;
  glow: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
}

interface GateVisual {
  x: number;
  y: number;
  glow: Phaser.GameObjects.Image;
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

  private slotViews!: BuildSlotViewManager;
  private towerViews!: TowerViewManager;
  private enemyViews!: EnemyViewManager;
  private allyViews!: AllyViewManager;
  private heroView!: HeroView;
  private projectileViews!: ProjectileViewManager;

  private pathDecorGraphics!: Phaser.GameObjects.Graphics;
  private pathPreviewGraphics!: Phaser.GameObjects.Graphics;
  private portalDecorGraphics!: Phaser.GameObjects.Graphics;
  private overlayGraphics!: Phaser.GameObjects.Graphics;

  private portals: PortalVisual[] = [];
  private gates: GateVisual[] = [];
  private unsubscribeEngine: (() => void) | null = null;

  private lastRenderState: RenderState | null = null;
  private pointerWorld: Vec2 = { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2 };
  private hoveredSlotId: string | null = null;
  private visualTime = 0;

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

    // Map background image
    this.add
      .image(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, map.backgroundKey)
      .setDisplaySize(LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .setDepth(DEPTH_MAP_BG);

    // Decorative subtle path trim, prep-phase path preview, portals, and bastion gate
    this.pathDecorGraphics = this.add.graphics().setDepth(DEPTH_PATH_DECOR);
    this.pathPreviewGraphics = this.add.graphics().setDepth(DEPTH_PATH_PREVIEW);
    this.portalDecorGraphics = this.add.graphics().setDepth(DEPTH_PORTALS + 1);
    this.overlayGraphics = this.add.graphics().setDepth(DEPTH_TACTICAL_OVERLAY);

    this.drawPathOverlay(map);
    this.createPortalsAndGates(map);

    // Sub-managers
    this.vfx = new VfxPool(this);
    this.slotViews = new BuildSlotViewManager(this, map.buildSlots);
    this.towerViews = new TowerViewManager(this);
    this.enemyViews = new EnemyViewManager(this);
    this.allyViews = new AllyViewManager(this, this.vfx);
    this.heroView = new HeroView(this);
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
    this.heroView.sync(state.hero, state.elapsedTime);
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
      if (heroDist <= 34) {
        this.bridge.callbacks.onHeroClick();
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
        this.vfx.spawnBuildDust(event.position.x, event.position.y, true);
        break;
      case 'TOWER_SOLD':
        this.vfx.spawnSellBurst(event.position.x, event.position.y, event.refund);
        break;
      case 'PROJECTILE_FIRED':
        this.towerViews.triggerRecoil(event.sourceId);
        if (event.projectileKey === 'proj.lightning') {
          this.vfx.spawnBurst(event.from.x, event.from.y - 18, {
            count: 5,
            color: 0x38bdf8,
            texture: 'vfx.spark',
            speedMin: 25,
            speedMax: 75,
            scaleStart: 0.4,
            duration: 0.2,
            gravity: 0,
          });
        } else if (event.projectileKey === 'proj.cannonball') {
          this.vfx.spawnBurst(event.from.x, event.from.y - 16, {
            count: 6,
            color: 0xfb923c,
            texture: 'vfx.smoke',
            speedMin: 20,
            speedMax: 65,
            scaleStart: 0.45,
            scaleEnd: 0.85,
            duration: 0.32,
            gravity: -25,
          });
        }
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
        if (event.isCrit) {
          this.vfx.spawnBurst(event.position.x, event.position.y - 6, {
            count: 6,
            color: 0xfde047,
            texture: 'vfx.spark',
            speedMin: 45,
            speedMax: 110,
            scaleStart: 0.45,
            duration: 0.3,
            gravity: 30,
          });
        } else if (event.damageType === 'magic') {
          this.vfx.spawnBurst(event.position.x, event.position.y - 6, {
            count: 4,
            color: 0xc084fc,
            texture: 'vfx.spark',
            speedMin: 25,
            speedMax: 70,
            scaleStart: 0.32,
            duration: 0.26,
            gravity: 0,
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
          // Highlight the locked impact zone immediately; engine's meteor projectiles drive the skyfall + explosions
          this.vfx.spawnRing(event.target.x, event.target.y, 0xf97316, event.radius, 0.55, 0.9);
          this.vfx.spawnRing(event.target.x, event.target.y, 0xfef08a, event.radius * 0.65, 0.45, 0.8);
        } else if (event.spellId === 'reinforcements') {
          this.vfx.spawnReinforcementsVfx(event.target.x, event.target.y, event.radius);
        }
        break;
      case 'HERO_MOVED':
        this.vfx.spawnMoveMarker(event.target.x, event.target.y, 0xfbbf24);
        break;
      case 'HERO_RESPAWNED':
        this.vfx.spawnReinforcementsVfx(event.position.x, event.position.y, 46);
        break;
      default:
        break;
    }
  }

  private drawPathOverlay(map: MapDefinition): void {
    const palette = BIOME_PALETTES[map.biome];
    this.pathDecorGraphics.clear();

    // Very subtle edge & center road highlight aligned to exact canonical waypoints
    for (const path of map.paths) {
      if (path.waypoints.length < 2) continue;

      this.pathDecorGraphics.lineStyle(46, palette.roadBorder, 0.14);
      this.strokePath(this.pathDecorGraphics, path.waypoints);

      this.pathDecorGraphics.lineStyle(34, palette.roadFill, 0.1);
      this.strokePath(this.pathDecorGraphics, path.waypoints);

      this.pathDecorGraphics.lineStyle(2, palette.roadCenter, 0.16);
      this.strokePath(this.pathDecorGraphics, path.waypoints);
    }
  }

  private createPortalsAndGates(map: MapDefinition): void {
    const palette = BIOME_PALETTES[map.biome];
    const seenSpawns = new Set<string>();
    const seenExits = new Set<string>();

    for (const path of map.paths) {
      const start = path.waypoints[0];
      const next = path.waypoints[1];
      const end = path.waypoints[path.waypoints.length - 1];

      if (start && next) {
        const spawnKey = `${Math.round(start.x / 24)}:${Math.round(start.y / 24)}`;
        if (!seenSpawns.has(spawnKey)) {
          seenSpawns.add(spawnKey);
          const px = Phaser.Math.Clamp(start.x, 22, LOGICAL_WIDTH - 22);
          const py = Phaser.Math.Clamp(start.y, 28, LOGICAL_HEIGHT - 28);
          const dirAngle = Math.atan2(next.y - start.y, next.x - start.x);

          const glow = this.add
            .image(px, py, 'vfx.soft_glow')
            .setTint(palette.portalColor)
            .setScale(1.15)
            .setAlpha(0.65)
            .setDepth(DEPTH_PORTALS);

          const ring = this.add
            .image(px, py, 'vfx.ring')
            .setTint(palette.portalCore)
            .setScale(0.75)
            .setAlpha(0.85)
            .setDepth(DEPTH_PORTALS + 0.5);

          this.portals.push({ x: px, y: py, dirAngle, glow, ring });
        }
      }

      if (end) {
        const exitKey = `${Math.round(end.x / 24)}:${Math.round(end.y / 24)}`;
        if (!seenExits.has(exitKey)) {
          seenExits.add(exitKey);
          const gx = Phaser.Math.Clamp(end.x, 26, LOGICAL_WIDTH - 26);
          const gy = Phaser.Math.Clamp(end.y, 32, LOGICAL_HEIGHT - 32);

          const glow = this.add
            .image(gx, gy, 'vfx.soft_glow')
            .setTint(0xfbbf24)
            .setScale(1.3)
            .setAlpha(0.55)
            .setDepth(DEPTH_PORTALS);

          this.gates.push({ x: gx, y: gy, glow, flashTimer: 0 });
        }
      }
    }
  }

  private updatePortalsAndGates(dt: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.visualTime * 4.2);
    this.portalDecorGraphics.clear();

    for (const portal of this.portals) {
      portal.glow.setScale(1.05 + pulse * 0.25).setAlpha(0.5 + pulse * 0.3);
      portal.ring
        .setRotation(this.visualTime * 2.2)
        .setScale(0.68 + pulse * 0.14);

      // Animated directional chevron indicating enemy march direction
      const shift = Math.sin(this.visualTime * 5) * 4;
      const cx = portal.x + Math.cos(portal.dirAngle) * (24 + shift);
      const cy = portal.y + Math.sin(portal.dirAngle) * (24 + shift);
      const leftA = portal.dirAngle + Math.PI * 0.78;
      const rightA = portal.dirAngle - Math.PI * 0.78;

      this.portalDecorGraphics.lineStyle(3, 0xfef08a, 0.75 + pulse * 0.25);
      this.portalDecorGraphics.beginPath();
      this.portalDecorGraphics.moveTo(cx + Math.cos(leftA) * 10, cy + Math.sin(leftA) * 10);
      this.portalDecorGraphics.lineTo(cx, cy);
      this.portalDecorGraphics.lineTo(cx + Math.cos(rightA) * 10, cy + Math.sin(rightA) * 10);
      this.portalDecorGraphics.strokePath();
    }

    // Bastion castle gate crest at path exit
    for (const gate of this.gates) {
      if (gate.flashTimer > 0) {
        gate.flashTimer = Math.max(0, gate.flashTimer - dt);
      }
      const leaking = gate.flashTimer > 0;
      gate.glow
        .setTint(leaking ? 0xef4444 : 0xfbbf24)
        .setScale(leaking ? 1.7 : 1.15 + pulse * 0.15)
        .setAlpha(leaking ? 0.85 : 0.42 + pulse * 0.18);

      // Stylized castle archway / shield emblem
      const x = gate.x;
      const y = gate.y;
      this.portalDecorGraphics.fillStyle(leaking ? 0x991b1b : 0x1e293b, 0.92);
      this.portalDecorGraphics.fillRoundedRect(x - 16, y - 24, 32, 48, 8);
      this.portalDecorGraphics.lineStyle(2.5, leaking ? 0xfca5a5 : 0xfbbf24, 0.95);
      this.portalDecorGraphics.strokeRoundedRect(x - 16, y - 24, 32, 48, 8);

      // Inner shield crest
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

  private updatePrepPathPreview(state: RenderState): void {
    this.pathPreviewGraphics.clear();
    if (state.phase !== 'prep') return;

    const dashLen = 14;
    const gapLen = 12;
    const period = dashLen + gapLen;
    const scrollOffset = (this.visualTime * 42) % period;

    this.pathPreviewGraphics.lineStyle(3, 0xfef08a, 0.42);

    for (const path of state.map.paths) {
      let accum = -scrollOffset;
      for (let i = 0; i < path.waypoints.length - 1; i++) {
        const a = path.waypoints[i];
        const b = path.waypoints[i + 1];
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
    const mode = this.bridge.getInteractionMode();
    const previewRadius = this.bridge.getPreviewRadius();
    const pulse = 0.5 + 0.5 * Math.sin(this.visualTime * 6);

    // 1. Selected tower range circle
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
    this.cameraInput?.destroy();
    this.slotViews?.destroy();
    this.towerViews?.destroy();
    this.enemyViews?.destroy();
    this.allyViews?.destroy();
    this.heroView?.destroy();
    this.projectileViews?.destroy();
    this.vfx?.destroy();

    for (const p of this.portals) {
      p.glow.destroy();
      p.ring.destroy();
    }
    for (const g of this.gates) {
      g.glow.destroy();
    }
    this.portals.length = 0;
    this.gates.length = 0;
  }
}
