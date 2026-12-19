import type { AudioSettings, GameEngineEvent } from '@kingdom-bastion/shared';
import type { GameEngine } from '../engine';
import { ProceduralSfx, type BgmKey } from './ProceduralSfx';

export type { BgmKey } from './ProceduralSfx';

interface ActiveBgmTrack {
  key: BgmKey;
  source?: AudioBufferSourceNode;
  gain?: GainNode;
  proceduralStop?: () => void;
  isProcedural: boolean;
}

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.85,
  bgmVolume: 0.65,
  sfxVolume: 0.85,
  muted: false,
};

const MAX_POLYPHONY_PER_KEY = 3;
const SFX_COOLDOWN_MS = 65;
const BGM_CROSSFADE_SECONDS = 0.75;

const LOOPING_BGM_KEYS: ReadonlySet<BgmKey> = new Set([
  'bgm.menu',
  'bgm.battle',
  'bgm.boss',
]);

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private manifest: Record<string, string> = {};
  private buffers = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private failedKeys = new Set<string>();

  private activeBgm: ActiveBgmTrack | null = null;
  private desiredBgmKey: BgmKey | null = null;

  private activeSfxCounts = new Map<string, number>();
  private lastSfxPlayedAt = new Map<string, number>();

  private procedural = new ProceduralSfx();
  private initialized = false;
  private destroyed = false;
  private externalSuspended = false;
  private tabHidden = false;

  private unlockHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  /**
   * Fetches `/assets/audio-manifest.json`, sets up Web Audio graph and
   * autoplay unlock / visibility lifecycle listeners.
   */
  public async init(): Promise<void> {
    if (this.initialized || this.destroyed) return;
    this.initialized = true;

    this.ensureContext();
    this.attachUnlockListeners();
    this.attachVisibilityListener();

    try {
      const response = await fetch('/assets/audio-manifest.json');
      if (response.ok) {
        const parsed = (await response.json()) as Record<string, unknown>;
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string') {
            this.manifest[key] = value;
          }
        }
      }
    } catch {
      // Gracefully operate with ProceduralSfx fallbacks if manifest is missing or offline
    }

    // Kick off non-blocking background preloads for all manifest keys
    if (this.ctx) {
      for (const key of Object.keys(this.manifest)) {
        void this.loadBuffer(key);
      }
    }
  }

  public applySettings(settings: AudioSettings): void {
    this.settings = {
      masterVolume: clamp01(settings.masterVolume),
      bgmVolume: clamp01(settings.bgmVolume),
      sfxVolume: clamp01(settings.sfxVolume),
      muted: Boolean(settings.muted),
    };
    this.updateGainNodes();
  }

  public playBgm(key: BgmKey): void {
    if (this.destroyed) return;
    this.desiredBgmKey = key;

    // Already playing the real buffer for this BGM track
    if (this.activeBgm && this.activeBgm.key === key && !this.activeBgm.isProcedural) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) return;

    // If audio context is still locked by browser autoplay policy, preload buffer
    // in background and defer actual playback until the first user gesture unlocks audio.
    if (ctx.state === 'suspended') {
      if (this.manifest[key] && !this.failedKeys.has(key)) {
        void this.loadBuffer(key);
      }
      if (!this.isSuspended()) {
        void this.tryResumeContext();
      }
      return;
    }

    const existingBuffer = this.buffers.get(key);
    if (existingBuffer) {
      this.startBufferBgm(ctx, key, existingBuffer);
      return;
    }

    // If file exists in manifest and hasn't failed yet, start loading it
    if (this.manifest[key] && !this.failedKeys.has(key)) {
      // Start subtle procedural fallback immediately only if nothing is playing for this key
      if (!this.activeBgm || this.activeBgm.key !== key) {
        this.startProceduralBgm(ctx, key);
      }

      void this.loadBuffer(key).then((decoded) => {
        if (this.destroyed || !decoded) return;
        if (this.desiredBgmKey !== key) return;
        const currentCtx = this.ctx;
        if (!currentCtx || currentCtx.state === 'closed') return;
        this.startBufferBgm(currentCtx, key, decoded);
      });
      return;
    }

    // Manifest key missing or failed: use procedural fantasy loop
    if (!this.activeBgm || this.activeBgm.key !== key) {
      this.startProceduralBgm(ctx, key);
    }
  }

  public stopBgm(): void {
    this.desiredBgmKey = null;
    this.fadeOutActiveBgm(0.35);
  }

  /**
   * Plays an SFX with strict polyphony limiting (max 3 simultaneous per key),
   * 65ms cooldown, and ±5% pitch variation. Falls back to ProceduralSfx if needed.
   */
  public playSfx(key: string): void {
    if (this.destroyed || this.settings.muted || this.isSuspended()) return;
    if (this.settings.masterVolume <= 0.001 || this.settings.sfxVolume <= 0.001) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const lastMs = this.lastSfxPlayedAt.get(key) ?? -Infinity;
    if (nowMs - lastMs < SFX_COOLDOWN_MS) {
      return;
    }

    const activeCount = this.activeSfxCounts.get(key) ?? 0;
    if (activeCount >= MAX_POLYPHONY_PER_KEY) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    if (ctx.state === 'suspended') {
      void this.tryResumeContext();
      if (ctx.state === 'suspended') {
        return;
      }
    }

    this.lastSfxPlayedAt.set(key, nowMs);

    // ±5% pitch detune variation (0.95 .. 1.05)
    const pitchRate = 0.95 + Math.random() * 0.1;

    const buffer = this.buffers.get(key);
    if (buffer) {
      this.activeSfxCounts.set(key, activeCount + 1);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(pitchRate, ctx.currentTime);
      source.connect(this.sfxGain);

      source.onended = () => {
        const count = this.activeSfxCounts.get(key) ?? 1;
        if (count <= 1) {
          this.activeSfxCounts.delete(key);
        } else {
          this.activeSfxCounts.set(key, count - 1);
        }
        try {
          source.disconnect();
        } catch {
          // ignore
        }
      };

      try {
        source.start(ctx.currentTime);
      } catch {
        const count = this.activeSfxCounts.get(key) ?? 1;
        this.activeSfxCounts.set(key, Math.max(0, count - 1));
      }
      return;
    }

    // Trigger lazy load if present in manifest and not failed
    if (this.manifest[key] && !this.failedKeys.has(key)) {
      void this.loadBuffer(key);
    }

    // Immediate procedural SFX fallback (short tracked voice slot)
    this.activeSfxCounts.set(key, activeCount + 1);
    try {
      this.procedural.play(ctx, this.sfxGain, key, pitchRate);
    } finally {
      window.setTimeout(() => {
        const count = this.activeSfxCounts.get(key) ?? 1;
        if (count <= 1) {
          this.activeSfxCounts.delete(key);
        } else {
          this.activeSfxCounts.set(key, count - 1);
        }
      }, 220);
    }
  }

  /**
   * Subscribes to GameEngine events and triggers SFX & BGM transitions automatically.
   */
  public bindEngine(engine: GameEngine): () => void {
    let bossBgmActive = false;

    const unsubscribe = engine.subscribe((event: GameEngineEvent) => {
      if (this.destroyed) return;

      switch (event.type) {
        case 'TOWER_BUILT':
          this.playSfx('sfx.build');
          break;
        case 'TOWER_UPGRADED':
          this.playSfx('sfx.upgrade');
          break;
        case 'TOWER_SOLD':
          this.playSfx('sfx.sell');
          break;
        case 'PROJECTILE_FIRED':
          this.playSfx(event.sfxKey || 'sfx.arrow');
          break;
        case 'ENEMY_KILLED':
          this.playSfx('sfx.enemy_die');
          break;
        case 'ENEMY_LEAKED':
          this.playSfx('sfx.life_lost');
          break;
        case 'SPELL_CAST':
          this.playSfx(
            event.spellId === 'meteor_strike' ? 'sfx.meteor' : 'sfx.reinforcements',
          );
          break;
        case 'WAVE_STARTED':
          this.playSfx('sfx.wave_start');
          break;
        case 'ENEMY_SPAWNED':
          if (event.isBoss && !bossBgmActive) {
            bossBgmActive = true;
            this.playBgm('bgm.boss');
          }
          break;
        case 'BATTLE_ENDED':
          bossBgmActive = false;
          this.playBgm(event.victory ? 'bgm.victory' : 'bgm.defeat');
          break;
        default:
          break;
      }
    });

    return () => {
      unsubscribe();
    };
  }

  /**
   * External lifecycle hook (e.g., Capacitor App state change on Android).
   */
  public setSuspended(suspended: boolean): void {
    this.externalSuspended = suspended;
    this.syncSuspendState();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.detachUnlockListeners();
    this.detachVisibilityListener();
    this.stopBgm();

    this.buffers.clear();
    this.loadingPromises.clear();
    this.activeSfxCounts.clear();
    this.lastSfxPlayedAt.clear();

    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {
        // ignore close errors
      });
    }
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.compressor = null;
  }

  private isSuspended(): boolean {
    return this.externalSuspended || this.tabHidden;
  }

  private ensureContext(): AudioContext | null {
    if (this.destroyed) return null;
    if (this.ctx) return this.ctx;

    const AudioCtxCtor =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;

    if (!AudioCtxCtor) {
      return null;
    }

    try {
      const ctx = new AudioCtxCtor();
      const masterGain = ctx.createGain();
      const bgmGain = ctx.createGain();
      const sfxGain = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();

      // Gentle master bus limiter to prevent clipping during hectic waves on mobile speakers
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(16, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);

      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.bgmGain = bgmGain;
      this.sfxGain = sfxGain;
      this.compressor = compressor;

      this.updateGainNodes();
      return ctx;
    } catch {
      return null;
    }
  }

  private updateGainNodes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const masterVal = this.settings.muted ? 0 : this.settings.masterVolume;

    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.025);
    this.bgmGain.gain.setTargetAtTime(this.settings.bgmVolume, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.02);
  }

  private async loadBuffer(key: string): Promise<AudioBuffer | null> {
    if (this.destroyed || this.failedKeys.has(key)) return null;
    const cached = this.buffers.get(key);
    if (cached) return cached;

    const inFlight = this.loadingPromises.get(key);
    if (inFlight) return inFlight;

    const url = this.manifest[key];
    const ctx = this.ctx;
    if (!url || !ctx) return null;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          this.failedKeys.add(key);
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        if (this.destroyed || ctx.state === 'closed') return null;

        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (!this.destroyed) {
          this.buffers.set(key, decoded);
        }
        return decoded;
      } catch {
        this.failedKeys.add(key);
        return null;
      } finally {
        this.loadingPromises.delete(key);
      }
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  private startBufferBgm(ctx: AudioContext, key: BgmKey, buffer: AudioBuffer): void {
    if (!this.bgmGain) return;

    this.fadeOutActiveBgm(BGM_CROSSFADE_SECONDS);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = LOOPING_BGM_KEYS.has(key);

    const trackGain = ctx.createGain();
    const now = ctx.currentTime;
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(1.0, now + BGM_CROSSFADE_SECONDS);

    source.connect(trackGain);
    trackGain.connect(this.bgmGain);

    const track: ActiveBgmTrack = {
      key,
      source,
      gain: trackGain,
      isProcedural: false,
    };

    source.onended = () => {
      if (this.activeBgm === track) {
        this.activeBgm = null;
      }
      try {
        source.disconnect();
        trackGain.disconnect();
      } catch {
        // ignore
      }
    };

    this.activeBgm = track;
    try {
      source.start(now);
    } catch {
      this.activeBgm = null;
    }
  }

  private startProceduralBgm(ctx: AudioContext, key: BgmKey): void {
    if (!this.bgmGain) return;
    this.fadeOutActiveBgm(0.4);

    const handle = this.procedural.startBgm(ctx, this.bgmGain, key);
    this.activeBgm = {
      key,
      proceduralStop: handle.stop,
      isProcedural: true,
    };
  }

  private fadeOutActiveBgm(durationSeconds: number): void {
    const prev = this.activeBgm;
    if (!prev) return;
    this.activeBgm = null;

    if (prev.proceduralStop) {
      prev.proceduralStop();
    }

    if (prev.source && prev.gain && this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      const gainNode = prev.gain;
      const sourceNode = prev.source;
      try {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
        gainNode.gain.linearRampToValueAtTime(0.0001, now + durationSeconds);
        sourceNode.stop(now + durationSeconds + 0.05);
      } catch {
        try {
          sourceNode.stop();
        } catch {
          // already stopped
        }
      }
    }
  }

  private async tryResumeContext(): Promise<void> {
    if (!this.ctx || this.destroyed || this.isSuspended()) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
        // If a BGM was requested while locked, ensure it is playing cleanly now
        if (this.desiredBgmKey && !this.activeBgm) {
          this.playBgm(this.desiredBgmKey);
        }
      } catch {
        // Browser still requires user gesture
      }
    }
  }

  private syncSuspendState(): void {
    if (!this.ctx || this.destroyed || this.ctx.state === 'closed') return;
    if (this.isSuspended()) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {
          // ignore
        });
      }
    } else if (this.ctx.state === 'suspended') {
      void this.tryResumeContext();
    }
  }

  private attachUnlockListeners(): void {
    if (typeof window === 'undefined' || this.unlockHandler) return;
    this.unlockHandler = () => {
      void this.tryResumeContext().then(() => {
        if (this.ctx && this.ctx.state === 'running') {
          this.detachUnlockListeners();
        }
      });
    };

    window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
    window.addEventListener('keydown', this.unlockHandler, { passive: true });
    window.addEventListener('touchstart', this.unlockHandler, { passive: true });
  }

  private detachUnlockListeners(): void {
    if (typeof window === 'undefined' || !this.unlockHandler) return;
    window.removeEventListener('pointerdown', this.unlockHandler);
    window.removeEventListener('keydown', this.unlockHandler);
    window.removeEventListener('touchstart', this.unlockHandler);
    this.unlockHandler = null;
  }

  private attachVisibilityListener(): void {
    if (typeof document === 'undefined' || this.visibilityHandler) return;
    this.tabHidden = document.hidden;
    this.visibilityHandler = () => {
      this.tabHidden = document.hidden;
      this.syncSuspendState();
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private detachVisibilityListener(): void {
    if (typeof document === 'undefined' || !this.visibilityHandler) return;
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.visibilityHandler = null;
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
