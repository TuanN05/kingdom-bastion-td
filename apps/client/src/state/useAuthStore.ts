import { create } from 'zustand';
import type { AuthUserDTO } from '@kingdom-bastion/shared';
import {
  apiClient,
  ApiRequestError,
  getOrCreateDeviceId,
  storage,
  syncManager,
  type SyncStatus,
} from '../platform';
import { useProfileStore } from './useProfileStore';

const AUTH_TOKEN_KEY = 'auth_token';
const AUTH_USER_KEY = 'auth_user';

interface AuthStoreState {
  token: string | null;
  user: AuthUserDTO | null;
  initialized: boolean;
  authLoading: boolean;
  authError: string | null;
  syncStatus: SyncStatus;
  pendingCount: number;
  lastSyncedAt: string | null;
  syncError: string | null;

  initSession: () => Promise<void>;
  register: (username: string, password: string) => Promise<boolean>;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  forceSync: () => Promise<boolean>;
  clearError: () => void;
}

let syncListenerBound = false;

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  token: null,
  user: null,
  initialized: false,
  authLoading: false,
  authError: null,
  syncStatus: 'offline',
  pendingCount: 0,
  lastSyncedAt: null,
  syncError: null,

  initSession: async () => {
    if (!syncListenerBound) {
      syncListenerBound = true;
      syncManager.attachNetworkListeners();
      syncManager.subscribe((syncState) => {
        set({
          syncStatus: syncState.status,
          pendingCount: syncState.pendingCount,
          lastSyncedAt: syncState.lastSyncedAt,
          syncError: syncState.lastError,
        });
      });
    }

    const profileStore = useProfileStore.getState();
    const localSave = profileStore.hydrated
      ? profileStore.save
      : await profileStore.hydrate();

    const deviceId = await getOrCreateDeviceId();
    const savedToken = await storage.getItem(AUTH_TOKEN_KEY);
    const savedUser = await storage.getJson<AuthUserDTO>(AUTH_USER_KEY);

    if (savedToken) {
      apiClient.setToken(savedToken);
      set({ token: savedToken, user: savedUser });
    }

    await syncManager.refreshPendingCount();

    // Attempt online guest/session handshake; silently stay offline if server unreachable
    try {
      let activeUser = savedUser;

      if (savedToken) {
        try {
          activeUser = await apiClient.getMe();
          await storage.setJson(AUTH_USER_KEY, activeUser);
          set({ user: activeUser });
        } catch (err) {
          if (err instanceof ApiRequestError && err.statusCode === 401) {
            apiClient.setToken(null);
            await storage.removeItem(AUTH_TOKEN_KEY);
            activeUser = null;
          } else {
            throw err;
          }
        }
      }

      if (!apiClient.getToken()) {
        const guestAuth = await apiClient.guestAuth({
          deviceId,
          preferredUsername: localSave.profile.username,
        });
        apiClient.setToken(guestAuth.token);
        activeUser = guestAuth.user;
        await storage.setItem(AUTH_TOKEN_KEY, guestAuth.token);
        await storage.setJson(AUTH_USER_KEY, guestAuth.user);
        set({ token: guestAuth.token, user: guestAuth.user });
      }

      if (activeUser) {
        await useProfileStore.getState().bindUserIdentity({
          playerId: activeUser.id,
          username: activeUser.username,
          isGuest: activeUser.isGuest,
        });
      }

      const mergedSave = await syncManager.pullAndMergeSave(useProfileStore.getState().save);
      await useProfileStore.getState().setSaveFromRemote(mergedSave);
      await syncManager.flushQueue((merged) => {
        void useProfileStore.getState().setSaveFromRemote(merged);
      });

      const remoteConfig = await syncManager.fetchRemoteConfig();
      if (remoteConfig) {
        useProfileStore.getState().setRemoteConfig(remoteConfig);
      }
    } catch {
      // Offline-first: app remains 100% playable using local save
      if (!savedUser) {
        set({
          user: {
            id: localSave.profile.playerId,
            username: localSave.profile.username,
            isGuest: true,
            createdAt: localSave.updatedAt,
          },
        });
      }
    } finally {
      set({ initialized: true });
    }
  },

  register: async (username, password) => {
    set({ authLoading: true, authError: null });
    try {
      const deviceId = await getOrCreateDeviceId();
      const res = await apiClient.register({
        username: username.trim(),
        password,
        deviceId,
      });

      apiClient.setToken(res.token);
      await storage.setItem(AUTH_TOKEN_KEY, res.token);
      await storage.setJson(AUTH_USER_KEY, res.user);

      await useProfileStore.getState().bindUserIdentity({
        playerId: res.user.id,
        username: res.user.username,
        isGuest: false,
      });

      const synced = await syncManager.saveAndSync(useProfileStore.getState().save);
      await useProfileStore.getState().setSaveFromRemote(synced);
      await syncManager.flushQueue();

      set({ token: res.token, user: res.user, authLoading: false, authError: null });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiRequestError && err.isNetworkError
          ? 'Server unreachable. You can keep playing offline and register once online.'
          : err instanceof Error
            ? err.message
            : 'Registration failed';
      set({ authLoading: false, authError: msg });
      return false;
    }
  },

  login: async (username, password) => {
    set({ authLoading: true, authError: null });
    try {
      const res = await apiClient.login({
        username: username.trim(),
        password,
      });

      apiClient.setToken(res.token);
      await storage.setItem(AUTH_TOKEN_KEY, res.token);
      await storage.setJson(AUTH_USER_KEY, res.user);

      await useProfileStore.getState().bindUserIdentity({
        playerId: res.user.id,
        username: res.user.username,
        isGuest: false,
      });

      const merged = await syncManager.pullAndMergeSave(useProfileStore.getState().save);
      await useProfileStore.getState().setSaveFromRemote(merged);
      await syncManager.flushQueue((m) => {
        void useProfileStore.getState().setSaveFromRemote(m);
      });

      set({ token: res.token, user: res.user, authLoading: false, authError: null });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiRequestError && err.isNetworkError
          ? 'Server unreachable. Check your connection and try again.'
          : err instanceof Error
            ? err.message
            : 'Invalid username or password';
      set({ authLoading: false, authError: msg });
      return false;
    }
  },

  logout: async () => {
    set({ authLoading: true, authError: null });
    apiClient.setToken(null);
    await storage.removeItem(AUTH_TOKEN_KEY);
    await storage.removeItem(AUTH_USER_KEY);

    const deviceId = await getOrCreateDeviceId();
    try {
      const guest = await apiClient.guestAuth({ deviceId });
      apiClient.setToken(guest.token);
      await storage.setItem(AUTH_TOKEN_KEY, guest.token);
      await storage.setJson(AUTH_USER_KEY, guest.user);
      await useProfileStore.getState().bindUserIdentity({
        playerId: guest.user.id,
        username: guest.user.username,
        isGuest: true,
      });
      set({ token: guest.token, user: guest.user, authLoading: false });
    } catch {
      const localSave = useProfileStore.getState().save;
      set({
        token: null,
        user: {
          id: localSave.profile.playerId,
          username: `Knight-${deviceId.slice(-4).toUpperCase()}`,
          isGuest: true,
          createdAt: new Date().toISOString(),
        },
        authLoading: false,
      });
    }
  },

  forceSync: async () => {
    if (!apiClient.getToken()) {
      await get().initSession();
    }
    const localSave = useProfileStore.getState().save;
    const saved = await syncManager.saveAndSync(localSave, (merged) => {
      void useProfileStore.getState().setSaveFromRemote(merged);
    });
    await useProfileStore.getState().setSaveFromRemote(saved);
    return syncManager.flushQueue((merged) => {
      void useProfileStore.getState().setSaveFromRemote(merged);
    });
  },

  clearError: () => set({ authError: null }),
}));
