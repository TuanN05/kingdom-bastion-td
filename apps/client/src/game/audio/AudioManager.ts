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

export interface AudioDiagnostics {
  state: AudioContextState | 'none';
  destroyed: boolean;
  initialized: boolean;
  manifestCount: number;
  decodedCount: number;
  failedCount: number;
  activeBgmKey: BgmKey | null;
  activeBgmIsProcedural: boolean;
  desiredBgmKey: BgmKey | null;
  muted: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  outputRms: number;
}

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.85,
  bgmVolume: 0.65,
  sfxVolume: 0.85,
  muted: false,
};

const MAX_POLYPHONY_PER_KEY = 3;
const SFX_COOLDOWN_MS = 65;
const BGM_CROSSFADE_SECONDS = 0.6;

const LOOPING_BGM_KEYS: ReadonlySet<BgmKey> = new Set([
  'bgm.menu',
  'bgm.battle',
  'bgm.boss',
]);

const UNLOCK_EVENTS: ReadonlyArray<keyof WindowEventMap> = [
  'pointerdown',
  'mousedown',
  'touchstart',
  'click',
  'keydown',
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;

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
  private lifecycleId = 0;
  private externalSuspended = false;
  private tabHidden = false;
  private silentUnlocked = false;

  private unlockHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  /**
   * Fetches `/assets/audio-manifest.json`, sets up Web Audio graph and
   * autoplay unlock / visibility lifecycle listeners.
   *
   * Safe under React 18 StrictMode double-mount: calling `init()` after
   * `destroy()` cleanly revives the instance with a fresh AudioContext.
   */
  public async init(): Promise<void> {
    if (this.initialized && !this.destroyed) return;

    // Revive cleanly if previously destroyed (e.g., React StrictMode remount)
    this.destroyed = false;
    this.initialized = true;
    const gen = ++this.lifecycleId;

    this.ensureContext();
    this.attachUnlockListeners();
    this.attachVisibilityListener();
    this.exposeDebugHandle();

    try {
      const response = await fetch('/assets/audio-manifest.json');
      if (this.isStale(gen)) return;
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

    if (this.isStale(gen)) return;

    // Kick off non-blocking background preloads for all manifest keys
    if (this.ctx) {
      for (const key of Object.keys(this.manifest)) {
        void this.loadBuffer(key, gen);
      }
    }

    // If a BGM was requested before manifest finished loading and audio is already unlocked,
    // upgrade smoothly from procedural fallback (or start playback) with the real WAV track.
    if (
      this.desiredBgmKey &&
      this.ctx &&
      this.ctx.state === 'running' &&
      (!this.activeBgm || this.activeBgm.isProcedural)
    ) {
      this.playBgm(this.desiredBgmKey);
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

    // Already playing the real WAV buffer for this BGM track
    if (this.activeBgm && this.activeBgm.key === key && !this.activeBgm.isProcedural) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) return;
    this.attachUnlockListeners();

    const gen = this.lifecycleId;

    // Always kick off WAV loading early so it is ready the instant the user interacts
    if (!this.buffers.has(key) && this.manifest[key] && !this.failedKeys.has(key)) {
      void this.loadBuffer(key, gen);
    }

    // If audio context is still locked by browser autoplay policy, defer playback
    // until the first user gesture unlocks AudioContext.
    if (ctx.state !== 'running') {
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

    // If file exists in manifest and hasn't failed yet, start procedural fallback
    // immediately and swap seamlessly to the WAV buffer once decoded.
    if (this.manifest[key] && !this.failedKeys.has(key)) {
      if (!this.activeBgm || this.activeBgm.key !== key) {
        this.startProceduralBgm(ctx, key);
      }

      void this.loadBuffer(key, gen).then((decoded) => {
        if (this.isStale(gen) || !decoded) return;
        if (this.desiredBgmKey !== key) return;
        const currentCtx = this.ctx;
        if (!currentCtx || currentCtx.state !== 'running') return;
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
    this.attachUnlockListeners();

    // If still suspended (e.g. very first click triggering a UI SFX), resume now
    // and play immediately once the AudioContext transitions to 'running'.
    if (ctx.state !== 'running') {
      const gen = this.lifecycleId;
      void this.tryResumeContext().then(() => {
        if (this.isStale(gen)) return;
        if (this.ctx && this.ctx.state === 'running') {
          this.dispatchSfx(this.ctx, key);
        }
      });
      return;
    }

    this.dispatchSfx(ctx, key);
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
        case 'MELEE_STRIKE':
          this.playSfx(event.isCrit ? 'sfx.crit' : 'sfx.sword');
          break;
        case 'HERO_SKILL_USED':
          this.playSfx(
            event.heroId === 'ignis'
              ? 'sfx.meteor'
              : event.heroId === 'lyra'
                ? 'sfx.magic'
                : 'sfx.reinforcements',
          );
          break;
        case 'SYNERGY_TRIGGERED':
          this.playSfx(
            event.synergy === 'shatter'
              ? 'sfx.crit'
              : event.synergy === 'superconduct'
                ? 'sfx.lightning'
                : event.synergy === 'inferno'
                  ? 'sfx.meteor'
                  : 'sfx.upgrade',
          );
          break;
        case 'LANDMARK_ACTIVATED':
          this.playSfx(
            event.kind === 'scout_windmill'
              ? 'sfx.reinforcements'
              : event.kind === 'bog_snare'
                ? 'sfx.magic'
                : event.kind === 'magma_geyser'
                  ? 'sfx.meteor'
                  : 'sfx.cannon',
          );
          break;
        case 'KILL_STREAK':
          this.playSfx(
            this.manifest['sfx.coin_collect'] ? 'sfx.coin_collect' : 'sfx.upgrade',
          );
          break;
        case 'BOSS_ABILITY':
          this.playSfx(
            event.ability === 'tower_stun'
              ? 'sfx.lightning'
              : event.ability === 'war_cry'
                ? 'sfx.wave_start'
                : 'sfx.magic',
          );
          break;
        case 'DAMAGE_DEALT':
          if (event.isCrit) {
            this.playSfx('sfx.crit');
          }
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

  /**
   * Returns the master bus AnalyserNode for live metering / QA verification.
   */
  public getMasterAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  /**
   * Computes current output RMS level (0..1) from the master bus AnalyserNode.
   */
  public getOutputRms(): number {
    if (!this.analyser || !this.analyserData || !this.ctx || this.ctx.state !== 'running') {
      return 0;
    }
    this.analyser.getByteTimeDomainData(this.analyserData);
    let sumSq = 0;
    for (let i = 0; i < this.analyserData.length; i++) {
      const centered = ((this.analyserData[i] ?? 128) - 128) / 128;
      sumSq += centered * centered;
    }
    return Math.sqrt(sumSq / this.analyserData.length);
  }

  /**
   * Snapshot of live audio subsystem state for diagnostics & verification.
   */
  public getDiagnostics(): AudioDiagnostics {
    return {
      state: this.ctx ? this.ctx.state : 'none',
      destroyed: this.destroyed,
      initialized: this.initialized,
      manifestCount: Object.keys(this.manifest).length,
      decodedCount: this.buffers.size,
      failedCount: this.failedKeys.size,
      activeBgmKey: this.activeBgm?.key ?? null,
      activeBgmIsProcedural: this.activeBgm?.isProcedural ?? false,
      desiredBgmKey: this.desiredBgmKey,
      muted: this.settings.muted,
      masterVolume: this.settings.masterVolume,
      bgmVolume: this.settings.bgmVolume,
      sfxVolume: this.settings.sfxVolume,
      outputRms: this.getOutputRms(),
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.lifecycleId += 1;
    this.destroyed = true;
    this.initialized = false;
    this.silentUnlocked = false;

    this.detachUnlockListeners();
    this.detachVisibilityListener();
    this.stopBgm();

    this.buffers.clear();
    this.loadingPromises.clear();
    this.failedKeys.clear();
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
    this.analyser = null;
    this.analyserData = null;

    if (typeof globalThis !== 'undefined') {
      const g = globalThis as Record<string, unknown>;
      if (g.__kingdomAudio === this) {
        delete g.__kingdomAudio;
      }
    }
  }

  private dispatchSfx(ctx: AudioContext, key: string): void {
    if (this.destroyed || !this.sfxGain || ctx.state !== 'running') return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const lastMs = this.lastSfxPlayedAt.get(key) ?? -Infinity;
    if (nowMs - lastMs < SFX_COOLDOWN_MS) {
      return;
    }

    const activeCount = this.activeSfxCounts.get(key) ?? 0;
    if (activeCount >= MAX_POLYPHONY_PER_KEY) {
      return;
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
      void this.loadBuffer(key, this.lifecycleId);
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

  private isStale(gen: number): boolean {
    return this.destroyed || this.lifecycleId !== gen;
  }

  private isSuspended(): boolean {
    return this.externalSuspended || this.tabHidden;
  }

  private ensureContext(): AudioContext | null {
    if (this.destroyed) return null;
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;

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
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      // Gentle master bus limiter to prevent clipping during hectic waves on mobile speakers
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(16, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);

      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.bgmGain = bgmGain;
      this.sfxGain = sfxGain;
      this.compressor = compressor;
      this.analyser = analyser;
      this.analyserData = new Uint8Array(analyser.fftSize);

      this.updateGainNodes();
      return ctx;
    } catch {
      return null;
    }
  }

  private updateGainNodes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const masterVal = this.settings.muted ? 0 : this.settings.masterVolume;

    if (this.ctx.state !== 'running') {
      // Set values directly while suspended so gain is immediately audible upon unlock
      this.masterGain.gain.value = masterVal;
      this.bgmGain.gain.value = this.settings.bgmVolume;
      this.sfxGain.gain.value = this.settings.sfxVolume;
      return;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.025);
    this.bgmGain.gain.setTargetAtTime(this.settings.bgmVolume, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.02);
  }

  private async loadBuffer(key: string, gen: number): Promise<AudioBuffer | null> {
    if (this.isStale(gen) || this.failedKeys.has(key)) return null;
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
        if (this.isStale(gen)) return null;
        if (!response.ok) {
          this.failedKeys.add(key);
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        if (this.isStale(gen) || ctx.state === 'closed') return null;

        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (!this.isStale(gen)) {
          this.buffers.set(key, decoded);
        }
        return decoded;
      } catch {
        if (!this.isStale(gen)) {
          this.failedKeys.add(key);
        }
        return null;
      } finally {
        if (!this.isStale(gen)) {
          this.loadingPromises.delete(key);
        }
      }
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  private startBufferBgm(ctx: AudioContext, key: BgmKey, buffer: AudioBuffer): void {
    if (!this.bgmGain || ctx.state !== 'running') return;

    this.fadeOutActiveBgm(BGM_CROSSFADE_SECONDS);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = LOOPING_BGM_KEYS.has(key);

    const trackGain = ctx.createGain();
    const now = ctx.currentTime;
    trackGain.gain.setValueAtTime(0.001, now);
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
    if (!this.bgmGain || ctx.state !== 'running') return;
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
    const ctx = this.ensureContext();
    if (!ctx || this.destroyed || this.isSuspended()) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Browser still requires user gesture
        return;
      }
    }

    if (this.destroyed || !this.ctx || this.ctx.state !== 'running') return;

    this.updateGainNodes();

    // Play a 1-sample silent buffer once to guarantee audio hardware unlock on mobile WebViews
    if (!this.silentUnlocked) {
      this.silentUnlocked = true;
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch {
        // ignore
      }
    }

    // Start (or upgrade) the desired BGM immediately upon unlock
    if (
      this.desiredBgmKey &&
      (!this.activeBgm || this.activeBgm.key !== this.desiredBgmKey)
    ) {
      this.playBgm(this.desiredBgmKey);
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
      if (this.destroyed) return;
      void this.tryResumeContext().then(() => {
        if (this.ctx && this.ctx.state === 'running') {
          this.detachUnlockListeners();
        }
      });
    };

    // Capture phase ensures AudioContext unlocks BEFORE React button onClick handlers fire
    for (const evt of UNLOCK_EVENTS) {
      window.addEventListener(evt, this.unlockHandler, {
        capture: true,
        passive: true,
      });
    }
  }

  private detachUnlockListeners(): void {
    if (typeof window === 'undefined' || !this.unlockHandler) return;
    for (const evt of UNLOCK_EVENTS) {
      window.removeEventListener(evt, this.unlockHandler, { capture: true });
    }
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

  private exposeDebugHandle(): void {
    if (typeof globalThis !== 'undefined') {
      (globalThis as Record<string, unknown>).__kingdomAudio = this;
    }
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
