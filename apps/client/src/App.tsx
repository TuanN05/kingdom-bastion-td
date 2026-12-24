import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import type { GameMode, MapId } from '@kingdom-bastion/shared';
import { AudioManager } from './game/audio';
import { useAuthStore, useProfileStore } from './state';
import { AccountModal, AchievementToast, SettingsModal } from './ui/components';
import {
  AchievementsScreen,
  BattleScreen,
  CodexScreen,
  LeaderboardScreen,
  TechTreeScreen,
  TitleScreen,
  WorldMapScreen,
} from './ui/screens';

type ScreenName =
  | 'title'
  | 'world_map'
  | 'battle'
  | 'tech_tree'
  | 'leaderboard'
  | 'codex'
  | 'achievements';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenName>('title');
  const [previousScreen, setPreviousScreen] = useState<ScreenName>('title');
  const [activeMapId, setActiveMapId] = useState<MapId>('map_01');
  const [worldMapStartInRegion, setWorldMapStartInRegion] = useState(false);
  const [activeGameMode, setActiveGameMode] = useState<GameMode>('campaign');
  const [leaderboardMapId, setLeaderboardMapId] = useState<MapId>('map_01');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [libraryOverlayOpen, setLibraryOverlayOpen] = useState(false);

  const audioRef = useRef<AudioManager | null>(null);
  const [audio, setAudio] = useState<AudioManager | null>(null);
  const screenRef = useRef<ScreenName>(screen);
  screenRef.current = screen;

  const audioSettings = useProfileStore((s) => s.save.profile.audio);
  const initSession = useAuthStore((s) => s.initSession);

  // Initialize profile, auth/offline sync, AudioManager (React 18 StrictMode-safe), and native Android hooks
  useEffect(() => {
    let disposed = false;
    const manager = new AudioManager();
    audioRef.current = manager;
    setAudio(manager);

    manager.applySettings(useProfileStore.getState().save.profile.audio);
    void manager.init().then(() => {
      if (disposed) return;
      manager.applySettings(useProfileStore.getState().save.profile.audio);
      if (screenRef.current !== 'battle') {
        manager.playBgm('bgm.menu');
      }
    });

    void initSession();

    // Native Android lifecycle: suspend audio in background & lock landscape
    let appStateHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {});
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        manager.setSuspended(!isActive);
      })
        .then((handle) => {
          appStateHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      void appStateHandle?.remove();
      if (audioRef.current === manager) {
        audioRef.current = null;
      }
      manager.destroy();
    };
  }, [initSession]);

  // Keep AudioManager synced with user volume/mute sliders
  useEffect(() => {
    audio?.applySettings(audioSettings);
  }, [audio, audioSettings]);

  // Switch BGM cleanly when navigating back to menu screens
  useEffect(() => {
    if (audio && screen !== 'battle') {
      audio.playBgm('bgm.menu');
    }
  }, [audio, screen]);

  // Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let backHandle: { remove: () => Promise<void> } | null = null;

    void CapacitorApp.addListener('backButton', () => {
      if (libraryOverlayOpen) {
        setLibraryOverlayOpen(false);
      } else if (accountOpen) {
        setAccountOpen(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (screen === 'battle') {
        setSettingsOpen(true);
      } else if (
        screen === 'tech_tree' ||
        screen === 'leaderboard' ||
        screen === 'codex' ||
        screen === 'achievements'
      ) {
        setScreen(previousScreen === 'battle' ? 'world_map' : previousScreen);
      } else if (screen === 'world_map') {
        setScreen('title');
      }
    })
      .then((handle) => {
        backHandle = handle;
      })
      .catch(() => {});

    return () => {
      void backHandle?.remove();
    };
  }, [libraryOverlayOpen, accountOpen, settingsOpen, screen, previousScreen]);

  const navigateTo = useCallback(
    (next: ScreenName) => {
      audioRef.current?.playSfx('sfx.ui_click');
      setPreviousScreen(screen);
      setScreen(next);
    },
    [screen],
  );

  const handleStartBattle = useCallback((mapId: MapId, mode: GameMode = 'campaign') => {
    audioRef.current?.playSfx('sfx.ui_click');
    setActiveMapId(mapId);
    setActiveGameMode(mapId === 'endless' ? 'campaign' : mode);
    setPreviousScreen('world_map');
    setScreen('battle');
  }, []);

  const returnFromSubscreen = useCallback(() => {
    navigateTo(previousScreen === 'battle' ? 'world_map' : previousScreen);
  }, [navigateTo, previousScreen]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#120e0a]">
      {screen === 'title' && (
        <TitleScreen
          onPlayCampaign={() => {
            setWorldMapStartInRegion(false);
            navigateTo('world_map');
          }}
          onPlayEndless={() => handleStartBattle('endless', 'campaign')}
          onOpenTechTree={() => navigateTo('tech_tree')}
          onOpenCodex={() => navigateTo('codex')}
          onOpenAchievements={() => navigateTo('achievements')}
          onOpenLeaderboard={() => {
            setLeaderboardMapId('map_01');
            navigateTo('leaderboard');
          }}
          onOpenSettings={() => {
            audioRef.current?.playSfx('sfx.ui_click');
            setSettingsOpen(true);
          }}
          onOpenAccount={() => {
            audioRef.current?.playSfx('sfx.ui_click');
            setAccountOpen(true);
          }}
        />
      )}

      {screen === 'world_map' && (
        <WorldMapScreen
          initialMapId={activeMapId}
          startInRegion={worldMapStartInRegion}
          onStartBattle={handleStartBattle}
          onOpenTechTree={() => navigateTo('tech_tree')}
          onOpenCodex={() => navigateTo('codex')}
          onOpenAchievements={() => navigateTo('achievements')}
          onOpenLeaderboard={(mapId) => {
            setLeaderboardMapId(mapId);
            navigateTo('leaderboard');
          }}
          onBack={() => navigateTo('title')}
        />
      )}

      {screen === 'battle' && audio && (
        <BattleScreen
          mapId={activeMapId}
          mode={activeGameMode}
          audio={audio}
          onExitToMap={() => {
            setWorldMapStartInRegion(true);
            navigateTo('world_map');
          }}
          onOpenTechTree={() => navigateTo('tech_tree')}
          onOpenSettings={() => setSettingsOpen(true)}
          onLaunchMap={handleStartBattle}
        />
      )}

      {screen === 'tech_tree' && <TechTreeScreen onBack={returnFromSubscreen} />}

      {screen === 'codex' && <CodexScreen onBack={returnFromSubscreen} />}

      {screen === 'achievements' && <AchievementsScreen onBack={returnFromSubscreen} />}

      {screen === 'leaderboard' && (
        <LeaderboardScreen
          initialMapId={leaderboardMapId}
          onBack={returnFromSubscreen}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenLibrary={() => {
          audioRef.current?.playSfx('sfx.ui_click');
          setLibraryOverlayOpen(true);
        }}
        onQuitBattle={
          screen === 'battle'
            ? () => {
                setSettingsOpen(false);
                setWorldMapStartInRegion(true);
                navigateTo('world_map');
              }
            : undefined
        }
      />

      {/* Mid-Battle / Anywhere Royal Library Overlay (preserves paused BattleScreen!) */}
      {libraryOverlayOpen && (
        <div className="fixed inset-0 z-50">
          <CodexScreen
            isOverlay
            onBack={() => {
              audioRef.current?.playSfx('sfx.ui_click');
              setLibraryOverlayOpen(false);
            }}
          />
        </div>
      )}

      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />

      {/* Global Live Achievement Unlocked Toast */}
      <AchievementToast />
    </div>
  );
};

export default App;
