import React, { useMemo, useState } from 'react';
import {
  Bomb,
  Check,
  Coins,
  Crosshair,
  FlaskConical,
  Lock,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  BASE_TOWER_ID_BY_TYPE,
  DEFAULT_TOWER_LOADOUT,
  getEffectiveTowerCost,
  normalizeTowerLoadout,
  TOWER_LOADOUT_SIZE,
  TOWERS,
  type GameMode,
  type TechNodeId,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import { useI18n, type UiStringKey } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface RadialBuildMenuProps {
  slotId: string;
  screenX: number;
  screenY: number;
  gold: number;
  unlockedTechNodes: TechNodeId[];
  selectedTowers?: TowerBaseType[];
  allowedTowers?: TowerBaseType[];
  mode?: GameMode;
  onBuild: (slotId: string, baseType: TowerBaseType) => void;
  onClose: () => void;
}

const RADIAL_POSITIONS: ReadonlyArray<{ hotkey: string; dx: number; dy: number }> = [
  { hotkey: '1', dx: -78, dy: -54 },
  { hotkey: '2', dx: 78, dy: -54 },
  { hotkey: '3', dx: -78, dy: 54 },
  { hotkey: '4', dx: 78, dy: 54 },
];

const TOWER_ARCHETYPE_META: Record<
  TowerBaseType,
  {
    labelKey: UiStringKey;
    accent: string;
    fallbackIcon: React.ReactNode;
  }
> = {
  archer: {
    labelKey: 'towerLine.archerShort',
    accent: 'border-emerald-400/70',
    fallbackIcon: <Crosshair className="h-5 w-5 text-emerald-300" />,
  },
  barracks: {
    labelKey: 'towerLine.barracksShort',
    accent: 'border-sky-400/70',
    fallbackIcon: <Shield className="h-5 w-5 text-sky-300" />,
  },
  mage: {
    labelKey: 'towerLine.mageShort',
    accent: 'border-violet-400/70',
    fallbackIcon: <Sparkles className="h-5 w-5 text-violet-300" />,
  },
  artillery: {
    labelKey: 'towerLine.artilleryShort',
    accent: 'border-orange-400/70',
    fallbackIcon: <Bomb className="h-5 w-5 text-orange-300" />,
  },
  frost: {
    labelKey: 'towerLine.frostShort',
    accent: 'border-cyan-400/75',
    fallbackIcon: <Snowflake className="h-5 w-5 text-cyan-300" />,
  },
  tesla: {
    labelKey: 'towerLine.teslaShort',
    accent: 'border-indigo-400/75',
    fallbackIcon: <Zap className="h-5 w-5 text-cyan-200" />,
  },
  alchemist: {
    labelKey: 'towerLine.alchemistShort',
    accent: 'border-lime-400/75',
    fallbackIcon: <FlaskConical className="h-5 w-5 text-lime-300" />,
  },
  sun: {
    labelKey: 'towerLine.sunShort',
    accent: 'border-amber-300/80',
    fallbackIcon: <Sun className="h-5 w-5 text-amber-300" />,
  },
};

/**
 * Computes the exact 4 tower archetypes displayed in the RadialBuildMenu (and bound to hotkeys 1-4).
 * In Iron Challenge mode, the stage's fixed allowed towers are placed first so they are always
 * accessible even if they are not in the player's casual 4-tower loadout.
 */
export function getActiveBuildDeck(
  selectedTowers?: readonly TowerBaseType[],
  allowedTowers?: readonly TowerBaseType[],
  mode?: GameMode,
): TowerBaseType[] {
  const normalizedSelected = normalizeTowerLoadout(selectedTowers);
  if (mode === 'iron' && allowedTowers && allowedTowers.length > 0) {
    const deck: TowerBaseType[] = [];
    const seen = new Set<TowerBaseType>();
    for (const t of allowedTowers) {
      if (!seen.has(t) && deck.length < TOWER_LOADOUT_SIZE) {
        seen.add(t);
        deck.push(t);
      }
    }
    for (const t of normalizedSelected) {
      if (!seen.has(t) && deck.length < TOWER_LOADOUT_SIZE) {
        seen.add(t);
        deck.push(t);
      }
    }
    for (const t of DEFAULT_TOWER_LOADOUT) {
      if (!seen.has(t) && deck.length < TOWER_LOADOUT_SIZE) {
        seen.add(t);
        deck.push(t);
      }
    }
    return deck;
  }

  return normalizedSelected;
}

export const RadialBuildMenu: React.FC<RadialBuildMenuProps> = ({
  slotId,
  screenX,
  screenY,
  gold,
  unlockedTechNodes,
  selectedTowers,
  allowedTowers,
  mode,
  onBuild,
  onClose,
}) => {
  const [previewType, setPreviewType] = useState<TowerBaseType | null>(null);
  const { t, getTowerText } = useI18n();

  const activeDeck = useMemo(
    () => getActiveBuildDeck(selectedTowers, allowedTowers, mode),
    [selectedTowers, allowedTowers, mode],
  );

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

  const previewTowerId = previewType ? BASE_TOWER_ID_BY_TYPE[previewType] : null;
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

    const towerId = BASE_TOWER_ID_BY_TYPE[baseType];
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

          {activeDeck.map((baseType, idx) => {
            const pos = RADIAL_POSITIONS[idx];
            if (!pos) return null;
            const meta = TOWER_ARCHETYPE_META[baseType];
            const towerId = BASE_TOWER_ID_BY_TYPE[baseType];
            const loc = getTowerText(towerId);
            const cost = getEffectiveTowerCost(towerId, unlockedTechNodes);
            const allowed = isAllowed(baseType);
            const affordable = allowed && gold >= cost;
            const isSelected = previewType === baseType;

            return (
              <button
                key={baseType}
                type="button"
                onClick={() => handleOptionClick(baseType)}
                style={{
                  transform: `translate(${pos.dx}px, ${pos.dy}px)`,
                }}
                className={`absolute flex h-[74px] w-[74px] flex-col items-center justify-center rounded-2xl border-2 p-1 shadow-xl transition ${
                  !allowed
                    ? 'border-stone-700 bg-stone-950/90 opacity-50 grayscale'
                    : isSelected
                      ? 'scale-110 border-amber-300 bg-gradient-to-b from-amber-900/95 to-stone-950 ring-2 ring-amber-300/60'
                      : affordable
                        ? `${meta.accent} bg-gradient-to-b from-stone-800/95 to-stone-950/95 hover:scale-105`
                        : 'border-stone-700 bg-stone-950/90 opacity-65'
                }`}
              >
                <span className="absolute -left-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-stone-950 font-mono text-[9px] font-bold text-amber-300 sm:flex">
                  {pos.hotkey}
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
                  fallback={meta.fallbackIcon}
                />
                <span className="mt-0.5 max-w-full truncate text-[10px] font-bold leading-none text-amber-100">
                  {t(meta.labelKey)}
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
