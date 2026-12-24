import React from 'react';
import { Skull } from 'lucide-react';
import type { ActiveBossSnapshot } from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { AssetIcon } from '../components';

interface BossHealthBarProps {
  boss: ActiveBossSnapshot;
}

export const BossHealthBar: React.FC<BossHealthBarProps> = ({ boss }) => {
  const { t, getEnemyText } = useI18n();
  const hpPct = boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) : 0;
  const localizedName = boss.enemyId ? getEnemyText(boss.enemyId).name : boss.name || t('boss.defaultName');

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[56px] z-20 flex justify-center px-3 safe-left safe-right sm:top-[62px]">
      <div className="kb-boss-banner animate-kb-pop flex w-full max-w-xl items-center gap-2.5 rounded-2xl px-2.5 py-1.5 shadow-2xl sm:px-3.5 sm:py-2">
        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border-2 border-amber-300/85 bg-stone-950 shadow-md sm:h-11 sm:w-11">
          <AssetIcon
            src="/assets/portraits/boss_warlord.png"
            fallbackSrc="/assets/units/enemy_boss_warlord.png"
            alt={localizedName}
            className="h-full w-full object-cover"
            fallback={<Skull className="m-auto h-5 w-5 text-red-300" />}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[11px] font-black uppercase tracking-wider text-amber-200 sm:text-xs">
              {localizedName}
            </span>
            <span className="shrink-0 font-mono text-[10px] font-extrabold text-amber-100 sm:text-xs">
              {Math.max(0, Math.ceil(boss.hp)).toLocaleString()} / {Math.ceil(boss.maxHp).toLocaleString()}
            </span>
          </div>

          <div className="relative mt-1 h-3 w-full overflow-hidden rounded-full border border-amber-400/70 bg-stone-950/95 shadow-inner sm:h-3.5">
            <div
              className="h-full bg-gradient-to-r from-red-700 via-red-500 to-amber-400 transition-all duration-150"
              style={{ width: `${hpPct}%` }}
            />
            <div className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-amber-100/45" />
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-amber-100/55" />
            <div className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-amber-100/45" />
          </div>
        </div>
      </div>
    </div>
  );
};
