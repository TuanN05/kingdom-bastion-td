import React from 'react';
import { Skull, Sparkles, X } from 'lucide-react';
import { ENEMIES, type EnemyId, type EnemyTrait } from '@kingdom-bastion/shared';
import { getEnemyText, useI18n } from '../../i18n';
import { AssetIcon } from '../components';

interface NewEnemyToastProps {
  enemyId: EnemyId;
  onDismiss: () => void;
}

const TRAIT_STYLES: Record<EnemyTrait, string> = {
  armored: 'bg-stone-700/90 text-stone-200 border-stone-500/60',
  magic_resistant: 'bg-violet-950/85 text-violet-200 border-violet-400/60',
  flying: 'bg-sky-950/85 text-sky-200 border-sky-400/60',
  fast: 'bg-amber-950/85 text-amber-200 border-amber-400/60',
  swarm: 'bg-emerald-950/85 text-emerald-200 border-emerald-400/60',
  healer: 'bg-rose-950/85 text-rose-200 border-rose-400/60',
  summoner: 'bg-purple-950/85 text-purple-200 border-purple-400/60',
  unblockable: 'bg-indigo-950/85 text-indigo-200 border-indigo-400/60',
  boss: 'bg-red-950/90 text-red-200 border-red-400/75',
};

export function getEnemyCounterTip(enemyId: EnemyId): string {
  return getEnemyText(enemyId).counterTip;
}

export const NewEnemyToast: React.FC<NewEnemyToastProps> = ({ enemyId, onDismiss }) => {
  const { t, getEnemyText: getLocEnemy } = useI18n();
  const def = ENEMIES[enemyId];
  if (!def) return null;
  const loc = getLocEnemy(enemyId);

  return (
    <aside
      onClick={onDismiss}
      className="kb-panel animate-kb-pop fixed right-3 top-[64px] z-30 w-[250px] cursor-pointer rounded-2xl border-amber-400/75 p-2.5 text-amber-50 shadow-2xl safe-right sm:right-4 sm:top-[70px] sm:w-[276px]"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          {t('newEnemy.title')}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-black/40 text-amber-200/80 hover:text-amber-100"
          aria-label={t('newEnemy.dismiss')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center gap-2.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-black/50">
          <AssetIcon
            src={
              enemyId === 'boss_warlord'
                ? '/assets/portraits/boss_warlord.png'
                : `/assets/units/enemy_${enemyId}.png`
            }
            fallbackSrc={`/assets/units/enemy_${enemyId}.png`}
            alt={loc.name}
            className="h-10 w-10 object-contain"
            fallback={<Skull className="h-6 w-6 text-red-400" />}
          />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="truncate font-display text-xs font-bold text-amber-100 sm:text-sm">
            {loc.name}
          </h4>
          <div className="mt-1 flex flex-wrap gap-1">
            {def.traits.map((trait) => (
              <span
                key={trait}
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${TRAIT_STYLES[trait]}`}
              >
                {t(`trait.${trait}`)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-1.5 text-[10px] leading-snug text-emerald-300/95">{loc.counterTip}</p>
    </aside>
  );
};
