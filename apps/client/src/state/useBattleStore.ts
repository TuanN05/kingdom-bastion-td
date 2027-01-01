import { create } from 'zustand';
import {
  DEFAULT_TOWER_LOADOUT,
  normalizeTowerLoadout,
  type BattleEndedEvent,
  type EnemyId,
  type SelectedTowerSnapshot,
  type SubmitRunRequestDTO,
  type SubmitRunResponseDTO,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import type { EngineBattleSnapshot, GameEngine } from '../game/engine';
import type { InteractionMode } from '../game/renderer';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface WaveBannerState {
  text: string;
  isBoss?: boolean;
}

interface BattleStoreState {
  snapshot: EngineBattleSnapshot | null;
  selectedTowers: TowerBaseType[];
  speed: 1 | 2 | 3;
  interactionMode: InteractionMode;

  selectedSlotId: string | null;
  selectedSlotPos: ScreenPoint | null;

  selectedTowerId: string | null;
  selectedTower: SelectedTowerSnapshot | null;
  selectedTowerPos: ScreenPoint | null;

  waveBanner: WaveBannerState | null;
  newEnemyCard: EnemyId | null;
  landmarkToast: string | null;
  tutorialStep: 0 | 1 | 2 | null;

  battleResult: BattleEndedEvent | null;
  runSummary: SubmitRunRequestDTO | null;
  submitResult: SubmitRunResponseDTO | null;
  runQueuedOffline: boolean;
  submittingRun: boolean;

  resetBattleUi: (initialSpeed?: 1 | 2 | 3, showTutorial?: boolean) => void;
  syncFromEngine: (engine: GameEngine) => void;
  setSpeedUi: (speed: 1 | 2 | 3) => void;
  setInteractionModeUi: (mode: InteractionMode) => void;
  selectSlot: (slotId: string, pos: ScreenPoint) => void;
  selectTower: (tower: SelectedTowerSnapshot, pos: ScreenPoint) => void;
  clearSelection: () => void;
  setWaveBanner: (banner: WaveBannerState | null) => void;
  setNewEnemyCard: (enemyId: EnemyId | null) => void;
  setLandmarkToast: (message: string | null) => void;
  setTutorialStep: (step: 0 | 1 | 2 | null) => void;
  setBattleEnded: (result: BattleEndedEvent, summary: SubmitRunRequestDTO) => void;
  setRunSubmissionState: (state: {
    submittingRun?: boolean;
    submitResult?: SubmitRunResponseDTO | null;
    runQueuedOffline?: boolean;
  }) => void;
}

export const useBattleStore = create<BattleStoreState>((set, get) => ({
  snapshot: null,
  selectedTowers: [...DEFAULT_TOWER_LOADOUT],
  speed: 1,
  interactionMode: 'default',

  selectedSlotId: null,
  selectedSlotPos: null,

  selectedTowerId: null,
  selectedTower: null,
  selectedTowerPos: null,

  waveBanner: null,
  newEnemyCard: null,
  landmarkToast: null,
  tutorialStep: null,

  battleResult: null,
  runSummary: null,
  submitResult: null,
  runQueuedOffline: false,
  submittingRun: false,

  resetBattleUi: (initialSpeed = 1, showTutorial = false) =>
    set({
      snapshot: null,
      selectedTowers: [...DEFAULT_TOWER_LOADOUT],
      speed: initialSpeed,
      interactionMode: 'default',
      selectedSlotId: null,
      selectedSlotPos: null,
      selectedTowerId: null,
      selectedTower: null,
      selectedTowerPos: null,
      waveBanner: null,
      newEnemyCard: null,
      landmarkToast: null,
      tutorialStep: showTutorial ? 0 : null,
      battleResult: null,
      runSummary: null,
      submitResult: null,
      runQueuedOffline: false,
      submittingRun: false,
    }),

  syncFromEngine: (engine) => {
    const snap = engine.getSnapshot();
    const { selectedTowerId } = get();
    const refreshedTower = selectedTowerId
      ? engine.getSelectedTowerSnapshot(selectedTowerId)
      : null;

    set({
      snapshot: snap,
      selectedTowers: normalizeTowerLoadout(snap.selectedTowers),
      selectedTower: refreshedTower,
      selectedTowerId: refreshedTower ? selectedTowerId : null,
      selectedTowerPos: refreshedTower ? get().selectedTowerPos : null,
    });
  },

  setSpeedUi: (speed) => set({ speed }),

  setInteractionModeUi: (mode) =>
    set({
      interactionMode: mode,
      ...(mode !== 'default'
        ? {
            selectedSlotId: null,
            selectedSlotPos: null,
          }
        : {}),
    }),

  selectSlot: (slotId, pos) =>
    set({
      selectedSlotId: slotId,
      selectedSlotPos: pos,
      selectedTowerId: null,
      selectedTower: null,
      selectedTowerPos: null,
      interactionMode: 'default',
    }),

  selectTower: (tower, pos) =>
    set({
      selectedTowerId: tower.instanceId,
      selectedTower: tower,
      selectedTowerPos: pos,
      selectedSlotId: null,
      selectedSlotPos: null,
      interactionMode: 'default',
    }),

  clearSelection: () =>
    set({
      selectedSlotId: null,
      selectedSlotPos: null,
      selectedTowerId: null,
      selectedTower: null,
      selectedTowerPos: null,
      interactionMode: 'default',
    }),

  setWaveBanner: (banner) => set({ waveBanner: banner }),
  setNewEnemyCard: (enemyId) => set({ newEnemyCard: enemyId }),
  setLandmarkToast: (message) => set({ landmarkToast: message }),
  setTutorialStep: (step) => set({ tutorialStep: step }),

  setBattleEnded: (result, summary) =>
    set({
      battleResult: result,
      runSummary: summary,
      selectedSlotId: null,
      selectedSlotPos: null,
      selectedTowerId: null,
      selectedTower: null,
      selectedTowerPos: null,
      interactionMode: 'default',
      tutorialStep: null,
    }),

  setRunSubmissionState: (partial) => set(partial),
}));
