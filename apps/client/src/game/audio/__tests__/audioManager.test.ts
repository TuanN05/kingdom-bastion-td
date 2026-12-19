import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../AudioManager';

class FakeGainParam {
  public value = 1;
  public setValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public setTargetAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public linearRampToValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public exponentialRampToValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public cancelScheduledValues = vi.fn();
}

class FakeAudioNode {
  public connect = vi.fn();
  public disconnect = vi.fn();
}

class FakeGainNode extends FakeAudioNode {
  public gain = new FakeGainParam();
}

class FakeBufferSource extends FakeAudioNode {
  public buffer: AudioBuffer | null = null;
  public loop = false;
  public playbackRate = new FakeGainParam();
  public onended: (() => void) | null = null;
  public started = false;
  public stopped = false;
  public start = vi.fn(() => {
    this.started = true;
  });
  public stop = vi.fn(() => {
    this.stopped = true;
  });
}

class FakeAudioContext {
  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public sampleRate = 22050;
  public destination = new FakeAudioNode();
  public sources: FakeBufferSource[] = [];
  public gains: FakeGainNode[] = [];
  public closed = false;

  public createGain(): GainNode {
    const g = new FakeGainNode();
    this.gains.push(g);
    return g as unknown as GainNode;
  }

  public createDynamicsCompressor(): DynamicsCompressorNode {
    return {
      connect: vi.fn(),
      disconnect: vi.fn(),
      threshold: new FakeGainParam(),
      knee: new FakeGainParam(),
      ratio: new FakeGainParam(),
      attack: new FakeGainParam(),
      release: new FakeGainParam(),
    } as unknown as DynamicsCompressorNode;
  }

  public createAnalyser(): AnalyserNode {
    return {
      connect: vi.fn(),
      disconnect: vi.fn(),
      fftSize: 256,
      getByteTimeDomainData: vi.fn((arr: Uint8Array) => {
        arr.fill(160);
      }),
    } as unknown as AnalyserNode;
  }

  public createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    } as unknown as AudioBuffer;
  }

  public createBufferSource(): AudioBufferSourceNode {
    const src = new FakeBufferSource();
    this.sources.push(src);
    return src as unknown as AudioBufferSourceNode;
  }

  public decodeAudioData = vi.fn(async (_buf: ArrayBuffer): Promise<AudioBuffer> => {
    return this.createBuffer(1, 22050, 22050);
  });

  public resume = vi.fn(async (): Promise<void> => {
    if (!this.closed) {
      this.state = 'running';
      this.currentTime = 0.1;
    }
  });

  public suspend = vi.fn(async (): Promise<void> => {
    if (!this.closed) {
      this.state = 'suspended';
    }
  });

  public close = vi.fn(async (): Promise<void> => {
    this.closed = true;
    this.state = 'closed';
  });
}

describe('AudioManager', () => {
  let contexts: FakeAudioContext[] = [];
  let originalWindow: typeof globalThis.window;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    contexts = [];
    originalWindow = globalThis.window;
    originalFetch = globalThis.fetch;

    const listeners = new Map<string, Set<EventListener>>();
    const mockWindow = {
      AudioContext: vi.fn(() => {
        const ctx = new FakeAudioContext();
        contexts.push(ctx);
        return ctx;
      }),
      addEventListener: vi.fn((type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      }),
      dispatchEvent: (evt: { type: string }) => {
        for (const fn of listeners.get(evt.type) ?? []) {
          fn(evt as Event);
        }
        return true;
      },
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };

    Object.defineProperty(globalThis, 'window', {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('audio-manifest.json')) {
        return {
          ok: true,
          json: async () => ({
            'bgm.menu': '/assets/audio/bgm_menu.wav',
            'bgm.battle': '/assets/audio/bgm_battle.wav',
            'sfx.ui_click': '/assets/audio/sfx_ui_click.wav',
            'sfx.arrow': '/assets/audio/sfx_arrow.wav',
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(64),
      } as unknown as Response;
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('cleanly revives after destroy() under React StrictMode double-mount', async () => {
    const audio = new AudioManager();

    // Mount 1 -> Cleanup 1 (destroy) -> Mount 2 (init again)
    await audio.init();
    audio.destroy();
    expect(audio.getDiagnostics().destroyed).toBe(true);

    await audio.init();
    const diag = audio.getDiagnostics();
    expect(diag.destroyed).toBe(false);
    expect(diag.initialized).toBe(true);
    expect(diag.manifestCount).toBe(4);
    expect(contexts.length).toBe(2);
    expect(contexts[1]!.closed).toBe(false);

    audio.destroy();
  });

  it('defers BGM while suspended and starts WAV BGM + first-click SFX on gesture unlock', async () => {
    const audio = new AudioManager();
    await audio.init();
    // Flush buffer decode microtasks
    await Promise.resolve();
    await Promise.resolve();

    const ctx = contexts[0]!;
    expect(ctx.state).toBe('suspended');

    // Request BGM before gesture
    audio.playBgm('bgm.menu');
    expect(audio.getDiagnostics().desiredBgmKey).toBe('bgm.menu');

    // First click SFX triggers resume and plays once running
    audio.playSfx('sfx.ui_click');
    await Promise.resolve();
    await Promise.resolve();

    expect(ctx.state).toBe('running');
    const diag = audio.getDiagnostics();
    expect(diag.activeBgmKey).toBe('bgm.menu');
    expect(diag.activeBgmIsProcedural).toBe(false);
    expect(diag.outputRms).toBeGreaterThan(0);

    // At least 1 looping BGM source + 1 SFX source started
    const loopingSources = ctx.sources.filter((s) => s.loop && s.started);
    const nonLoopingSources = ctx.sources.filter((s) => !s.loop && s.started);
    expect(loopingSources.length).toBeGreaterThanOrEqual(1);
    expect(nonLoopingSources.length).toBeGreaterThanOrEqual(1);

    audio.destroy();
  });
});
