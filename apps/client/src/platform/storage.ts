import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const KEY_PREFIX = 'kb_td_v1:';
const DEVICE_ID_KEY = 'device_id';

const isNative = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const storage = {
  async getItem(key: string): Promise<string | null> {
    const fullKey = `${KEY_PREFIX}${key}`;
    if (isNative()) {
      try {
        const result = await Preferences.get({ key: fullKey });
        return result.value ?? null;
      } catch {
        return null;
      }
    }
    try {
      return window.localStorage.getItem(fullKey);
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const fullKey = `${KEY_PREFIX}${key}`;
    if (isNative()) {
      try {
        await Preferences.set({ key: fullKey, value });
        return;
      } catch {
        // Fallback to localStorage below
      }
    }
    try {
      window.localStorage.setItem(fullKey, value);
    } catch {
      // Storage quota or restricted mode; ignore gracefully
    }
  },

  async removeItem(key: string): Promise<void> {
    const fullKey = `${KEY_PREFIX}${key}`;
    if (isNative()) {
      try {
        await Preferences.remove({ key: fullKey });
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // Ignore
    }
  },

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  async setJson<T>(key: string, value: T): Promise<void> {
    await this.setItem(key, JSON.stringify(value));
  },
};

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await storage.getItem(DEVICE_ID_KEY);
  if (existing && existing.length >= 8) {
    return existing;
  }
  const created = generateId('dev');
  await storage.setItem(DEVICE_ID_KEY, created);
  return created;
}

export function createLocalPlayerId(): string {
  return generateId('guest');
}
