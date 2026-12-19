import React from 'react';
import { Flame, Skull } from 'lucide-react';
import { haptics } from '../../platform';

interface EarlyWaveButtonProps {
  visible: boolean;
  nextWaveNumber: number;
  countdownSeconds: number;
  bonusGold: number;
  isFirstWave: boolean;
  onCallWave: () => void;
}

export const EarlyWaveButton: React.FC<EarlyWaveButtonProps> = ({
  visible,
  nextWaveNumber,
  countdownSeconds,
  bonusGold,
  isFirstWave,
  onCallWave,
}) => {
  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed left-3 top-[60px] z-20 safe-left sm:left-4 sm:top-[68px]">
      <button
        type="button"
        onClick={() => {
          haptics.impactMedium();
          onCallWave();
        }}
        className="pointer-events-auto animate-kb-horn flex min-h-[46px] items-center gap-2.5 rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-500 via-amber-600 to-orange-700 px-3.5 py-2 text-left text-stone-950 shadow-xl transition hover:brightness-110 active:scale-95"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stone-950/25">
          {isFirstWave ? (
            <Flame className="h-5 w-5 text-amber-100" />
          ) : (
            <Skull className="h-5 w-5 text-amber-100" />
          )}
        </div>
        <div className="leading-tight">
          <div className="font-display text-xs font-black uppercase tracking-wide text-amber-50 sm:text-sm">
            {isFirstWave ? 'Start Wave 1' : `Call Wave ${nextWaveNumber}`}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-bold text-amber-100/95">
            {bonusGold > 0 && (
              <span className="rounded bg-stone-950/35 px-1.5 py-0.5 text-amber-200">
                +{bonusGold}g Bonus
              </span>
            )}
            {countdownSeconds > 0 && (
              <span className="font-mono text-amber-100/90">
                {Math.ceil(countdownSeconds)}s
              </span>
            )}
          </div>
        </div>
      </button>
    </div>
  );
};
