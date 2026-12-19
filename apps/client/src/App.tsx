import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import type { MapId } from '@kingdom-bastion/shared';
import { AudioManager } from './game/audio';
import { useAuthStore, useProfileStore } from './state';
import { AccountModal, SettingsModal } from './ui/components';
import {
  BattleScreen,
  LeaderboardScreen,
  TechTreeScreen,
  TitleScreen,
  WorldMapScreen,
} from './ui/screens';

type ScreenName = 'title' | 'world_map' | 'battle' | 'tech_tree' | 'leaderboard';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenName>('title');
  const [previousScreen, setPreviousScreen] = useState<ScreenName>('title');
  const [activeMapId, setActiveMapId] = useState<MapId>('map_01');
  const [leaderboardMapId, setLeaderboardMapId] = useState<MapId>('map_01');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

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
      if (accountOpen) {
        setAccountOpen(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (screen === 'battle') {
        setSettingsOpen(true);
      } else if (screen === 'tech_tree' || screen === 'leaderboard') {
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
  }, [accountOpen, settingsOpen, screen, previousScreen]);

  const navigateTo = useCallback(
    (next: ScreenName) => {
      audioRef.current?.playSfx('sfx.ui_click');
      setPreviousScreen(screen);
      setScreen(next);
    },
    [screen],
  );

  const handleStartBattle = useCallback((mapId: MapId) => {
    audioRef.current?.playSfx('sfx.ui_click');
    setActiveMapId(mapId);
    setPreviousScreen('world_map');
    setScreen('battle');
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#120e0a]">
      {screen === 'title' && (
        <TitleScreen
          onPlayCampaign={() => navigateTo('world_map')}
          onPlayEndless={() => handleStartBattle('endless')}
          onOpenTechTree={() => navigateTo('tech_tree')}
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
          onStartBattle={handleStartBattle}
          onOpenTechTree={() => navigateTo('tech_tree')}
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
          audio={audio}
          onExitToMap={() => navigateTo('world_map')}
          onOpenTechTree={() => navigateTo('tech_tree')}
          onOpenSettings={() => setSettingsOpen(true)}
          onLaunchMap={handleStartBattle}
        />
      )}

      {screen === 'tech_tree' && (
        <TechTreeScreen
          onBack={() =>
            navigateTo(previousScreen === 'battle' ? 'world_map' : previousScreen)
          }
        />
      )}

      {screen === 'leaderboard' && (
        <LeaderboardScreen
          initialMapId={leaderboardMapId}
          onBack={() =>
            navigateTo(previousScreen === 'battle' ? 'world_map' : previousScreen)
          }
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenAccount={() => setAccountOpen(true)}
        onQuitBattle={
          screen === 'battle'
            ? () => {
                setSettingsOpen(false);
                navigateTo('world_map');
              }
            : undefined
        }
      />

      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
};

export default App;
