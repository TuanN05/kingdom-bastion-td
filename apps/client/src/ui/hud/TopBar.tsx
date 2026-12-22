import React, { useEffect, useRef, useState } from 'react';
import {
  FastForward,
  Heart,
  Pause,
  Play,
  Settings,
  Swords,
  Trophy,
  Coins,
} from 'lucide-react';
import type { BattleSnapshot } from '@kingdom-bastion/shared';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface TopBarProps {
  snapshot: BattleSnapshot;
  mapName: string;
  speed: 1 | 2 | 3;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  snapshot,
  mapName,
  speed,
  onTogglePause,
  onCycleSpeed,
  onOpenSettings,
}) => {
  const waveText = snapshot.isEndless
    ? `Wave ${snapshot.currentWave} ∞`
    : `Wave ${snapshot.currentWave} / ${snapshot.totalWaves}`;

  const livesLow = snapshot.lives <= 5;
  const displayedGold = Math.floor(snapshot.gold);
  const prevGoldRef = useRef(displayedGold);
  const popTimerRef = useRef<number | null>(null);
  const [goldPopping, setGoldPopping] = useState(false);

  useEffect(() => {
    if (displayedGold > prevGoldRef.current) {
      setGoldPopping(false);
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
      // Restart CSS animation on next frame without remounting the coin image
      const raf = window.requestAnimationFrame(() => {
        setGoldPopping(true);
        popTimerRef.current = window.setTimeout(() => {
          setGoldPopping(false);
          popTimerRef.current = null;
        }, 340);
      });
      prevGoldRef.current = displayedGold;
      return () => window.cancelAnimationFrame(raf);
    }
    prevGoldRef.current = displayedGold;
    return undefined;
  }, [displayedGold]);

  useEffect(() => {
    return () => {
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
    };
  }, []);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 safe-top safe-left safe-right">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-2 py-1 sm:px-3 sm:py-1.5">
        {/* Left: Core Resource Pills */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Gold */}
          <div
            className={`kb-hud-pill flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 sm:px-3 transition-transform ${
              goldPopping ? 'animate-kb-coin-pop border-amber-300' : ''
            }`}
          >
            <AssetIcon
              src="/assets/icons/gold.png"
              alt="Gold"
              className="h-4 w-4 sm:h-5 sm:w-5 object-contain"
              fallback={<Coins className="h-4 w-4 text-amber-400" />}
            />
            <span className="font-mono text-sm font-extrabold text-amber-300 sm:text-base">
              {displayedGold}
            </span>
          </div>

          {/* Lives */}
          <div
            className={`kb-hud-pill flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 sm:px-3 ${
              livesLow ? 'border-red-500/80 bg-red-950/80' : ''
            }`}
          >
            <AssetIcon
              src="/assets/icons/heart.png"
              alt="Lives"
              className="h-4 w-4 sm:h-5 sm:w-5 object-contain"
              fallback={<Heart className="h-4 w-4 text-red-400 fill-red-500" />}
            />
            <span
              className={`font-mono text-sm font-extrabold sm:text-base ${
                livesLow ? 'text-red-300 animate-pulse' : 'text-rose-200'
              }`}
            >
              {snapshot.lives}
            </span>
          </div>

          {/* Wave */}
          <div className="kb-hud-pill flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 sm:px-3">
            <Swords className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="text-xs font-bold tracking-wide text-amber-100 sm:text-sm whitespace-nowrap">
              {waveText}
            </span>
          </div>

          {/* Score (hidden on ultra-narrow widths if needed, visible on 844px landscape!) */}
          <div className="kb-hud-pill hidden sm:flex items-center gap-1.5 rounded-xl px-2.5 py-1.5">
            <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="font-mono text-xs font-bold text-amber-200 sm:text-sm">
              {snapshot.score.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Center Title (Desktop / Wide only) */}
        <div className="hidden lg:flex items-center rounded-full border border-amber-500/25 bg-black/55 px-3.5 py-1 backdrop-blur-sm">
          <span className="font-display text-xs font-bold uppercase tracking-widest text-amber-200/90">
            {mapName}
          </span>
        </div>

        {/* Right: Controls (44x44px minimum touch targets) */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onCycleSpeed();
            }}
            className={`kb-hud-pill flex h-11 min-w-[48px] items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-extrabold transition hover:border-amber-400 sm:text-sm ${
              speed > 1
                ? 'border-amber-400 bg-amber-900/60 text-amber-200'
                : 'text-amber-100'
            }`}
            title="Toggle Game Speed (1x / 2x / 3x)"
            aria-label={`Game speed ${speed}x`}
          >
            <FastForward className="h-3.5 w-3.5 text-amber-400" />
            <span>{speed}x</span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onTogglePause();
            }}
            className={`kb-hud-pill flex h-11 w-11 items-center justify-center rounded-xl transition hover:border-amber-400 ${
              snapshot.paused
                ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                : 'text-amber-100'
            }`}
            title="Pause / Resume (Space)"
            aria-label={snapshot.paused ? 'Resume battle' : 'Pause battle'}
          >
            {snapshot.paused ? (
              <Play className="h-5 w-5 fill-amber-300 text-amber-300" />
            ) : (
              <Pause className="h-5 w-5 text-amber-200" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenSettings();
            }}
            className="kb-hud-pill flex h-11 w-11 items-center justify-center rounded-xl text-amber-100 transition hover:border-amber-400"
            title="Settings & Retreat"
            aria-label="Open battle settings"
          >
            <Settings className="h-5 w-5 text-amber-200" />
          </button>
        </div>
      </div>
    </header>
  );
};
