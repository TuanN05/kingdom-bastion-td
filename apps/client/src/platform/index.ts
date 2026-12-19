export { storage, getOrCreateDeviceId, createLocalPlayerId } from './storage';
export { haptics } from './haptics';
export {
  apiClient,
  ApiRequestError,
  type NormalizedLeaderboardResponse,
  type NormalizedSaveResponse,
} from './apiClient';
export {
  syncManager,
  mergeSavePayloads,
  type SyncStatus,
  type SyncStateSnapshot,
} from './syncManager';
