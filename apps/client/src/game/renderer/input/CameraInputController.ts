import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@kingdom-bastion/shared';

export interface CameraInputHandlers {
  onTap: (worldX: number, worldY: number, screenX: number, screenY: number) => void;
  onRightClick: () => void;
  onPointerMove: (worldX: number, worldY: number) => void;
}

const TAP_DRAG_THRESHOLD_PX = 10;
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 2.2;

/**
 * Handles PC mouse + Android multi-touch camera controls:
 * - Tap vs drag disambiguation (10px threshold)
 * - Wheel zoom on PC (zooms toward cursor)
 * - 2-finger pinch-to-zoom on touch screens
 * - 1-finger pan when zoomed in (clamped cleanly to 1280x720 world bounds)
 * - Right-click cancellation of active targeting modes
 */
export class CameraInputController {
  private readonly scene: Phaser.Scene;
  private readonly handlers: CameraInputHandlers;

  private activeTouches = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private isPinching = false;

  private primaryPointerId: number | null = null;
  private downScreenX = 0;
  private downScreenY = 0;
  private lastScreenX = 0;
  private lastScreenY = 0;
  private didDrag = false;
  private wasMultiTouch = false;

  private contextMenuListener: ((e: MouseEvent) => void) | null = null;

  constructor(scene: Phaser.Scene, handlers: CameraInputHandlers) {
    this.scene = scene;
    this.handlers = handlers;

    const cam = scene.cameras.main;
    cam.setBounds(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    cam.setZoom(1);
    cam.centerOn(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);

    // Enable extra touch pointers for pinch-to-zoom on Android
    scene.input.addPointer(2);

    this.attachEvents();
  }

  public worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    const cam = this.scene.cameras.main;
    const canvas = this.scene.game.canvas;
    const rect = canvas.getBoundingClientRect();

    // Convert world coordinates -> game canvas logical coordinates (0..1280, 0..720)
    const canvasX = (worldX - cam.worldView.x) * cam.zoom + cam.x;
    const canvasY = (worldY - cam.worldView.y) * cam.zoom + cam.y;

    const scaleX = rect.width / LOGICAL_WIDTH;
    const scaleY = rect.height / LOGICAL_HEIGHT;

    return {
      x: rect.left + canvasX * scaleX,
      y: rect.top + canvasY * scaleY,
    };
  }

  public getPointerWorldPosition(): { x: number; y: number } {
    const ptr = this.scene.input.activePointer;
    const cam = this.scene.cameras.main;
    const worldPt = cam.getWorldPoint(ptr.x, ptr.y);
    return {
      x: Phaser.Math.Clamp(worldPt.x, 0, LOGICAL_WIDTH),
      y: Phaser.Math.Clamp(worldPt.y, 0, LOGICAL_HEIGHT),
    };
  }

  public resetCamera(): void {
    const cam = this.scene.cameras.main;
    cam.setZoom(1);
    cam.centerOn(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);
    this.clampCamera();
  }

  public destroy(): void {
    this.scene.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);

    const canvas = this.scene.game?.canvas;
    if (canvas && this.contextMenuListener) {
      canvas.removeEventListener('contextmenu', this.contextMenuListener);
      this.contextMenuListener = null;
    }
    this.activeTouches.clear();
  }

  private attachEvents(): void {
    this.scene.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
    this.scene.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
    this.scene.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);

    const canvas = this.scene.game.canvas;
    if (canvas) {
      this.contextMenuListener = (e: MouseEvent) => {
        e.preventDefault();
      };
      canvas.addEventListener('contextmenu', this.contextMenuListener);
    }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    // Right-click cancels active mode immediately
    if (pointer.rightButtonDown()) {
      this.handlers.onRightClick();
      return;
    }

    this.activeTouches.set(pointer.id, { x: pointer.x, y: pointer.y });

    if (this.activeTouches.size >= 2) {
      // Begin 2-finger pinch zoom
      this.wasMultiTouch = true;
      this.isPinching = true;
      this.didDrag = true;
      this.pinchStartDist = this.getTwoTouchDistance();
      this.pinchStartZoom = this.scene.cameras.main.zoom;
      return;
    }

    this.primaryPointerId = pointer.id;
    this.downScreenX = pointer.x;
    this.downScreenY = pointer.y;
    this.lastScreenX = pointer.x;
    this.lastScreenY = pointer.y;
    this.didDrag = false;
    this.wasMultiTouch = false;
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    const cam = this.scene.cameras.main;

    if (this.activeTouches.has(pointer.id)) {
      this.activeTouches.set(pointer.id, { x: pointer.x, y: pointer.y });
    }

    // Pinch zoom handling
    if (this.isPinching && this.activeTouches.size >= 2) {
      const currentDist = this.getTwoTouchDistance();
      if (this.pinchStartDist > 8) {
        const center = this.getTwoTouchCenter();
        const targetZoom = Phaser.Math.Clamp(
          this.pinchStartZoom * (currentDist / this.pinchStartDist),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        this.zoomAroundCanvasPoint(targetZoom, center.x, center.y);
      }
      return;
    }

    // Report world pointer position for hover reticles / targeting previews
    const worldPt = cam.getWorldPoint(pointer.x, pointer.y);
    this.handlers.onPointerMove(
      Phaser.Math.Clamp(worldPt.x, 0, LOGICAL_WIDTH),
      Phaser.Math.Clamp(worldPt.y, 0, LOGICAL_HEIGHT),
    );

    if (!pointer.isDown || pointer.id !== this.primaryPointerId) {
      return;
    }

    const totalDx = pointer.x - this.downScreenX;
    const totalDy = pointer.y - this.downScreenY;
    const totalDist = Math.hypot(totalDx, totalDy);

    if (totalDist > TAP_DRAG_THRESHOLD_PX) {
      this.didDrag = true;
    }

    // 1-finger / left-drag pan when zoomed in
    if (this.didDrag && cam.zoom > 1.01) {
      const stepDx = pointer.x - this.lastScreenX;
      const stepDy = pointer.y - this.lastScreenY;
      cam.scrollX -= stepDx / cam.zoom;
      cam.scrollY -= stepDy / cam.zoom;
      this.clampCamera();
    }

    this.lastScreenX = pointer.x;
    this.lastScreenY = pointer.y;
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    this.activeTouches.delete(pointer.id);

    if (this.activeTouches.size < 2) {
      this.isPinching = false;
    }

    if (pointer.id !== this.primaryPointerId) {
      return;
    }

    const wasTap =
      !this.didDrag && !this.wasMultiTouch && pointer.button !== 2;

    this.primaryPointerId = null;

    if (wasTap) {
      const cam = this.scene.cameras.main;
      const worldPt = cam.getWorldPoint(pointer.x, pointer.y);
      const screenPt = this.worldToScreen(worldPt.x, worldPt.y);
      this.handlers.onTap(
        Phaser.Math.Clamp(worldPt.x, 0, LOGICAL_WIDTH),
        Phaser.Math.Clamp(worldPt.y, 0, LOGICAL_HEIGHT),
        screenPt.x,
        screenPt.y,
      );
    }
  }

  private onWheel(
    pointer: Phaser.Input.Pointer,
    _currentlyOver: Phaser.GameObjects.GameObject[],
    _deltaX: number,
    deltaY: number,
  ): void {
    const cam = this.scene.cameras.main;
    const zoomStep = deltaY > 0 ? -0.14 : 0.14;
    const nextZoom = Phaser.Math.Clamp(cam.zoom + zoomStep, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(nextZoom - cam.zoom) < 0.001) return;

    this.zoomAroundCanvasPoint(nextZoom, pointer.x, pointer.y);
  }

  private zoomAroundCanvasPoint(
    targetZoom: number,
    canvasX: number,
    canvasY: number,
  ): void {
    const cam = this.scene.cameras.main;
    const before = cam.getWorldPoint(canvasX, canvasY);
    cam.setZoom(targetZoom);
    cam.preRender();
    const after = cam.getWorldPoint(canvasX, canvasY);

    cam.scrollX += before.x - after.x;
    cam.scrollY += before.y - after.y;
    this.clampCamera();
  }

  private clampCamera(): void {
    const cam = this.scene.cameras.main;
    const viewW = LOGICAL_WIDTH / cam.zoom;
    const viewH = LOGICAL_HEIGHT / cam.zoom;

    const minScrollX = (viewW - LOGICAL_WIDTH) / 2;
    const maxScrollX = LOGICAL_WIDTH - viewW + minScrollX;
    const minScrollY = (viewH - LOGICAL_HEIGHT) / 2;
    const maxScrollY = LOGICAL_HEIGHT - viewH + minScrollY;

    if (cam.zoom <= 1.001) {
      cam.scrollX = 0;
      cam.scrollY = 0;
    } else {
      cam.scrollX = Phaser.Math.Clamp(cam.scrollX, minScrollX, maxScrollX);
      cam.scrollY = Phaser.Math.Clamp(cam.scrollY, minScrollY, maxScrollY);
    }
  }

  private getTwoTouchDistance(): number {
    const pts = Array.from(this.activeTouches.values());
    const a = pts[0];
    const b = pts[1];
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  private getTwoTouchCenter(): { x: number; y: number } {
    const pts = Array.from(this.activeTouches.values());
    const a = pts[0];
    const b = pts[1];
    if (!a || !b) return { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
}
