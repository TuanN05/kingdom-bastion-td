/**
 * Pure Web Audio API procedural sound effect & fantasy BGM synthesizer.
 * Serves as an instant zero-asset fallback whenever a WAV buffer is still
 * loading, unavailable, or fails to decode.
 */

export type BgmKey =
  | 'bgm.menu'
  | 'bgm.battle'
  | 'bgm.boss'
  | 'bgm.victory'
  | 'bgm.defeat';

interface ProceduralBgmHandle {
  stop: () => void;
}

export class ProceduralSfx {
  private noiseBuffer: AudioBuffer | null = null;

  /**
   * Plays a synthesized SFX routed into `destination` at the current audio clock.
   * Applies subtle pitch variance via `pitchMultiplier` (default ~0.95..1.05).
   */
  public play(
    ctx: AudioContext,
    destination: AudioNode,
    key: string,
    pitchMultiplier = 1,
  ): void {
    const now = ctx.currentTime;
    const rate = Math.max(0.7, Math.min(1.4, pitchMultiplier));

    switch (key) {
      case 'sfx.arrow':
        this.playBowTwang(ctx, destination, now, rate);
        break;
      case 'sfx.cannon':
        this.playCannonBoom(ctx, destination, now, rate);
        break;
      case 'sfx.magic':
        this.playMagicChime(ctx, destination, now, rate);
        break;
      case 'sfx.lightning':
        this.playLightningZap(ctx, destination, now, rate);
        break;
      case 'sfx.sword':
        this.playSwordClash(ctx, destination, now, rate);
        break;
      case 'sfx.build':
        this.playBuildThud(ctx, destination, now, rate);
        break;
      case 'sfx.upgrade':
        this.playUpgradeFanfare(ctx, destination, now, rate);
        break;
      case 'sfx.sell':
        this.playGoldCoins(ctx, destination, now, rate);
        break;
      case 'sfx.enemy_die':
        this.playEnemyDie(ctx, destination, now, rate);
        break;
      case 'sfx.wave_start':
        this.playWarHorn(ctx, destination, now, rate);
        break;
      case 'sfx.life_lost':
        this.playLifeLost(ctx, destination, now, rate);
        break;
      case 'sfx.meteor':
        this.playMeteorStrike(ctx, destination, now, rate);
        break;
      case 'sfx.reinforcements':
        this.playReinforcementsHorn(ctx, destination, now, rate);
        break;
      case 'sfx.crit':
        this.playCritStrike(ctx, destination, now, rate);
        break;
      case 'sfx.coin_collect':
        this.playGoldCoins(ctx, destination, now, rate);
        break;
      case 'sfx.ui_click':
      default:
        this.playUiClick(ctx, destination, now, rate);
        break;
    }
  }

  /**
   * Starts a subtle medieval fantasy arpeggio synth loop (or short fanfare for
   * victory/defeat) as a fallback BGM when WAV files are unavailable.
   */
  public startBgm(
    ctx: AudioContext,
    destination: AudioNode,
    key: BgmKey,
  ): ProceduralBgmHandle {
    let stopped = false;
    let timerId: number | null = null;
    const activeNodes = new Set<AudioNode>();

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    trackGain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 0.6);
    trackGain.connect(destination);
    activeNodes.add(trackGain);

    // Medieval modal scales (D Dorian / D Phrygian / D Major / D Minor)
    const patterns: Record<BgmKey, { notes: number[]; stepMs: number; loop: boolean; wave: OscillatorType }> = {
      'bgm.menu': {
        notes: [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63],
        stepMs: 520,
        loop: true,
        wave: 'triangle',
      },
      'bgm.battle': {
        notes: [293.66, 329.63, 349.23, 440.0, 392.0, 349.23, 329.63, 261.63],
        stepMs: 300,
        loop: true,
        wave: 'sawtooth',
      },
      'bgm.boss': {
        notes: [146.83, 155.56, 220.0, 155.56, 146.83, 207.65, 196.0, 155.56],
        stepMs: 220,
        loop: true,
        wave: 'sawtooth',
      },
      'bgm.victory': {
        notes: [293.66, 369.99, 440.0, 587.33, 739.99, 880.0],
        stepMs: 180,
        loop: false,
        wave: 'triangle',
      },
      'bgm.defeat': {
        notes: [293.66, 261.63, 233.08, 220.0, 174.61],
        stepMs: 360,
        loop: false,
        wave: 'sine',
      },
    };

    const spec = patterns[key];
    let stepIdx = 0;

    const playStep = (): void => {
      if (stopped || ctx.state === 'closed') return;
      if (ctx.state !== 'running') {
        timerId = window.setTimeout(playStep, spec.stepMs);
        return;
      }
      if (!spec.loop && stepIdx >= spec.notes.length) {
        return;
      }

      const freq = spec.notes[stepIdx % spec.notes.length] ?? 293.66;
      const now = ctx.currentTime;
      const dur = (spec.stepMs / 1000) * 1.45;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();

      osc.type = spec.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(key === 'bgm.boss' ? 680 : 1200, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(trackGain);

      osc.start(now);
      osc.stop(now + dur + 0.02);

      // Subtle low drone on every 4th beat for looping themes
      if (spec.loop && stepIdx % 4 === 0) {
        const bass = ctx.createOscillator();
        const bassEnv = ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(freq * 0.5, now);
        bassEnv.gain.setValueAtTime(0.0001, now);
        bassEnv.gain.linearRampToValueAtTime(0.18, now + 0.08);
        bassEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur * 2.5);
        bass.connect(bassEnv);
        bassEnv.connect(trackGain);
        bass.start(now);
        bass.stop(now + dur * 2.6);
      }

      stepIdx += 1;
      if (spec.loop || stepIdx < spec.notes.length) {
        timerId = window.setTimeout(playStep, spec.stepMs);
      }
    };

    playStep();

    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        try {
          const now = ctx.currentTime;
          trackGain.gain.cancelScheduledValues(now);
          trackGain.gain.setValueAtTime(Math.max(0.0001, trackGain.gain.value), now);
          trackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
          window.setTimeout(() => {
            try {
              trackGain.disconnect();
            } catch {
              // ignore disconnect errors
            }
          }, 300);
        } catch {
          // ignore if context closed
        }
        activeNodes.clear();
      },
    };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playBowTwang(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(170 * rate, now + 0.09);

    env.gain.setValueAtTime(0.24, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle air whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800 * rate, now);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.12, now);
    nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    noise.connect(filter);
    filter.connect(nEnv);
    nEnv.connect(dest);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  private playCannonBoom(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.34);

    env.gain.setValueAtTime(0.5, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.4);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650 * rate, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.32);

    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.38, now);
    nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    noise.connect(filter);
    filter.connect(nEnv);
    nEnv.connect(dest);
    noise.start(now);
    noise.stop(now + 0.36);
  }

  private playMagicChime(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const freqs = [660, 990];
    freqs.forEach((base, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(base * rate, now + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(base * 1.45 * rate, now + 0.22);

      env.gain.setValueAtTime(0.001, now + idx * 0.025);
      env.gain.linearRampToValueAtTime(0.18, now + idx * 0.025 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.connect(env);
      env.connect(dest);
      osc.start(now + idx * 0.025);
      osc.stop(now + 0.28);
    });
  }

  private playLightningZap(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(220 * rate, now + 0.14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(550, now);

    env.gain.setValueAtTime(0.24, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  private playSwordClash(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const freqs = [1180, 1740, 2420];
    freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f * rate, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.85 * rate, now + 0.12);
      env.gain.setValueAtTime(0.07, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(env);
      env.connect(dest);
      osc.start(now);
      osc.stop(now + 0.14);
    });
  }

  private playBuildThud(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);
    env.gain.setValueAtTime(0.32, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.2);

    const chime = ctx.createOscillator();
    const cEnv = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(523.25 * rate, now + 0.06);
    cEnv.gain.setValueAtTime(0.14, now + 0.06);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    chime.connect(cEnv);
    cEnv.connect(dest);
    chime.start(now + 0.06);
    chime.stop(now + 0.26);
  }

  private playUpgradeFanfare(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(n * rate, t);
      env.gain.setValueAtTime(0.18, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  private playGoldCoins(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const notes = [1318.5, 1760];
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(n * rate, t);
      env.gain.setValueAtTime(0.18, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  private playEnemyDie(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(72 * rate, now + 0.14);
    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private playWarHorn(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(196 * rate, now);
    osc.frequency.linearRampToValueAtTime(220 * rate, now + 0.18);
    osc.frequency.setValueAtTime(220 * rate, now + 0.45);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.25, now + 0.08);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.68);
  }

  private playLifeLost(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210 * rate, now);
    osc.frequency.linearRampToValueAtTime(110 * rate, now + 0.35);
    env.gain.setValueAtTime(0.28, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private playMeteorStrike(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    // Rumble + fiery explosion
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.65);
    env.gain.setValueAtTime(0.55, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.75);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.68);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.42, now);
    nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    noise.connect(filter);
    filter.connect(nEnv);
    nEnv.connect(dest);
    noise.start(now);
    noise.stop(now + 0.72);
  }

  private playReinforcementsHorn(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const notes = [293.66, 369.99, 440.0];
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(n * rate, t);
      env.gain.setValueAtTime(0.22, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  private playCritStrike(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const notes = [987.77, 1479.98];
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.03;
      osc.frequency.setValueAtTime(n * rate, t);
      osc.frequency.exponentialRampToValueAtTime(n * 1.15 * rate, t + 0.14);
      env.gain.setValueAtTime(0.18, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  private playUiClick(ctx: AudioContext, dest: AudioNode, now: number, rate: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(420 * rate, now + 0.045);
    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
