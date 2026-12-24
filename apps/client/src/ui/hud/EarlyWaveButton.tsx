import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Flame, Skull } from 'lucide-react';
import { ENEMIES, type WavePreviewEntry } from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface EarlyWaveButtonProps {
  visible: boolean;
  nextWaveNumber: number;
  countdownSeconds: number;
  bonusGold: number;
  isFirstWave: boolean;
  nextWavePreview?: WavePreviewEntry[] | null;
  onCallWave: () => void;
}

export const EarlyWaveButton: React.FC<EarlyWaveButtonProps> = ({
  visible,
  nextWaveNumber,
  countdownSeconds,
  bonusGold,
  isFirstWave,
  nextWavePreview,
  onCallWave,
}) => {
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const { t, getEnemyText } = useI18n();

  if (!visible) return null;

  const previewList = nextWavePreview && nextWavePreview.length > 0 ? nextWavePreview : null;

  return (
    <div className="pointer-events-none fixed left-3 top-[60px] z-20 flex flex-col items-start gap-1.5 safe-left sm:left-4 sm:top-[68px]">
      <div className="pointer-events-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            haptics.impactMedium();
            onCallWave();
          }}
          className="animate-kb-horn flex min-h-[46px] items-center gap-2.5 rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-500 via-amber-600 to-orange-700 px-3.5 py-2 text-left text-stone-950 shadow-xl transition hover:brightness-110 active:scale-95"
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
              {isFirstWave ? t('wave.startFirst') : t('wave.callNext', { wave: nextWaveNumber })}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-amber-100/95">
              {bonusGold > 0 && (
                <span className="rounded bg-stone-950/35 px-1.5 py-0.5 text-amber-200">
                  {t('wave.earlyBonus', { gold: bonusGold })}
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

        {previewList && (
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              setPreviewExpanded((v) => !v);
            }}
            className="kb-hud-pill flex h-10 w-8 items-center justify-center rounded-xl text-amber-200 hover:border-amber-300"
            title={previewExpanded ? t('wave.hideIntel') : t('wave.showIntel')}
            aria-label={previewExpanded ? t('wave.hideIntel') : t('wave.showIntel')}
          >
            {previewExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Tactical Next-Wave Enemy Preview */}
      {previewList && previewExpanded && (
        <div className="pointer-events-auto kb-hud-pill animate-kb-pop max-w-[240px] rounded-xl px-2.5 py-1.5 sm:max-w-[300px]">
          <div className="mb-1 text-[9px] font-bold uppercase tracking-widest text-amber-300/80">
            {t('wave.incomingIntel')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {previewList.slice(0, 5).map((entry) => {
              const def = ENEMIES[entry.enemyId];
              if (!def) return null;
              const loc = getEnemyText(entry.enemyId);
              return (
                <div
                  key={entry.enemyId}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/25 bg-black/45 px-1.5 py-0.5 text-[10px]"
                  title={`${entry.count}× ${loc.name}`}
                >
                  <AssetIcon
                    src={`/assets/units/enemy_${entry.enemyId}.png`}
                    alt={loc.name}
                    className="h-4 w-4 shrink-0 object-contain"
                    fallback={<Skull className="h-3.5 w-3.5 text-red-300" />}
                  />
                  <span className="font-mono font-extrabold text-amber-300">{entry.count}×</span>
                  <span className="font-semibold text-amber-100/90">{loc.shortName}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
