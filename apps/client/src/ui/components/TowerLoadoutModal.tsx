import React, { useEffect, useState } from 'react';
import {
  Bomb,
  Check,
  Coins,
  Crosshair,
  FlaskConical,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_TOWER_BASE_TYPES,
  BASE_TOWER_ID_BY_TYPE,
  DEFAULT_TOWER_LOADOUT,
  normalizeTowerLoadout,
  TOWER_LOADOUT_SIZE,
  TOWERS,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import { useI18n, type UiStringKey } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from './AssetIcon';

interface TowerLoadoutModalProps {
  isOpen: boolean;
  initialLoadout: TowerBaseType[];
  onConfirm: (towers: TowerBaseType[]) => void;
  onClose: () => void;
}

const ARCHETYPE_META: Record<
  TowerBaseType,
  {
    lineKey: UiStringKey;
    shortKey: UiStringKey;
    accentBorder: string;
    fallbackIcon: React.ReactNode;
  }
> = {
  archer: {
    lineKey: 'towerLine.archer',
    shortKey: 'towerLine.archerShort',
    accentBorder: 'border-emerald-400/50',
    fallbackIcon: <Crosshair className="h-6 w-6 text-emerald-300" />,
  },
  barracks: {
    lineKey: 'towerLine.barracks',
    shortKey: 'towerLine.barracksShort',
    accentBorder: 'border-sky-400/50',
    fallbackIcon: <Shield className="h-6 w-6 text-sky-300" />,
  },
  mage: {
    lineKey: 'towerLine.mage',
    shortKey: 'towerLine.mageShort',
    accentBorder: 'border-violet-400/50',
    fallbackIcon: <Sparkles className="h-6 w-6 text-violet-300" />,
  },
  artillery: {
    lineKey: 'towerLine.artillery',
    shortKey: 'towerLine.artilleryShort',
    accentBorder: 'border-orange-400/50',
    fallbackIcon: <Bomb className="h-6 w-6 text-orange-300" />,
  },
  frost: {
    lineKey: 'towerLine.frost',
    shortKey: 'towerLine.frostShort',
    accentBorder: 'border-cyan-400/50',
    fallbackIcon: <Snowflake className="h-6 w-6 text-cyan-300" />,
  },
  tesla: {
    lineKey: 'towerLine.tesla',
    shortKey: 'towerLine.teslaShort',
    accentBorder: 'border-indigo-400/50',
    fallbackIcon: <Zap className="h-6 w-6 text-cyan-200" />,
  },
  alchemist: {
    lineKey: 'towerLine.alchemist',
    shortKey: 'towerLine.alchemistShort',
    accentBorder: 'border-lime-400/50',
    fallbackIcon: <FlaskConical className="h-6 w-6 text-lime-300" />,
  },
  sun: {
    lineKey: 'towerLine.sun',
    shortKey: 'towerLine.sunShort',
    accentBorder: 'border-amber-300/65',
    fallbackIcon: <Sun className="h-6 w-6 text-amber-300" />,
  },
};

export const TowerLoadoutModal: React.FC<TowerLoadoutModalProps> = ({
  isOpen,
  initialLoadout,
  onConfirm,
  onClose,
}) => {
  const { t, getTowerText } = useI18n();
  const [draft, setDraft] = useState<TowerBaseType[]>(() => normalizeTowerLoadout(initialLoadout));

  useEffect(() => {
    if (isOpen) {
      setDraft(normalizeTowerLoadout(initialLoadout));
    }
  }, [isOpen, initialLoadout]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isComplete = draft.length === TOWER_LOADOUT_SIZE;

  const handleToggleTower = (baseType: TowerBaseType) => {
    if (draft.includes(baseType)) {
      haptics.impactLight();
      setDraft((prev) => prev.filter((item) => item !== baseType));
      return;
    }

    if (draft.length >= TOWER_LOADOUT_SIZE) {
      haptics.notifyWarning();
      return;
    }

    haptics.impactMedium();
    setDraft((prev) => [...prev, baseType]);
  };

  const handleResetDefault = () => {
    haptics.impactLight();
    setDraft([...DEFAULT_TOWER_LOADOUT]);
  };

  const handleConfirm = () => {
    if (!isComplete) {
      haptics.notifyWarning();
      return;
    }
    haptics.impactMedium();
    onConfirm(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('loadout.title')}
    >
      <div
        className="kb-panel animate-kb-pop flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl text-amber-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-black/45 px-3 py-2 sm:px-4 sm:py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-sm font-black uppercase tracking-wider text-amber-200 sm:text-lg">
                {t('loadout.title')}
              </h2>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-black sm:text-xs ${
                  isComplete
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                }`}
              >
                {t('loadout.pickedCount', { count: draft.length })}
              </span>
            </div>
            <p className="hidden text-xs text-amber-200/70 sm:block">{t('loadout.subtitle')}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onClose();
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-stone-900/85 text-amber-200 hover:border-amber-300"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable 8-Archetype Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto kb-scroll p-2.5 sm:p-3.5">
          <div className="kb-loadout-grid">
            {ALL_TOWER_BASE_TYPES.map((baseType) => {
              const slotIdx = draft.indexOf(baseType);
              const isSelected = slotIdx !== -1;
              const isFullAndUnselected = !isSelected && draft.length >= TOWER_LOADOUT_SIZE;
              const meta = ARCHETYPE_META[baseType];
              const t1Id = BASE_TOWER_ID_BY_TYPE[baseType];
              const t1Def = TOWERS[t1Id];
              const t1Loc = getTowerText(t1Id);

              const dmgPillClass =
                t1Def.damageType === 'true'
                  ? 'border border-amber-300/65 bg-gradient-to-r from-amber-500/35 to-yellow-400/25 text-amber-100'
                  : t1Def.damageType === 'magic'
                    ? 'bg-violet-500/25 text-violet-200'
                    : 'bg-stone-700/80 text-stone-200';

              return (
                <button
                  key={baseType}
                  type="button"
                  onClick={() => handleToggleTower(baseType)}
                  aria-pressed={isSelected}
                  className={`relative flex flex-col items-center rounded-xl border-2 p-2 text-center transition duration-150 sm:p-2.5 ${
                    isSelected
                      ? 'border-amber-300 bg-gradient-to-b from-amber-900/55 via-stone-900/90 to-stone-950 ring-2 ring-amber-300/45 shadow-lg'
                      : isFullAndUnselected
                        ? 'border-stone-700/70 bg-black/35 opacity-60 hover:opacity-85'
                        : `${meta.accentBorder} bg-black/45 hover:border-amber-300/80 hover:bg-stone-900/75`
                  }`}
                >
                  {/* Gold Cost Badge (top-left) */}
                  <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                    <Coins className="h-2.5 w-2.5" />
                    {t1Def.cost}
                  </span>

                  {/* Slot Order Badge (top-right) */}
                  {isSelected && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-amber-100 bg-gradient-to-b from-amber-300 to-amber-500 px-1 font-mono text-[10px] font-black text-stone-950 shadow">
                      #{slotIdx + 1}
                    </span>
                  )}

                  {/* Painted T1 Tower Sprite */}
                  <div className="mt-3 flex h-12 w-12 items-center justify-center sm:mt-2.5 sm:h-14 sm:w-14">
                    <AssetIcon
                      src={`/assets/towers/${t1Id}.png`}
                      alt={t(meta.lineKey)}
                      className="h-full w-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)]"
                      fallback={meta.fallbackIcon}
                    />
                  </div>

                  {/* Archetype Name */}
                  <div className="mt-1 w-full truncate font-display text-xs font-black leading-tight text-amber-100">
                    {t(meta.lineKey)}
                  </div>

                  {/* Damage Type + Target Pills */}
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1 text-[9px] font-bold uppercase">
                    <span className={`rounded px-1.5 py-0.5 ${dmgPillClass}`}>
                      {t(`damageType.${t1Def.damageType}`)}
                    </span>
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                      {t1Def.canHitAir
                        ? t('codex.targetsAirGround')
                        : t('codex.targetsGroundOnly')}
                    </span>
                  </div>

                  {/* Brief T1 Description */}
                  <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-amber-100/75">
                    {t1Loc.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer: Live 4-Slot Strip + Reset + Confirm */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-amber-500/25 bg-black/55 px-3 py-2 sm:px-4 sm:py-2.5">
          {/* 4-Slot Preview Strip */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: TOWER_LOADOUT_SIZE }).map((_, idx) => {
              const slotType = draft[idx];
              if (!slotType) {
                return (
                  <div
                    key={idx}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-dashed border-amber-500/40 bg-black/40 font-mono text-[10px] font-bold text-amber-300/50 sm:h-10 sm:w-10"
                  >
                    #{idx + 1}
                  </div>
                );
              }
              const t1Id = BASE_TOWER_ID_BY_TYPE[slotType];
              const meta = ARCHETYPE_META[slotType];
              return (
                <button
                  key={slotType}
                  type="button"
                  onClick={() => handleToggleTower(slotType)}
                  title={`${t(meta.lineKey)} — ${t('loadout.tapToToggle')}`}
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-amber-300/75 bg-amber-950/55 p-0.5 transition hover:border-red-300 sm:h-10 sm:w-10"
                >
                  <AssetIcon
                    src={`/assets/towers/${t1Id}.png`}
                    alt={t(meta.shortKey)}
                    className="h-full w-full object-contain"
                    fallback={meta.fallbackIcon}
                  />
                  <span className="absolute -left-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 font-mono text-[8px] font-black text-stone-950">
                    {idx + 1}
                  </span>
                </button>
              );
            })}
            <span className="hidden pl-1 text-[11px] font-semibold text-amber-200/75 md:inline">
              {isComplete ? t('loadout.tapToToggle') : t('loadout.pickExactlyFour')}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefault}
              className="kb-btn-stone flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
              <span>{t('loadout.resetDefault')}</span>
            </button>

            <button
              type="button"
              disabled={!isComplete}
              onClick={handleConfirm}
              className="kb-btn-gold flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
            >
              <Check className="h-4 w-4" />
              <span>{t('loadout.confirm')}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
