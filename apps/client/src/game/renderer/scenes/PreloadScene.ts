import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@kingdom-bastion/shared';
import { ensureFallbackTextures } from '../ProceduralTextures';
import type { BattleSceneBridge } from '../types';

export const PRELOAD_SCENE_KEY = 'PreloadScene';
export const BATTLE_SCENE_KEY = 'BattleScene';

export class PreloadScene extends Phaser.Scene {
  private bridge: BattleSceneBridge;
  private progressBar?: Phaser.GameObjects.Rectangle;
  private statusText?: Phaser.GameObjects.Text;

  constructor(bridge: BattleSceneBridge) {
    super({ key: PRELOAD_SCENE_KEY });
    this.bridge = bridge;
  }

  public init(data?: { bridge?: BattleSceneBridge }): void {
    if (data?.bridge) {
      this.bridge = data.bridge;
    }
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0f172a');
    this.createLoadingOverlay();
    void this.loadManifestAndTextures();
  }

  private createLoadingOverlay(): void {
    const cx = LOGICAL_WIDTH / 2;
    const cy = LOGICAL_HEIGHT / 2;

    this.add
      .text(cx, cy - 48, 'KINGDOM BASTION TD', {
        fontFamily: 'Georgia, serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#f5d061',
        stroke: '#1e1b18',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    // Outer frame
    this.add
      .rectangle(cx, cy, 380, 22, 0x1e293b, 0.95)
      .setStrokeStyle(2, 0xd4af37, 0.9);

    this.progressBar = this.add
      .rectangle(cx - 184, cy, 4, 14, 0xf59e0b, 1)
      .setOrigin(0, 0.5);

    this.statusText = this.add
      .text(cx, cy + 32, 'Preparing battlefield...', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        color: '#cbd5e1',
      })
      .setOrigin(0.5);
  }

  private async loadManifestAndTextures(): Promise<void> {
    let manifest: Record<string, string> = {};

    try {
      const response = await fetch('/assets/manifest.json');
      if (response.ok) {
        const parsed = (await response.json()) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') {
            manifest[k] = v;
          }
        }
      }
    } catch {
      // Fall back completely to procedural stylized textures
    }

    if (!this.scene || !this.sys || !this.sys.isActive()) {
      return;
    }

    const keysToLoad = Object.entries(manifest).filter(
      ([key]) => !this.textures.exists(key),
    );

    if (keysToLoad.length === 0) {
      this.finishAndStartBattle();
      return;
    }

    const onProgress = (value: number): void => {
      if (this.progressBar) {
        this.progressBar.width = Math.max(4, Math.round(368 * value));
      }
      if (this.statusText) {
        this.statusText.setText(`Loading realm assets... ${Math.round(value * 100)}%`);
      }
    };

    const onLoadError = (_file: Phaser.Loader.File): void => {
      // Silently ignore failed image loads; ensureFallbackTextures will replace them
    };

    const onComplete = (): void => {
      this.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
      this.finishAndStartBattle();
    };

    this.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    this.load.once(Phaser.Loader.Events.COMPLETE, onComplete);

    for (const [key, url] of keysToLoad) {
      this.load.image(key, url);
    }

    this.load.start();
  }

  private finishAndStartBattle(): void {
    if (!this.scene || !this.sys || !this.sys.isActive()) {
      return;
    }
    ensureFallbackTextures(this);
    this.scene.start(BATTLE_SCENE_KEY, { bridge: this.bridge });
  }
}
