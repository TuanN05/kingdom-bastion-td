import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CAMPAIGN_MAPS,
  MAPS,
  SPELLS,
  type BattleEndedEvent,
  type MapId,
  type SpellId,
  type TargetPriority,
  type TowerBaseType,
  type TowerId,
} from '@kingdom-bastion/shared';
import { GameEngine, type GameEngineConfig } from '../../game/engine';
import {
  PhaserHost,
  type InteractionMode,
  type PhaserHostCallbacks,
} from '../../game/renderer';
import type { AudioManager } from '../../game/audio';
import { haptics, syncManager } from '../../platform';
import { useBattleStore, useProfileStore } from '../../state';
import {
  BattleResultModal,
  BottomActionBar,
  EarlyWaveButton,
  RadialBuildMenu,
  TopBar,
  TowerInspectorPanel,
} from '../hud';

interface BattleScreenProps {
  mapId: MapId;
  audio: AudioManager;
  onExitToMap: () => void;
  onOpenTechTree: () => void;
  onOpenSettings: () => void;
  onLaunchMap: (nextMapId: MapId) => void;
}

const HOTKEY_BUILD_MAP: Record<string, TowerBaseType> = {
  '1': 'archer',
  '2': 'barracks',
  '3': 'mage',
  '4': 'artillery',
};

export const BattleScreen: React.FC<BattleScreenProps> = ({
  mapId,
  audio,
  onExitToMap,
  onOpenTechTree,
  onOpenSettings,
  onLaunchMap,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const hostRef = useRef<PhaserHost | null>(null);
  const rallyTowerIdRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const [sessionKey, setSessionKey] = useState(0);

  const save = useProfileStore((s) => s.save);
  const difficulty = useProfileStore((s) => s.selectedDifficulty);
  const remoteConfig = useProfileStore((s) => s.remoteConfig);
  const recordBattleResult = useProfileStore((s) => s.recordBattleResult);

  const snapshot = useBattleStore((s) => s.snapshot);
  const speed = useBattleStore((s) => s.speed);
  const interactionMode = useBattleStore((s) => s.interactionMode);
  const selectedSlotId = useBattleStore((s) => s.selectedSlotId);
  const selectedSlotPos = useBattleStore((s) => s.selectedSlotPos);
  const selectedTower = useBattleStore((s) => s.selectedTower);
  const selectedTowerPos = useBattleStore((s) => s.selectedTowerPos);
  const waveBanner = useBattleStore((s) => s.waveBanner);
  const battleResult = useBattleStore((s) => s.battleResult);
  const submittingRun = useBattleStore((s) => s.submittingRun);
  const submitResult = useBattleStore((s) => s.submitResult);
  const runQueuedOffline = useBattleStore((s) => s.runQueuedOffline);

  const mapDef = MAPS[mapId];

  const nextMapId = useMemo<MapId | null>(() => {
    if (mapDef.isEndless) return null;
    const idx = CAMPAIGN_MAPS.findIndex((m) => m.id === mapId);
    if (idx >= 0 && idx + 1 < CAMPAIGN_MAPS.length) {
      return CAMPAIGN_MAPS[idx + 1].id;
    }
    return null;
  }, [mapDef.isEndless, mapId]);

  const setMode = useCallback((mode: InteractionMode, previewRadius?: number) => {
    useBattleStore.getState().setInteractionModeUi(mode);
    hostRef.current?.setInteractionMode(mode, previewRadius);
    if (mode !== 'set_rally') {
      rallyTowerIdRef.current = null;
    }
    if (mode !== 'default') {
      hostRef.current?.setSelectedSlot(null);
      if (mode !== 'set_rally') {
        hostRef.current?.setSelectedTower(null);
      }
    }
  }, []);

  const clearAllSelections = useCallback(() => {
    rallyTowerIdRef.current = null;
    useBattleStore.getState().clearSelection();
    hostRef.current?.setSelectedSlot(null);
    hostRef.current?.setSelectedTower(null);
    hostRef.current?.setInteractionMode('default');
  }, []);

  const showBanner = useCallback((text: string) => {
    useBattleStore.getState().setWaveBanner(text);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      useBattleStore.getState().setWaveBanner(null);
      bannerTimerRef.current = null;
    }, 2800);
  }, []);

  // Mount GameEngine + PhaserHost
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const currentSave = useProfileStore.getState().save;
    const initialSpeed = (currentSave.profile.gameplay.defaultSpeed === 2 ? 2 : 1) as 1 | 2 | 3;

    useBattleStore.getState().resetBattleUi(initialSpeed);

    const engineConfig: GameEngineConfig = {
      mapId,
      heroId: currentSave.profile.selectedHeroId,
      unlockedTechNodes: currentSave.profile.unlockedTechNodes,
      difficulty,
      remoteConfig: remoteConfig ?? undefined,
    };

    const engine = new GameEngine(engineConfig);
    engine.setSpeed(initialSpeed);
    engineRef.current = engine;

    audio.playBgm('bgm.battle');
    const unbindAudio = audio.bindEngine(engine);

    const handleBattleEnded = async (event: BattleEndedEvent) => {
      const summary = engine.getRunSummary();
      useBattleStore.getState().setBattleEnded(event, summary);
      hostRef.current?.setSelectedSlot(null);
      hostRef.current?.setSelectedTower(null);
      hostRef.current?.setInteractionMode('default');

      if (event.victory) {
        haptics.notifySuccess();
      } else {
        haptics.notifyError();
      }

      await recordBattleResult(event, summary);

      useBattleStore.getState().setRunSubmissionState({
        submittingRun: true,
        submitResult: null,
        runQueuedOffline: false,
      });

      const submission = await syncManager.submitRunOrQueue(summary);
      useBattleStore.getState().setRunSubmissionState({
        submittingRun: false,
        submitResult: submission.response,
        runQueuedOffline: submission.queued,
      });
    };

    const unsubscribeEngine = engine.subscribe((event) => {
      switch (event.type) {
        case 'TOWER_BUILT':
        case 'TOWER_UPGRADED':
        case 'TOWER_SOLD':
        case 'SPELL_CAST':
        case 'HERO_MOVED':
        case 'HERO_DIED':
        case 'HERO_RESPAWNED':
          useBattleStore.getState().syncFromEngine(engine);
          break;
        case 'WAVE_STARTED':
          useBattleStore.getState().syncFromEngine(engine);
          showBanner(
            event.announcement
              ? `Wave ${event.waveNumber} — ${event.announcement}`
              : `Wave ${event.waveNumber}${event.earlyBonusGold > 0 ? ` (+${event.earlyBonusGold}g Bonus)` : ''}`,
          );
          break;
        case 'BATTLE_ENDED':
          useBattleStore.getState().syncFromEngine(engine);
          void handleBattleEnded(event);
          break;
        default:
          break;
      }
    });

    const callbacks: PhaserHostCallbacks = {
      onSlotClick: (slotId, screenX, screenY) => {
        const mode = useBattleStore.getState().interactionMode;
        if (mode !== 'default') {
          clearAllSelections();
          return;
        }
        haptics.impactLight();
        audio.playSfx('sfx.ui_click');
        hostRef.current?.setSelectedTower(null);
        hostRef.current?.setSelectedSlot(slotId);
        useBattleStore.getState().selectSlot(slotId, { x: screenX, y: screenY });
      },

      onTowerClick: (towerInstanceId, screenX, screenY) => {
        const mode = useBattleStore.getState().interactionMode;
        if (mode !== 'default') {
          clearAllSelections();
          return;
        }
        const towerSnap = engine.getSelectedTowerSnapshot(towerInstanceId);
        if (!towerSnap) return;
        haptics.impactLight();
        audio.playSfx('sfx.ui_click');
        hostRef.current?.setSelectedSlot(null);
        hostRef.current?.setSelectedTower(towerInstanceId);
        useBattleStore.getState().selectTower(towerSnap, { x: screenX, y: screenY });
      },

      onGroundClick: (worldX, worldY) => {
        const mode = useBattleStore.getState().interactionMode;
        if (mode === 'move_hero') {
          if (engine.moveHero({ x: worldX, y: worldY })) {
            haptics.impactLight();
            audio.playSfx('sfx.ui_click');
          }
          clearAllSelections();
          useBattleStore.getState().syncFromEngine(engine);
          return;
        }

        if (mode === 'set_rally') {
          const towerId = rallyTowerIdRef.current ?? useBattleStore.getState().selectedTowerId;
          if (towerId && engine.setBarracksRally(towerId, { x: worldX, y: worldY })) {
            haptics.impactMedium();
            audio.playSfx('sfx.ui_click');
          }
          clearAllSelections();
          useBattleStore.getState().syncFromEngine(engine);
          return;
        }

        if (mode === 'cast_reinforcements') {
          if (engine.castSpell('reinforcements', { x: worldX, y: worldY })) {
            haptics.impactMedium();
          }
          clearAllSelections();
          useBattleStore.getState().syncFromEngine(engine);
          return;
        }

        if (mode === 'cast_meteor') {
          if (engine.castSpell('meteor_strike', { x: worldX, y: worldY })) {
            haptics.impactHeavy();
          }
          clearAllSelections();
          useBattleStore.getState().syncFromEngine(engine);
          return;
        }

        clearAllSelections();
      },

      onHeroClick: () => {
        haptics.impactLight();
        audio.playSfx('sfx.ui_click');
        setMode('move_hero', 36);
      },
    };

    const host = new PhaserHost(container, engine, audio, callbacks);
    host.setShowDamageNumbers(currentSave.profile.gameplay.showDamageNumbers);
    hostRef.current = host;

    // Initial HUD snapshot + ~15Hz throttled sync loop
    useBattleStore.getState().syncFromEngine(engine);
    const intervalId = window.setInterval(() => {
      if (engineRef.current) {
        useBattleStore.getState().syncFromEngine(engineRef.current);
      }
    }, 66);

    return () => {
      window.clearInterval(intervalId);
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      unsubscribeEngine();
      unbindAudio();
      host.destroy();
      hostRef.current = null;
      engineRef.current = null;
    };
  }, [
    mapId,
    difficulty,
    remoteConfig,
    sessionKey,
    audio,
    recordBattleResult,
    clearAllSelections,
    setMode,
    showBanner,
  ]);

  // Action Handlers
  const handleTogglePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.togglePause();
    audio.playSfx('sfx.ui_click');
    useBattleStore.getState().syncFromEngine(engine);
  }, [audio]);

  const handleCycleSpeed = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const current = useBattleStore.getState().speed;
    const next: 1 | 2 | 3 = current === 1 ? 2 : current === 2 ? 3 : 1;
    engine.setSpeed(next);
    useBattleStore.getState().setSpeedUi(next);
    audio.playSfx('sfx.ui_click');
    useBattleStore.getState().syncFromEngine(engine);
  }, [audio]);

  const handleCallWave = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.callNextWave()) {
      useBattleStore.getState().syncFromEngine(engine);
    }
  }, []);

  const handleBuildTower = useCallback(
    (slotId: string, baseType: TowerBaseType) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (engine.buildTower(slotId, baseType)) {
        clearAllSelections();
        useBattleStore.getState().syncFromEngine(engine);
      }
    },
    [clearAllSelections],
  );

  const handleUpgradeTower = useCallback(
    (towerInstanceId: string, targetTowerId: TowerId) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (engine.upgradeTower(towerInstanceId, targetTowerId)) {
        useBattleStore.getState().syncFromEngine(engine);
      }
    },
    [],
  );

  const handleSellTower = useCallback(
    (towerInstanceId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (engine.sellTower(towerInstanceId)) {
        clearAllSelections();
        useBattleStore.getState().syncFromEngine(engine);
      }
    },
    [clearAllSelections],
  );

  const handleCyclePriority = useCallback(
    (towerInstanceId: string, nextPriority: TargetPriority) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (engine.setTowerPriority(towerInstanceId, nextPriority)) {
        audio.playSfx('sfx.ui_click');
        useBattleStore.getState().syncFromEngine(engine);
      }
    },
    [audio],
  );

  const handleStartRally = useCallback(
    (towerInstanceId: string) => {
      rallyTowerIdRef.current = towerInstanceId;
      setMode('set_rally', 42);
    },
    [setMode],
  );

  const handleToggleMoveHero = useCallback(() => {
    const current = useBattleStore.getState().interactionMode;
    if (current === 'move_hero') {
      clearAllSelections();
    } else {
      setMode('move_hero', 36);
    }
  }, [clearAllSelections, setMode]);

  const handleToggleSpell = useCallback(
    (spellId: SpellId) => {
      const snap = useBattleStore.getState().snapshot;
      if (!snap || !snap.spells[spellId]?.ready) return;

      const targetMode: InteractionMode =
        spellId === 'meteor_strike' ? 'cast_meteor' : 'cast_reinforcements';
      const current = useBattleStore.getState().interactionMode;

      if (current === targetMode) {
        clearAllSelections();
      } else {
        setMode(targetMode, SPELLS[spellId].targetRadius);
      }
    },
    [clearAllSelections, setMode],
  );

  // Keyboard Shortcuts: Space (pause), 1-4 (quick build), Q/W (spells), H (hero), Esc (cancel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (useBattleStore.getState().battleResult) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        clearAllSelections();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'q') {
        e.preventDefault();
        handleToggleSpell('reinforcements');
        return;
      }
      if (lower === 'w') {
        e.preventDefault();
        handleToggleSpell('meteor_strike');
        return;
      }
      if (lower === 'h') {
        e.preventDefault();
        handleToggleMoveHero();
        return;
      }

      const buildType = HOTKEY_BUILD_MAP[e.key];
      const activeSlot = useBattleStore.getState().selectedSlotId;
      if (buildType && activeSlot) {
        e.preventDefault();
        handleBuildTower(activeSlot, buildType);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePause,
    clearAllSelections,
    handleToggleSpell,
    handleToggleMoveHero,
    handleBuildTower,
  ]);

  const showDamageNumbers = save.profile.gameplay.showDamageNumbers;

  useEffect(() => {
    hostRef.current?.setShowDamageNumbers(showDamageNumbers);
  }, [showDamageNumbers]);

  const handleReplay = useCallback(() => {
    setSessionKey((k) => k + 1);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0e0b08]">
      {/* Full-Screen Phaser 3 Battlefield Container */}
      <div
        ref={containerRef}
        className="h-full w-full"
        onContextMenu={(e) => {
          e.preventDefault();
          clearAllSelections();
        }}
      />

      {/* HUD Overlay */}
      {snapshot && (
        <>
          <TopBar
            snapshot={snapshot}
            mapName={mapDef.name}
            speed={speed}
            onTogglePause={handleTogglePause}
            onCycleSpeed={handleCycleSpeed}
            onOpenSettings={() => {
              if (!snapshot.paused) {
                engineRef.current?.togglePause(true);
                if (engineRef.current) {
                  useBattleStore.getState().syncFromEngine(engineRef.current);
                }
              }
              onOpenSettings();
            }}
          />

          <EarlyWaveButton
            visible={snapshot.canCallWaveEarly && !battleResult}
            nextWaveNumber={snapshot.currentWave + 1}
            countdownSeconds={snapshot.nextWaveCountdown}
            bonusGold={snapshot.earlyCallBonusGold}
            isFirstWave={snapshot.currentWave === 0}
            onCallWave={handleCallWave}
          />

          {/* Wave Announcement Banner */}
          {waveBanner && !battleResult && (
            <div className="pointer-events-none fixed inset-x-0 top-[68px] z-20 flex justify-center px-4">
              <div className="kb-panel animate-kb-pop rounded-full border-amber-300/70 px-5 py-1.5 font-display text-xs font-black uppercase tracking-wider text-amber-200 shadow-2xl sm:text-sm">
                {waveBanner}
              </div>
            </div>
          )}

          {/* Paused Pill */}
          {snapshot.paused && !battleResult && (
            <div className="pointer-events-none fixed inset-x-0 top-1/2 z-20 flex -translate-y-1/2 justify-center">
              <button
                type="button"
                onClick={handleTogglePause}
                className="pointer-events-auto kb-panel animate-kb-pop rounded-2xl border-2 border-amber-400/80 px-6 py-3 font-display text-lg font-black uppercase tracking-widest text-amber-200 shadow-2xl hover:border-amber-300"
              >
                Battle Paused — Tap to Resume
              </button>
            </div>
          )}

          {/* Radial Tower Build Menu */}
          {selectedSlotId && selectedSlotPos && !battleResult && (
            <RadialBuildMenu
              slotId={selectedSlotId}
              screenX={selectedSlotPos.x}
              screenY={selectedSlotPos.y}
              gold={snapshot.gold}
              unlockedTechNodes={save.profile.unlockedTechNodes}
              onBuild={handleBuildTower}
              onClose={clearAllSelections}
            />
          )}

          {/* Tower Inspector & Branching Upgrade Panel */}
          {selectedTower && selectedTowerPos && !battleResult && (
            <TowerInspectorPanel
              tower={selectedTower}
              screenX={selectedTowerPos.x}
              screenY={selectedTowerPos.y}
              gold={snapshot.gold}
              unlockedTechNodes={save.profile.unlockedTechNodes}
              onUpgrade={handleUpgradeTower}
              onSell={handleSellTower}
              onCyclePriority={handleCyclePriority}
              onSetRally={handleStartRally}
              onClose={clearAllSelections}
            />
          )}

          {/* Bottom Hero + Active Spells Bar */}
          {!battleResult && (
            <BottomActionBar
              snapshot={snapshot}
              interactionMode={interactionMode}
              onToggleMoveHero={handleToggleMoveHero}
              onToggleSpell={handleToggleSpell}
              onCancelMode={clearAllSelections}
            />
          )}
        </>
      )}

      {/* Victory / Defeat Result Modal */}
      {battleResult && (
        <BattleResultModal
          result={battleResult}
          mapName={mapDef.name}
          isEndless={mapDef.isEndless}
          nextMapId={nextMapId}
          submittingRun={submittingRun}
          submitResult={submitResult}
          runQueuedOffline={runQueuedOffline}
          onReplay={handleReplay}
          onNextStage={(nextId) => onLaunchMap(nextId)}
          onOpenTechTree={onOpenTechTree}
          onBackToMap={onExitToMap}
        />
      )}
    </div>
  );
};
