import React, { useMemo, useState } from 'react';
import { Check, Coins, Crosshair, Shield, Sparkles, Flame, Lock, X } from 'lucide-react';
import {
  BASE_TOWER_IDS,
  getEffectiveTowerCost,
  TOWERS,
  type GameMode,
  type TechNodeId,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface RadialBuildMenuProps {
  slotId: string;
  screenX: number;
  screenY: number;
  gold: number;
  unlockedTechNodes: TechNodeId[];
  allowedTowers?: TowerBaseType[];
  mode?: GameMode;
  onBuild: (slotId: string, baseType: TowerBaseType) => void;
  onClose: () => void;
}

const RADIAL_SLOTS: Array<{
  baseType: TowerBaseType;
  hotkey: string;
  dx: number;
  dy: number;
  labelKey: 'towerLine.archerShort' | 'towerLine.barracksShort' | 'towerLine.mageShort' | 'towerLine.artilleryShort';
  accent: string;
  fallbackIcon: React.ReactNode;
}> = [
  {
    baseType: 'archer',
    hotkey: '1',
    dx: -78,
    dy: -54,
    labelKey: 'towerLine.archerShort',
    accent: 'border-emerald-400/70',
    fallbackIcon: <Crosshair className="h-5 w-5 text-emerald-300" />,
  },
  {
    baseType: 'barracks',
    hotkey: '2',
    dx: 78,
    dy: -54,
    labelKey: 'towerLine.barracksShort',
    accent: 'border-sky-400/70',
    fallbackIcon: <Shield className="h-5 w-5 text-sky-300" />,
  },
  {
    baseType: 'mage',
    hotkey: '3',
    dx: -78,
    dy: 54,
    labelKey: 'towerLine.mageShort',
    accent: 'border-violet-400/70',
    fallbackIcon: <Sparkles className="h-5 w-5 text-violet-300" />,
  },
  {
    baseType: 'artillery',
    hotkey: '4',
    dx: 78,
    dy: 54,
    labelKey: 'towerLine.artilleryShort',
    accent: 'border-orange-400/70',
    fallbackIcon: <Flame className="h-5 w-5 text-orange-300" />,
  },
];

export const RadialBuildMenu: React.FC<RadialBuildMenuProps> = ({
  slotId,
  screenX,
  screenY,
  gold,
  unlockedTechNodes,
  allowedTowers,
  onBuild,
  onClose,
}) => {
  const [previewType, setPreviewType] = useState<TowerBaseType | null>(null);
  const { t, getTowerText } = useI18n();

  const clamped = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const compact = vh < 460;
    const marginX = compact ? 116 : 132;
    const marginTop = compact ? 116 : 134;
    const marginBottom = compact ? 132 : 156;

    return {
      x: Math.max(marginX, Math.min(vw - marginX, screenX)),
      y: Math.max(marginTop, Math.min(vh - marginBottom, screenY)),
      scale: compact ? 0.88 : 1,
    };
  }, [screenX, screenY]);

  const isAllowed = (baseType: TowerBaseType): boolean => {
    if (!allowedTowers || allowedTowers.length === 0) return true;
    return allowedTowers.includes(baseType);
  };

  const previewTowerId = previewType ? BASE_TOWER_IDS[previewType] : null;
  const previewDef = previewTowerId ? TOWERS[previewTowerId] : null;
  const previewLoc = previewTowerId ? getTowerText(previewTowerId) : null;
  const previewCost = previewTowerId
    ? getEffectiveTowerCost(previewTowerId, unlockedTechNodes)
    : 0;
  const previewAllowed = previewType ? isAllowed(previewType) : true;
  const canAffordPreview = previewAllowed && gold >= previewCost;

  const handleOptionClick = (baseType: TowerBaseType) => {
    if (!isAllowed(baseType)) {
      haptics.notifyWarning();
      setPreviewType(baseType);
      return;
    }

    const towerId = BASE_TOWER_IDS[baseType];
    const cost = getEffectiveTowerCost(towerId, unlockedTechNodes);
    if (gold < cost) {
      haptics.notifyWarning();
      setPreviewType(baseType);
      return;
    }

    if (previewType === baseType) {
      haptics.impactMedium();
      onBuild(slotId, baseType);
    } else {
      haptics.impactLight();
      setPreviewType(baseType);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30" aria-label={t('buildMenu.build')}>
      <div
        className="pointer-events-auto absolute"
        style={{
          left: `${clamped.x}px`,
          top: `${clamped.y}px`,
          transform: `translate(-50%, -50%) scale(${clamped.scale})`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="animate-kb-pop relative flex h-44 w-56 items-center justify-center">
          <div className="pointer-events-none absolute h-36 w-36 rounded-full border-2 border-amber-400/50 bg-stone-950/45 shadow-[0_0_28px_rgba(0,0,0,0.65)] backdrop-blur-[2px]" />

          {previewType && previewDef && previewLoc ? (
            <button
              type="button"
              disabled={!canAffordPreview}
              onClick={() => {
                if (canAffordPreview) {
                  haptics.impactMedium();
                  onBuild(slotId, previewType);
                }
              }}
              className={`relative z-10 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 text-center shadow-lg transition ${
                canAffordPreview
                  ? 'border-emerald-300 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white hover:scale-105'
                  : 'border-red-400/70 bg-stone-900/95 text-red-300 opacity-85'
              }`}
              title={previewAllowed ? previewLoc.name : t('buildMenu.ironLocked')}
            >
              {previewAllowed ? <Check className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
              <span className="text-[10px] font-black uppercase">
                {previewAllowed ? t('buildMenu.build') : t('buildMenu.lockedShort')}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onClose();
              }}
              className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/60 bg-stone-950/90 text-amber-200 shadow-lg hover:border-amber-300"
              aria-label={t('common.cancel')}
            >
              <X className="h-5 w-5" />
            </button>
          )}

          {RADIAL_SLOTS.map((item) => {
            const towerId = BASE_TOWER_IDS[item.baseType];
            const loc = getTowerText(towerId);
            const cost = getEffectiveTowerCost(towerId, unlockedTechNodes);
            const allowed = isAllowed(item.baseType);
            const affordable = allowed && gold >= cost;
            const isSelected = previewType === item.baseType;

            return (
              <button
                key={item.baseType}
                type="button"
                onClick={() => handleOptionClick(item.baseType)}
                style={{
                  transform: `translate(${item.dx}px, ${item.dy}px)`,
                }}
                className={`absolute flex h-[74px] w-[74px] flex-col items-center justify-center rounded-2xl border-2 p-1 shadow-xl transition ${
                  !allowed
                    ? 'border-stone-700 bg-stone-950/90 opacity-50 grayscale'
                    : isSelected
                      ? 'scale-110 border-amber-300 bg-gradient-to-b from-amber-900/95 to-stone-950 ring-2 ring-amber-300/60'
                      : affordable
                        ? `${item.accent} bg-gradient-to-b from-stone-800/95 to-stone-950/95 hover:scale-105`
                        : 'border-stone-700 bg-stone-950/90 opacity-65'
                }`}
              >
                <span className="absolute -left-1.5 -top-1.5 hidden sm:flex h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-stone-950 font-mono text-[9px] font-bold text-amber-300">
                  {item.hotkey}
                </span>

                {!allowed && (
                  <span className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-black/55">
                    <Lock className="h-5 w-5 text-sky-300" />
                  </span>
                )}

                <AssetIcon
                  src={`/assets/towers/${towerId}.png`}
                  alt={loc.name}
                  className="h-9 w-9 object-contain drop-shadow"
                  fallback={item.fallbackIcon}
                />
                <span className="mt-0.5 text-[10px] font-bold leading-none text-amber-100">
                  {t(item.labelKey)}
                </span>
                <span
                  className={`mt-0.5 flex items-center gap-0.5 font-mono text-[10px] font-extrabold leading-none ${
                    !allowed
                      ? 'text-sky-300'
                      : affordable
                        ? 'text-amber-300'
                        : 'text-red-400'
                  }`}
                >
                  {!allowed ? (
                    t('buildMenu.lockedShort')
                  ) : (
                    <>
                      <Coins className="h-2.5 w-2.5" />
                      {cost}
                    </>
                  )}
                </span>
              </button>
            );
          })}

          {previewDef && previewLoc && (
            <div className="kb-panel absolute -bottom-[74px] left-1/2 w-60 -translate-x-1/2 rounded-xl px-3 py-2 text-center">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-display font-bold text-amber-200">
                  {previewLoc.name}
                </span>
                <span className="shrink-0 text-[10px] font-semibold uppercase text-amber-300/80">
                  {previewDef.canHitAir
                    ? t('codex.targetsAirGround')
                    : t('codex.targetsGroundOnly')}
                </span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-amber-100/80">
                {previewLoc.description}
              </p>
              <p
                className={`mt-1 text-[10px] font-bold ${
                  !previewAllowed
                    ? 'text-sky-300'
                    : canAffordPreview
                      ? 'text-emerald-300'
                      : 'text-red-300'
                }`}
              >
                {!previewAllowed
                  ? t('buildMenu.ironLocked')
                  : canAffordPreview
                    ? t('buildMenu.tapAgainConfirm')
                    : t('buildMenu.insufficientGold', {
                        gold: previewCost - Math.floor(gold),
                      })}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
