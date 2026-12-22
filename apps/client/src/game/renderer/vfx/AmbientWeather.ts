import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, type BiomeTheme } from '@kingdom-bastion/shared';

interface WeatherMote {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  baseAlpha: number;
  spin: number;
  pulseAlpha: boolean;
}

interface CloudBand {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
}

const DEPTH_CLOUD_SHADOWS = 68;
const DEPTH_WEATHER_MOTES = 88;
const DEPTH_SKY_FLASH = 90;

/**
 * Lightweight, 100% object-pooled biome atmospheric weather layer.
 * Tailors subtle environmental motion to each of the 6 campaign/endless biomes
 * without obscuring gameplay readability or hurting Android 60 FPS budgets.
 */
export class AmbientWeather {
  private readonly biome: BiomeTheme;
  private readonly motes: WeatherMote[] = [];
  private readonly clouds: CloudBand[] = [];
  private readonly skyFlash?: Phaser.GameObjects.Rectangle;
  private readonly magmaRim?: Phaser.GameObjects.Rectangle;

  private elapsed = 0;
  private nextLightningAt = 6.5;
  private flashTimer = 0;

  constructor(scene: Phaser.Scene, biome: BiomeTheme) {
    this.biome = biome;

    switch (biome) {
      case 'emerald_valley':
        this.initEmeraldValley(scene);
        break;
      case 'misty_marsh':
        this.initMistyMarsh(scene);
        break;
      case 'frostpeak_pass':
        this.initFrostpeakPass(scene);
        break;
      case 'ashen_caldera':
        this.magmaRim = scene.add
          .rectangle(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - 14, LOGICAL_WIDTH, 44, 0xf97316, 0.08)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH_CLOUD_SHADOWS);
        this.initAshenCaldera(scene);
        break;
      case 'obsidian_bastion':
      case 'eternal_siege':
      default:
        this.skyFlash = scene.add
          .rectangle(
            LOGICAL_WIDTH / 2,
            LOGICAL_HEIGHT / 2,
            LOGICAL_WIDTH,
            LOGICAL_HEIGHT,
            biome === 'obsidian_bastion' ? 0xc084fc : 0xfde68a,
            0,
          )
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH_SKY_FLASH);
        this.initObsidianSiege(scene, biome);
        break;
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;

    // Slow drifting cloud shadows / swamp mist bands
    for (const cloud of this.clouds) {
      cloud.sprite.x += cloud.vx * dt;
      cloud.sprite.y += cloud.vy * dt;

      if (cloud.vx > 0 && cloud.sprite.x > LOGICAL_WIDTH + 260) {
        cloud.sprite.x = -260;
        cloud.sprite.y = 80 + Math.random() * (LOGICAL_HEIGHT - 160);
      } else if (cloud.vx < 0 && cloud.sprite.x < -260) {
        cloud.sprite.x = LOGICAL_WIDTH + 260;
        cloud.sprite.y = 80 + Math.random() * (LOGICAL_HEIGHT - 160);
      }
      if (cloud.sprite.y > LOGICAL_HEIGHT + 180) {
        cloud.sprite.y = -180;
      } else if (cloud.sprite.y < -180) {
        cloud.sprite.y = LOGICAL_HEIGHT + 180;
      }
    }

    // Floating biome particles (leaves, fireflies, snow, volcanic embers, ash)
    for (const m of this.motes) {
      const sway = Math.sin(this.elapsed * m.swayFreq + m.phase) * m.swayAmp;
      m.sprite.x += (m.vx + sway) * dt;
      m.sprite.y += m.vy * dt;
      m.sprite.rotation += m.spin * dt;

      if (m.pulseAlpha) {
        const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.elapsed * (m.swayFreq * 1.4) + m.phase));
        m.sprite.setAlpha(m.baseAlpha * pulse);
      }

      // Wrap seamlessly around 1280x720 bounds
      if (m.sprite.x > LOGICAL_WIDTH + 24) m.sprite.x = -24;
      else if (m.sprite.x < -24) m.sprite.x = LOGICAL_WIDTH + 24;

      if (m.sprite.y > LOGICAL_HEIGHT + 24) m.sprite.y = -24;
      else if (m.sprite.y < -24) m.sprite.y = LOGICAL_HEIGHT + 24;
    }

    // Warm magma edge pulse for Ashen Caldera
    if (this.magmaRim) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.1);
      this.magmaRim.setAlpha(0.05 + pulse * 0.06);
    }

    // Subtle distant lightning flicker for Obsidian Bastion & Eternal Siege
    if (this.skyFlash) {
      if (this.elapsed >= this.nextLightningAt) {
        this.flashTimer = 0.24;
        this.nextLightningAt = this.elapsed + 7.5 + Math.random() * 6.5;
      }
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        const t = this.flashTimer / 0.24;
        // Brief double-flicker falloff, capped at gentle 0.13 alpha
        const flicker = t > 0.65 ? 1 : t > 0.4 ? 0.35 : t / 0.4;
        this.skyFlash.setAlpha(0.13 * flicker);
      } else {
        this.skyFlash.setAlpha(0);
      }
    }
  }

  public destroy(): void {
    for (const m of this.motes) m.sprite.destroy();
    for (const c of this.clouds) c.sprite.destroy();
    this.skyFlash?.destroy();
    this.magmaRim?.destroy();
    this.motes.length = 0;
    this.clouds.length = 0;
  }

  private initEmeraldValley(scene: Phaser.Scene): void {
    // 3 ultra-soft slow cloud shadow bands gliding diagonally across the sunlit valley
    for (let i = 0; i < 3; i++) {
      const sprite = scene.add
        .image(
          (i / 3) * (LOGICAL_WIDTH + 400) - 180,
          120 + i * 210,
          'vfx.cloud_band',
        )
        .setScale(2.1 + i * 0.35, 1.55)
        .setRotation(-0.18)
        .setAlpha(0.38)
        .setDepth(DEPTH_CLOUD_SHADOWS);
      this.clouds.push({
        sprite,
        vx: 14 + i * 3.5,
        vy: 3.5 + i * 0.8,
      });
    }

    // 22 gently drifting sunlit leaves & flower petals
    const leafTints = [0x86efac, 0x4ade80, 0xfef08a, 0xfde68a, 0xbbf7d0];
    for (let i = 0; i < 22; i++) {
      const tint = leafTints[i % leafTints.length] ?? 0x86efac;
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          Math.random() * LOGICAL_HEIGHT,
          'vfx.leaf',
        )
        .setTint(tint)
        .setScale(0.45 + Math.random() * 0.4)
        .setAlpha(0.5 + Math.random() * 0.3)
        .setDepth(DEPTH_WEATHER_MOTES);

      this.motes.push({
        sprite,
        vx: 16 + Math.random() * 20,
        vy: 10 + Math.random() * 14,
        swayAmp: 14 + Math.random() * 14,
        swayFreq: 1.2 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        baseAlpha: 0.65,
        spin: (Math.random() - 0.5) * 2.2,
        pulseAlpha: false,
      });
    }
  }

  private initMistyMarsh(scene: Phaser.Scene): void {
    // 5 translucent swamp mist wisps
    for (let i = 0; i < 5; i++) {
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          90 + i * 130,
          'vfx.cloud_band',
        )
        .setTint(0x99f6e4)
        .setScale(1.8 + Math.random() * 0.8, 1.1)
        .setAlpha(0.16)
        .setDepth(DEPTH_CLOUD_SHADOWS);
      this.clouds.push({
        sprite,
        vx: 8 + Math.random() * 8,
        vy: (Math.random() - 0.5) * 2,
      });
    }

    // 20 softly pulsing glowing swamp fireflies (ADD blend)
    const fireflyTints = [0xfef08a, 0x6ee7b7, 0x5eead4, 0xd9f99d];
    for (let i = 0; i < 20; i++) {
      const tint = fireflyTints[i % fireflyTints.length] ?? 0xfef08a;
      const baseAlpha = 0.55 + Math.random() * 0.35;
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          Math.random() * LOGICAL_HEIGHT,
          'vfx.soft_glow',
        )
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.16 + Math.random() * 0.14)
        .setAlpha(baseAlpha)
        .setDepth(DEPTH_WEATHER_MOTES);

      this.motes.push({
        sprite,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 10,
        swayAmp: 18 + Math.random() * 16,
        swayFreq: 1.4 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
        spin: 0,
        pulseAlpha: true,
      });
    }
  }

  private initFrostpeakPass(scene: Phaser.Scene): void {
    // 36 slanted drifting snowflakes
    for (let i = 0; i < 36; i++) {
      const isSparkle = i % 7 === 0;
      const baseAlpha = isSparkle ? 0.8 : 0.45 + Math.random() * 0.35;
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          Math.random() * LOGICAL_HEIGHT,
          isSparkle ? 'vfx.spark' : 'vfx.circle',
        )
        .setTint(isSparkle ? 0xe0f2fe : 0xf8fafc)
        .setScale(isSparkle ? 0.2 : 0.1 + Math.random() * 0.14)
        .setAlpha(baseAlpha)
        .setDepth(DEPTH_WEATHER_MOTES);

      if (isSparkle) {
        sprite.setBlendMode(Phaser.BlendModes.ADD);
      }

      this.motes.push({
        sprite,
        vx: -28 - Math.random() * 24,
        vy: 38 + Math.random() * 34,
        swayAmp: 12 + Math.random() * 10,
        swayFreq: 1.5 + Math.random() * 1.2,
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
        spin: isSparkle ? 1.8 : 0,
        pulseAlpha: isSparkle,
      });
    }
  }

  private initAshenCaldera(scene: Phaser.Scene): void {
    // 34 rising glowing volcanic embers (ADD blend)
    const emberTints = [0xf97316, 0xfb923c, 0xfbbf24, 0xef4444];
    for (let i = 0; i < 34; i++) {
      const tint = emberTints[i % emberTints.length] ?? 0xf97316;
      const baseAlpha = 0.55 + Math.random() * 0.35;
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          Math.random() * LOGICAL_HEIGHT,
          i % 4 === 0 ? 'vfx.spark' : 'vfx.soft_glow',
        )
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(i % 4 === 0 ? 0.2 : 0.12 + Math.random() * 0.14)
        .setAlpha(baseAlpha)
        .setDepth(DEPTH_WEATHER_MOTES);

      this.motes.push({
        sprite,
        vx: 10 + Math.random() * 18,
        vy: -24 - Math.random() * 30,
        swayAmp: 16 + Math.random() * 16,
        swayFreq: 1.8 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
        spin: (Math.random() - 0.5) * 3,
        pulseAlpha: true,
      });
    }
  }

  private initObsidianSiege(scene: Phaser.Scene, biome: BiomeTheme): void {
    // 28 drifting battle ash motes + occasional embers
    const tints =
      biome === 'obsidian_bastion'
        ? [0x94a3b8, 0xc084fc, 0x64748b, 0xf43f5e]
        : [0xd6d3d1, 0xfbbf24, 0xf97316, 0x94a3b8];

    for (let i = 0; i < 28; i++) {
      const isGlow = i % 3 === 1;
      const tint = tints[i % tints.length] ?? 0x94a3b8;
      const baseAlpha = isGlow ? 0.65 : 0.38;
      const sprite = scene.add
        .image(
          Math.random() * LOGICAL_WIDTH,
          Math.random() * LOGICAL_HEIGHT,
          isGlow ? 'vfx.soft_glow' : 'vfx.circle',
        )
        .setTint(tint)
        .setScale(isGlow ? 0.15 : 0.09 + Math.random() * 0.09)
        .setAlpha(baseAlpha)
        .setDepth(DEPTH_WEATHER_MOTES);

      if (isGlow) {
        sprite.setBlendMode(Phaser.BlendModes.ADD);
      }

      this.motes.push({
        sprite,
        vx: -14 - Math.random() * 16,
        vy: isGlow ? -16 - Math.random() * 14 : 12 + Math.random() * 14,
        swayAmp: 15 + Math.random() * 12,
        swayFreq: 1.3 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
        spin: 0,
        pulseAlpha: isGlow,
      });
    }
  }
}
