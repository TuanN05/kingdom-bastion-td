import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@kingdom-bastion/shared';
import type { GameEngine } from '../engine';
import type { AudioManager } from '../audio';
import { PreloadScene, BATTLE_SCENE_KEY } from './scenes/PreloadScene';
import { BattleScene } from './scenes/BattleScene';
import type {
  BattleSceneBridge,
  InteractionMode,
  PhaserHostCallbacks,
} from './types';

export type { InteractionMode, PhaserHostCallbacks } from './types';

/**
 * Mounts and manages the responsive Phaser 3 battlefield canvas inside a DOM
 * container, synchronizing input callbacks, tactical overlays, and engine ticks.
 */
export class PhaserHost {
  private readonly container: HTMLElement;
  private readonly game: Phaser.Game;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private interactionMode: InteractionMode = 'default';
  private previewRadius = 0;
  private selectedTowerId: string | null = null;
  private selectedSlotId: string | null = null;
  private upgradePreviewRange: number | null = null;
  private showDamageNumbers = true;

  constructor(
    container: HTMLElement,
    engine: GameEngine,
    audio: AudioManager,
    callbacks: PhaserHostCallbacks,
  ) {
    this.container = container;

    const bridge: BattleSceneBridge = {
      engine,
      audio,
      callbacks,
      getInteractionMode: () => this.interactionMode,
      getPreviewRadius: () => this.previewRadius,
      resetInteractionMode: () => {
        this.interactionMode = 'default';
        this.previewRadius = 0;
      },
      getSelectedTowerId: () => this.selectedTowerId,
      getSelectedSlotId: () => this.selectedSlotId,
      getUpgradePreviewRange: () => this.upgradePreviewRange,
      getShowDamageNumbers: () => this.showDamageNumbers,
    };

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: container,
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      backgroundColor: '#0f172a',
      antialias: true,
      roundPixels: false,
      powerPreference: 'high-performance',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: LOGICAL_WIDTH,
        height: LOGICAL_HEIGHT,
      },
      input: {
        activePointers: 3,
      },
      audio: {
        // Audio is managed cleanly by our dedicated AudioManager
        noAudio: true,
      },
      scene: [new PreloadScene(bridge), new BattleScene(bridge)],
    };

    this.game = new Phaser.Game(config);

    if (typeof globalThis !== 'undefined') {
      (globalThis as Record<string, unknown>).__kingdomPhaser = this.game;
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) {
          this.game.scale.refresh();
        }
      });
      this.resizeObserver.observe(container);
    }
  }

  public setInteractionMode(mode: InteractionMode, previewRadius?: number): void {
    this.interactionMode = mode;
    this.previewRadius = previewRadius ?? 0;
  }

  public setSelectedTower(towerInstanceId: string | null): void {
    this.selectedTowerId = towerInstanceId;
    if (!towerInstanceId) {
      this.upgradePreviewRange = null;
    }
  }

  public setSelectedSlot(slotId: string | null): void {
    this.selectedSlotId = slotId;
  }

  public setUpgradePreviewRange(range: number | null): void {
    this.upgradePreviewRange = range !== null && Number.isFinite(range) && range > 0 ? range : null;
  }

  public setShowDamageNumbers(show: boolean): void {
    this.showDamageNumbers = show;
  }

  public worldToScreen(x: number, y: number): { x: number; y: number } {
    if (this.destroyed) {
      return { x, y };
    }

    const battleScene = this.game.scene.getScene(BATTLE_SCENE_KEY) as
      | BattleScene
      | undefined;

    if (battleScene && battleScene.sys?.isActive()) {
      return battleScene.worldToScreen(x, y);
    }

    // Fallback projection before BattleScene finishes initializing
    const canvas = this.game.canvas;
    const rect = canvas
      ? canvas.getBoundingClientRect()
      : this.container.getBoundingClientRect();

    return {
      x: rect.left + (x / LOGICAL_WIDTH) * rect.width,
      y: rect.top + (y / LOGICAL_HEIGHT) * rect.height,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (typeof globalThis !== 'undefined') {
      const g = globalThis as Record<string, unknown>;
      if (g.__kingdomPhaser === this.game) {
        delete g.__kingdomPhaser;
      }
    }

    this.game.destroy(true);
  }
}
