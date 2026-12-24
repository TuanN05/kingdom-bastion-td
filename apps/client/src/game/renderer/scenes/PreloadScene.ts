import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@kingdom-bastion/shared';
import { getCurrentLanguage, tStatic } from '../../../i18n';
import { ensureFallbackTextures } from '../ProceduralTextures';
import {
  sheetTextureKey,
  unitAnimKey,
  type BattleSceneBridge,
  type SpritesheetAnimSpec,
  type SpritesheetSpec,
} from '../types';

export const PRELOAD_SCENE_KEY = 'PreloadScene';
export const BATTLE_SCENE_KEY = 'BattleScene';

function isSpritesheetSpec(value: unknown): value is SpritesheetSpec {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.url === 'string' &&
    typeof rec.frameWidth === 'number' &&
    typeof rec.frameHeight === 'number' &&
    Boolean(rec.anims) &&
    typeof rec.anims === 'object'
  );
}

export class PreloadScene extends Phaser.Scene {
  private bridge: BattleSceneBridge;
  private progressBar?: Phaser.GameObjects.Rectangle;
  private statusText?: Phaser.GameObjects.Text;
  private loadedSpritesheets: Record<string, SpritesheetSpec> = {};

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
      .text(cx, cy + 32, tStatic('common.loading'), {
        fontFamily: "'Be Vietnam Pro', 'Inter', Arial, sans-serif",
        fontSize: '14px',
        color: '#cbd5e1',
      })
      .setOrigin(0.5);
  }

  private async loadManifestAndTextures(): Promise<void> {
    const imageManifest: Record<string, string> = {};
    const spritesheetManifest: Record<string, SpritesheetSpec> = {};

    try {
      const response = await fetch('/assets/manifest.json');
      if (response.ok) {
        const parsed = (await response.json()) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') {
            imageManifest[k] = v;
          } else if (k === 'spritesheets' && v && typeof v === 'object') {
            for (const [sheetAssetKey, specVal] of Object.entries(
              v as Record<string, unknown>,
            )) {
              if (isSpritesheetSpec(specVal)) {
                spritesheetManifest[sheetAssetKey] = specVal;
              }
            }
          }
        }
      }
    } catch {
      // Fall back completely to procedural stylized textures
    }

    if (!this.scene || !this.sys || !this.sys.isActive()) {
      return;
    }

    this.loadedSpritesheets = spritesheetManifest;

    const imagesToLoad = Object.entries(imageManifest).filter(
      ([key]) => !this.textures.exists(key),
    );
    const sheetsToLoad = Object.entries(spritesheetManifest).filter(
      ([assetKey]) => !this.textures.exists(sheetTextureKey(assetKey)),
    );

    if (imagesToLoad.length === 0 && sheetsToLoad.length === 0) {
      this.finishAndStartBattle();
      return;
    }

    const onProgress = (value: number): void => {
      if (this.progressBar) {
        this.progressBar.width = Math.max(4, Math.round(368 * value));
      }
      if (this.statusText) {
        const pct = Math.round(value * 100);
        this.statusText.setText(
          getCurrentLanguage() === 'vi'
            ? `Đang tải chiến trường... ${pct}%`
            : `Loading realm assets... ${pct}%`,
        );
      }
    };

    const onLoadError = (_file: Phaser.Loader.File): void => {
      // Silently ignore failed image/sheet loads; fallbacks will cover them cleanly
    };

    const onComplete = (): void => {
      this.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
      this.finishAndStartBattle();
    };

    this.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    this.load.once(Phaser.Loader.Events.COMPLETE, onComplete);

    for (const [key, url] of imagesToLoad) {
      this.load.image(key, url);
    }

    for (const [assetKey, spec] of sheetsToLoad) {
      this.load.spritesheet(sheetTextureKey(assetKey), spec.url, {
        frameWidth: spec.frameWidth,
        frameHeight: spec.frameHeight,
      });
    }

    this.load.start();
  }

  private registerSpritesheetAnimations(): void {
    for (const [assetKey, spec] of Object.entries(this.loadedSpritesheets)) {
      const texKey = sheetTextureKey(assetKey);
      if (!this.textures.exists(texKey)) continue;

      const texture = this.textures.get(texKey);
      // Keep pixel-art character spritesheets crisp; keep explosion smooth
      if (
        assetKey.startsWith('hero.') ||
        assetKey.startsWith('ally.') ||
        assetKey.startsWith('enemy.')
      ) {
        texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }

      // frameTotal includes __BASE so actual numbered frames are 0 .. frameTotal - 2
      const maxFrameIndex = Math.max(0, texture.frameTotal - 2);

      for (const [animName, animSpec] of Object.entries(spec.anims)) {
        if (!isAnimSpecValid(animSpec)) continue;
        const key = unitAnimKey(assetKey, animName);
        if (this.anims.exists(key)) continue;

        const start = Math.max(0, Math.min(animSpec.start, maxFrameIndex));
        const end = Math.max(start, Math.min(animSpec.end, maxFrameIndex));

        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(texKey, { start, end }),
          frameRate: Math.max(1, animSpec.frameRate),
          repeat: animSpec.repeat,
        });
      }
    }
  }

  private finishAndStartBattle(): void {
    if (!this.scene || !this.sys || !this.sys.isActive()) {
      return;
    }
    ensureFallbackTextures(this);
    this.registerSpritesheetAnimations();
    this.scene.start(BATTLE_SCENE_KEY, { bridge: this.bridge });
  }
}

function isAnimSpecValid(spec: unknown): spec is SpritesheetAnimSpec {
  if (!spec || typeof spec !== 'object') return false;
  const s = spec as Record<string, unknown>;
  return (
    typeof s.start === 'number' &&
    typeof s.end === 'number' &&
    typeof s.frameRate === 'number' &&
    typeof s.repeat === 'number'
  );
}
