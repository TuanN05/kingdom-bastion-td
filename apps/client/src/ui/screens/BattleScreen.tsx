import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Skull, Sparkles, X } from 'lucide-react';
import {
  CAMPAIGN_MAPS,
  HEROES,
  MAPS,
  SPELLS,
  type BattleEndedEvent,
  type GameMode,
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
import { getCurrentLanguage, getLandmarkText, tStatic, useI18n } from '../../i18n';
import { haptics, syncManager } from '../../platform';
import { useBattleStore, useProfileStore } from '../../state';
import { AssetIcon } from '../components';
import {
  BattleResultModal,
  BossHealthBar,
  BottomActionBar,
  EarlyWaveButton,
  NewEnemyToast,
  RadialBuildMenu,
  TopBar,
  TowerInspectorPanel,
} from '../hud';

interface BattleScreenProps {
  mapId: MapId;
  mode?: GameMode;
  audio: AudioManager;
  onExitToMap: () => void;
  onOpenTechTree: () => void;
  onOpenSettings: () => void;
  onLaunchMap: (nextMapId: MapId, nextMode?: GameMode) => void;
}

const HOTKEY_BUILD_MAP: Record<string, TowerBaseType> = {
  '1': 'archer',
  '2': 'barracks',
  '3': 'mage',
  '4': 'artillery',
};

const TUTORIAL_STEP_KEYS = [
  'tutorial.step1',
  'tutorial.step2',
  'tutorial.step3',
] as const;

const WAVE_ANNOUNCEMENTS_VI: Record<string, string> = {
  'Goblin scouts approach the valley!': 'Trinh sát Yêu Tinh đang tiến vào thung lũng!',
  'Armored Orc Ironclads march — build Mage towers!':
    'Orc Thiết Giáp tiến quân — hãy xây Tháp Pháp Sư!',
  'Gale Harpies overhead — Archers and Mages can hit flyers!':
    'Ma Nữ Cuồng Phong trên không — Cung Thủ và Pháp Sư có thể bắn bay!',
  'Final Assault on Emerald Valley!': 'Đợt Tổng Tấn Công cuối cùng vào Thung Lũng Ngọc Bích!',
  'Raiders emerge from both swamp trails!': 'Kẻ địch tràn ra từ cả hai lối mòn đầm lầy!',
  'Dark Acolytes resist magic — counter with Archers or Artillery!':
    'Tà Đồ kháng phép — khắc chế bằng Tháp Cung hoặc Pháo!',
  'The Mire Horde surges across the bridges!': 'Đoàn quân Đầm Lầy đang tràn qua các cây cầu!',
  'Watch the high ridge — swift foes may take the upper trail!':
    'Coi chừng sườn núi cao — kẻ địch nhanh có thể đi đường trên!',
  'Phantom Wraiths glide past melee blockers — melt them with physical firepower!':
    'Oan Hồn lướt qua lính chặn — hạ gục bằng sát thương vật lý!',
  'Dread Necromancers raise reinforcements along the pass!':
    'Tử Linh Sư đang triệu hồi viện binh dọc đèo!',
  'Frostpeak Avalanche — Hold the Alpine Gate!':
    'Tuyết Lở Đỉnh Băng — Giữ Vững Cổng Núi!',
  'The caldera splits the horde around the central obsidian isle!':
    'Miệng núi lửa chia quân địch quanh đảo hắc diện thạch!',
  'Caldera Eruption — Survive the Volcanic Vanguard!':
    'Núi Lửa Phun Trào — Sống Sót Qua Tiền Quân Dung Nham!',
  'The Siege of Obsidian Bastion begins!': 'Trận Vây Thành Pháo Đài Hắc Diện Thạch bắt đầu!',
  'Malakor’s Honor Guard advances — prepare your ultimate defenses!':
    'Cận Vệ của Malakor tiến công — chuẩn bị tuyến phòng thủ tối thượng!',
  'BOSS WAVE: Malakor the Siege Warlord marches upon the Bastion!':
    'ĐỢT TRÙM: Malakor Chiến Tướng Công Thành đang tiến đánh Pháo Đài!',
  'Eternal Siege: Hold the Citadel as long as you can!':
    'Vây Thành Bất Tận: Giữ vững Thành Trì lâu nhất có thể!',
};

function localizeWaveAnnouncement(
  announcement: string | undefined,
  waveNumber: number,
  isBossWave: boolean,
): string | null {
  if (!announcement) return null;
  if (getCurrentLanguage() !== 'vi') return announcement;
  const exact = WAVE_ANNOUNCEMENTS_VI[announcement];
  if (exact) return exact;
  if (isBossWave) {
    return `${tStatic('wave.bossIncoming')} (${tStatic('common.wave')} ${waveNumber})`;
  }
  return `Đợt ${waveNumber} đã bắt đầu!`;
}

export const BattleScreen: React.FC<BattleScreenProps> = ({
  mapId,
  mode: propMode,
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
  const enemyCardTimerRef = useRef<number | null>(null);
  const landmarkToastTimerRef = useRef<number | null>(null);

  const [sessionKey, setSessionKey] = useState(0);

  const save = useProfileStore((s) => s.save);
  const difficulty = useProfileStore((s) => s.selectedDifficulty);
  const storeMode = useProfileStore((s) => s.selectedGameMode);
  const remoteConfig = useProfileStore((s) => s.remoteConfig);
  const recordBattleResult = useProfileStore((s) => s.recordBattleResult);
  const recordDiscoveredEnemy = useProfileStore((s) => s.recordDiscoveredEnemy);
  const completeTutorial = useProfileStore((s) => s.completeTutorial);
  const { t, isVi, getMapText } = useI18n();

  const mapDef = MAPS[mapId];
  const mapLoc = getMapText(mapId);
  const effectiveMode: GameMode = mapDef.isEndless ? 'campaign' : (propMode ?? storeMode);

  const snapshot = useBattleStore((s) => s.snapshot);
  const speed = useBattleStore((s) => s.speed);
  const interactionMode = useBattleStore((s) => s.interactionMode);
  const selectedSlotId = useBattleStore((s) => s.selectedSlotId);
  const selectedSlotPos = useBattleStore((s) => s.selectedSlotPos);
  const selectedTower = useBattleStore((s) => s.selectedTower);
  const selectedTowerPos = useBattleStore((s) => s.selectedTowerPos);
  const waveBanner = useBattleStore((s) => s.waveBanner);
  const newEnemyCard = useBattleStore((s) => s.newEnemyCard);
  const landmarkToast = useBattleStore((s) => s.landmarkToast);
  const tutorialStep = useBattleStore((s) => s.tutorialStep);
  const battleResult = useBattleStore((s) => s.battleResult);
  const submittingRun = useBattleStore((s) => s.submittingRun);
  const submitResult = useBattleStore((s) => s.submitResult);
  const runQueuedOffline = useBattleStore((s) => s.runQueuedOffline);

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
    hostRef.current?.setUpgradePreviewRange(null);
    hostRef.current?.setInteractionMode('default');
  }, []);

  const handlePreviewUpgradeRange = useCallback((range: number | null) => {
    hostRef.current?.setUpgradePreviewRange(range);
  }, []);

  const showBanner = useCallback((text: string, isBoss = false) => {
    useBattleStore.getState().setWaveBanner({ text, isBoss });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(
      () => {
        useBattleStore.getState().setWaveBanner(null);
        bannerTimerRef.current = null;
      },
      isBoss ? 3600 : 2800,
    );
  }, []);

  const showLandmarkToast = useCallback((text: string) => {
    useBattleStore.getState().setLandmarkToast(text);
    if (landmarkToastTimerRef.current !== null) {
      window.clearTimeout(landmarkToastTimerRef.current);
    }
    landmarkToastTimerRef.current = window.setTimeout(() => {
      useBattleStore.getState().setLandmarkToast(null);
      landmarkToastTimerRef.current = null;
    }, 2400);
  }, []);

  const dismissTutorial = useCallback(() => {
    useBattleStore.getState().setTutorialStep(null);
    completeTutorial();
  }, [completeTutorial]);

  // Mount GameEngine + PhaserHost
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const currentSave = useProfileStore.getState().save;
    const initialSpeed = (currentSave.profile.gameplay.defaultSpeed === 2 ? 2 : 1) as 1 | 2 | 3;
    const shouldShowTutorial =
      mapId === 'map_01' && effectiveMode === 'campaign' && !currentSave.profile.tutorialCompleted;

    useBattleStore.getState().resetBattleUi(initialSpeed, shouldShowTutorial);

    const engineConfig: GameEngineConfig = {
      mapId,
      heroId: currentSave.profile.selectedHeroId,
      unlockedTechNodes: currentSave.profile.unlockedTechNodes,
      difficulty,
      mode: effectiveMode,
      knownEnemies: currentSave.profile.discoveredEnemies ?? [],
      remoteConfig: remoteConfig ?? undefined,
    };

    const engine = new GameEngine(engineConfig);
    engine.setSpeed(initialSpeed);
    engineRef.current = engine;

    audio.playBgm('bgm.battle');
    const unbindAudio = audio.bindEngine(engine);

    const handleBattleEnded = async (event: BattleEndedEvent) => {
      const summary = engine.getRunSummary();
      const achievementStats = engine.getAchievementStats();
      useBattleStore.getState().setBattleEnded(event, summary);
      hostRef.current?.setSelectedSlot(null);
      hostRef.current?.setSelectedTower(null);
      hostRef.current?.setUpgradePreviewRange(null);
      hostRef.current?.setInteractionMode('default');

      if (event.victory) {
        haptics.notifySuccess();
      } else {
        haptics.notifyError();
      }

      await recordBattleResult(event, summary, achievementStats, effectiveMode);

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
          useBattleStore.getState().syncFromEngine(engine);
          if (useBattleStore.getState().tutorialStep === 0) {
            useBattleStore.getState().setTutorialStep(1);
          }
          break;
        case 'HERO_MOVED':
        case 'SPELL_CAST':
        case 'HERO_SKILL_USED':
          useBattleStore.getState().syncFromEngine(engine);
          if (useBattleStore.getState().tutorialStep === 1) {
            useBattleStore.getState().setTutorialStep(2);
          }
          break;
        case 'TOWER_UPGRADED':
        case 'TOWER_SOLD':
        case 'HERO_DIED':
        case 'HERO_RESPAWNED':
        case 'LANDMARK_ACTIVATED':
          useBattleStore.getState().syncFromEngine(engine);
          break;
        case 'NEW_ENEMY_ENCOUNTERED':
          recordDiscoveredEnemy(event.enemyId);
          useBattleStore.getState().setNewEnemyCard(event.enemyId);
          if (enemyCardTimerRef.current !== null) {
            window.clearTimeout(enemyCardTimerRef.current);
          }
          enemyCardTimerRef.current = window.setTimeout(() => {
            useBattleStore.getState().setNewEnemyCard(null);
            enemyCardTimerRef.current = null;
          }, 5000);
          break;
        case 'WAVE_STARTED': {
          useBattleStore.getState().syncFromEngine(engine);
          if (useBattleStore.getState().tutorialStep !== null) {
            useBattleStore.getState().setTutorialStep(null);
            completeTutorial();
          }
          const isBossWave = Boolean(
            event.announcement && /boss|warlord|siege lord/i.test(event.announcement),
          );
          const localizedAnnouncement = localizeWaveAnnouncement(
            event.announcement,
            event.waveNumber,
            isBossWave,
          );
          showBanner(
            localizedAnnouncement
              ? `${tStatic('common.wave')} ${event.waveNumber} — ${localizedAnnouncement}`
              : `${tStatic('common.wave')} ${event.waveNumber}${event.earlyBonusGold > 0 ? ` (${tStatic('wave.earlyBonus', { gold: event.earlyBonusGold })})` : ''}`,
            isBossWave,
          );
          break;
        }
        case 'ENEMY_SPAWNED':
          if (event.isBoss) {
            haptics.impactHeavy();
            showBanner(`${tStatic('wave.bossIncoming')} — ${tStatic('boss.defaultName')}`, true);
          }
          break;
        case 'BOSS_ABILITY': {
          haptics.notifyWarning();
          const abilityLabel =
            event.ability === 'tower_stun'
              ? tStatic('vfx.boss.tower_stun')
              : event.ability === 'summon'
                ? tStatic('vfx.boss.summon')
                : tStatic('vfx.boss.war_cry');
          showBanner(abilityLabel, true);
          break;
        }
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

        if (mode === 'cast_hero_ult') {
          if (engine.castHeroUltimate({ x: worldX, y: worldY })) {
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

      onLandmarkClick: () => {
        const snap = engine.getSnapshot();
        const lm = snap.landmark;
        if (!lm) return;
        const lmName = getLandmarkText(lm.kind).name;

        if (engine.activateLandmark()) {
          haptics.impactHeavy();
          audio.playSfx('sfx.wave_start');
          useBattleStore.getState().syncFromEngine(engine);
          showLandmarkToast(tStatic('landmark.activated', { name: lmName }));
        } else if (!lm.ready) {
          haptics.notifyWarning();
          showLandmarkToast(
            tStatic('landmark.onCooldown', {
              name: lmName,
              sec: Math.ceil(lm.cooldownRemaining),
            }),
          );
        } else if (snap.gold < lm.cost) {
          haptics.notifyWarning();
          showLandmarkToast(tStatic('landmark.needGold', { cost: lm.cost, name: lmName }));
        }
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
      if (enemyCardTimerRef.current !== null) {
        window.clearTimeout(enemyCardTimerRef.current);
        enemyCardTimerRef.current = null;
      }
      if (landmarkToastTimerRef.current !== null) {
        window.clearTimeout(landmarkToastTimerRef.current);
        landmarkToastTimerRef.current = null;
      }
      unsubscribeEngine();
      unbindAudio();
      host.destroy();
      hostRef.current = null;
      engineRef.current = null;
    };
  }, [
    mapId,
    effectiveMode,
    difficulty,
    remoteConfig,
    sessionKey,
    audio,
    recordBattleResult,
    recordDiscoveredEnemy,
    completeTutorial,
    clearAllSelections,
    setMode,
    showBanner,
    showLandmarkToast,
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
      hostRef.current?.setUpgradePreviewRange(null);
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

  const handleTriggerHeroUlt = useCallback(() => {
    const engine = engineRef.current;
    const snap = useBattleStore.getState().snapshot;
    if (!engine || !snap || !snap.hero.alive || !snap.hero.ultimateReady) return;

    const heroDef = HEROES[snap.hero.heroId];
    if (snap.hero.skillTargeting === 'self') {
      if (engine.castHeroUltimate()) {
        haptics.impactHeavy();
        clearAllSelections();
        useBattleStore.getState().syncFromEngine(engine);
      }
      return;
    }

    const current = useBattleStore.getState().interactionMode;
    if (current === 'cast_hero_ult') {
      clearAllSelections();
    } else {
      setMode('cast_hero_ult', heroDef.skill.radius);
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

  // Keyboard Shortcuts: Space (pause), 1-4 (quick build), Q/W (spells), E (Hero Ult), H (hero), Esc (cancel)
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
      if (lower === 'e') {
        e.preventDefault();
        handleTriggerHeroUlt();
        return;
      }
      if (lower === 'h') {
        e.preventDefault();
        handleToggleMoveHero();
        return;
      }

      const buildType = HOTKEY_BUILD_MAP[e.key];
      const state = useBattleStore.getState();
      if (
        buildType &&
        state.selectedSlotId &&
        (!state.snapshot?.allowedTowers || state.snapshot.allowedTowers.includes(buildType))
      ) {
        e.preventDefault();
        handleBuildTower(state.selectedSlotId, buildType);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePause,
    clearAllSelections,
    handleToggleSpell,
    handleTriggerHeroUlt,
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

  const hasActiveBoss = Boolean(snapshot?.activeBoss && !battleResult);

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
            mapName={mapLoc.name}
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

          {/* Full-Width Boss Health Bar */}
          {hasActiveBoss && snapshot.activeBoss && (
            <BossHealthBar boss={snapshot.activeBoss} />
          )}

          <EarlyWaveButton
            visible={snapshot.canCallWaveEarly && !battleResult}
            nextWaveNumber={snapshot.currentWave + 1}
            countdownSeconds={snapshot.nextWaveCountdown}
            bonusGold={snapshot.earlyCallBonusGold}
            isFirstWave={snapshot.currentWave === 0}
            nextWavePreview={snapshot.nextWavePreview}
            onCallWave={handleCallWave}
          />

          {/* Non-Blocking New Enemy Discovery Card */}
          {newEnemyCard && !battleResult && (
            <NewEnemyToast
              enemyId={newEnemyCard}
              onDismiss={() => useBattleStore.getState().setNewEnemyCard(null)}
            />
          )}

          {/* Wave / Boss Warning Banner */}
          {waveBanner && !battleResult && (
            <div
              className={`pointer-events-none fixed inset-x-0 z-20 flex justify-center px-3 ${
                hasActiveBoss ? 'top-[122px] sm:top-[132px]' : 'top-[64px] sm:top-[68px]'
              }`}
            >
              {waveBanner.isBoss ? (
                <div className="kb-boss-banner animate-kb-pop flex items-center gap-2.5 rounded-2xl px-3.5 py-1.5 shadow-2xl sm:px-4 sm:py-2">
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-amber-300/80 bg-stone-950 shadow-md sm:h-10 sm:w-10">
                    <AssetIcon
                      src="/assets/portraits/boss_warlord.png"
                      fallbackSrc="/assets/units/enemy_boss_warlord.png"
                      alt="Siege Warlord"
                      className="h-full w-full object-cover"
                      fallback={<Skull className="m-auto h-5 w-5 text-red-300" />}
                    />
                  </div>
                  <div className="text-left leading-tight">
                    <div className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                      {t('wave.bossIncoming')}
                    </div>
                    <div className="font-display text-xs font-black uppercase tracking-wider text-amber-50 sm:text-sm">
                      {waveBanner.text}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="kb-panel animate-kb-pop rounded-full border-amber-300/70 px-5 py-1.5 font-display text-xs font-black uppercase tracking-wider text-amber-200 shadow-2xl sm:text-sm">
                  {waveBanner.text}
                </div>
              )}
            </div>
          )}

          {/* Compact Landmark Feedback Toast */}
          {landmarkToast && !battleResult && (
            <div className="pointer-events-none fixed inset-x-0 bottom-[78px] z-20 flex justify-center px-3 sm:bottom-[86px]">
              <div className="kb-hud-pill animate-kb-pop flex items-center gap-1.5 rounded-full border-amber-300/75 px-3.5 py-1.5 text-xs font-bold text-amber-200 shadow-xl">
                <Compass className="h-3.5 w-3.5 text-amber-400" />
                <span>{landmarkToast}</span>
              </div>
            </div>
          )}

          {/* Guided Wave-1 Onboarding Pill (map_01, first playthrough) */}
          {tutorialStep !== null && !battleResult && interactionMode === 'default' && (
            <div className="pointer-events-none fixed inset-x-0 bottom-[74px] z-20 flex justify-center px-3 sm:bottom-[84px]">
              <div className="pointer-events-auto kb-panel animate-kb-pop flex items-center gap-2.5 rounded-full border-amber-300/80 px-3.5 py-1.5 text-xs font-bold text-amber-100 shadow-2xl">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{t(TUTORIAL_STEP_KEYS[tutorialStep])}</span>
                {tutorialStep < 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      useBattleStore
                        .getState()
                        .setTutorialStep((tutorialStep + 1) as 1 | 2)
                    }
                    className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/40"
                  >
                    {isVi ? 'Tiếp' : 'Next'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissTutorial}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/40 text-amber-200/80 hover:text-amber-100"
                  title={t('tutorial.skip')}
                  aria-label={t('tutorial.skip')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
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
                {t('pause.title')} — {t('pause.resume')}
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
              allowedTowers={snapshot.allowedTowers}
              mode={snapshot.mode}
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
              onPreviewUpgradeRange={handlePreviewUpgradeRange}
              onClose={clearAllSelections}
            />
          )}

          {/* Bottom Hero + Ultimate + Active Spells Bar */}
          {!battleResult && (
            <BottomActionBar
              snapshot={snapshot}
              interactionMode={interactionMode}
              onToggleMoveHero={handleToggleMoveHero}
              onTriggerHeroUlt={handleTriggerHeroUlt}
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
          mapName={
            effectiveMode === 'campaign'
              ? mapLoc.name
              : `${mapLoc.name} (${t(`worldMap.mode.${effectiveMode}`)})`
          }
          isEndless={mapDef.isEndless}
          nextMapId={nextMapId}
          submittingRun={submittingRun}
          submitResult={submitResult}
          runQueuedOffline={runQueuedOffline}
          onReplay={handleReplay}
          onNextStage={(nextId) => onLaunchMap(nextId, 'campaign')}
          onOpenTechTree={onOpenTechTree}
          onBackToMap={onExitToMap}
        />
      )}
    </div>
  );
};
