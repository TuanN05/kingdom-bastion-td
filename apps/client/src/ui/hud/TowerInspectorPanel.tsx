import React, { useEffect, useMemo } from 'react';
import {
  ArrowUpCircle,
  Coins,
  Crosshair,
  Flag,
  Shield,
  Skull,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  getEffectiveTowerCost,
  TOWERS,
  type SelectedTowerSnapshot,
  type TargetPriority,
  type TechNodeId,
  type TowerId,
} from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface TowerInspectorPanelProps {
  tower: SelectedTowerSnapshot;
  screenX: number;
  screenY: number;
  gold: number;
  unlockedTechNodes: TechNodeId[];
  onUpgrade: (towerInstanceId: string, targetTowerId: TowerId) => void;
  onSell: (towerInstanceId: string) => void;
  onCyclePriority: (towerInstanceId: string, nextPriority: TargetPriority) => void;
  onSetRally: (towerInstanceId: string) => void;
  onPreviewUpgradeRange?: (range: number | null) => void;
  onClose: () => void;
}

const PRIORITY_ORDER: TargetPriority[] = ['first', 'strong', 'last', 'close'];

export const TowerInspectorPanel: React.FC<TowerInspectorPanelProps> = ({
  tower,
  screenX,
  screenY,
  gold,
  unlockedTechNodes,
  onUpgrade,
  onSell,
  onCyclePriority,
  onSetRally,
  onPreviewUpgradeRange,
  onClose,
}) => {
  const { t, isVi, getTowerText } = useI18n();

  useEffect(() => {
    return () => {
      onPreviewUpgradeRange?.(null);
    };
  }, [onPreviewUpgradeRange]);

  const def = TOWERS[tower.towerId];
  const loc = getTowerText(tower.towerId);
  const isBarracks = def.baseType === 'barracks';
  const nextUpgrades = def.upgradesTo.map((id) => ({
    def: TOWERS[id],
    loc: getTowerText(id),
    cost: getEffectiveTowerCost(id, unlockedTechNodes),
  }));
  const isBranching = nextUpgrades.length === 2;

  const panelLayout = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const isCompact = vh < 460 || vw < 920;

    if (isCompact) {
      const dockLeft = screenX > vw * 0.52;
      return {
        isCompact: true,
        style: {
          top: '64px',
          ...(dockLeft ? { left: '10px' } : { right: '10px' }),
          maxHeight: `${Math.max(196, vh - 148)}px`,
        } as React.CSSProperties,
      };
    }

    const panelW = isBranching ? 344 : 292;
    const panelH = isBranching ? 330 : 285;
    let left = screenX + 54;
    if (left + panelW > vw - 16) {
      left = screenX - panelW - 54;
    }
    left = Math.max(14, Math.min(vw - panelW - 14, left));
    const top = Math.max(66, Math.min(vh - panelH - 86, screenY - panelH * 0.45));

    return {
      isCompact: false,
      style: {
        left: `${left}px`,
        top: `${top}px`,
        maxHeight: `${vh - 150}px`,
      } as React.CSSProperties,
    };
  }, [screenX, screenY, isBranching]);

  const { isCompact } = panelLayout;

  const handleCyclePriority = () => {
    const idx = PRIORITY_ORDER.indexOf(tower.priority);
    const next = PRIORITY_ORDER[(idx + 1) % PRIORITY_ORDER.length];
    haptics.impactLight();
    onCyclePriority(tower.instanceId, next);
  };

  const priorityLabel = t(`priority.${tower.priority}`);
  const damageTypeLabel = t(`damageType.${def.damageType}`);

  return (
    <aside
      style={panelLayout.style}
      onClick={(e) => e.stopPropagation()}
      className={`kb-panel animate-kb-pop fixed z-30 overflow-y-auto kb-scroll rounded-2xl text-amber-50 ${
        isCompact ? 'p-2' : 'p-3'
      } ${isBranching ? 'w-[300px] sm:w-[344px]' : 'w-[266px] sm:w-[292px]'}`}
    >
      {/* Header */}
      <div
        className={`flex items-start justify-between gap-2 border-b border-amber-500/25 ${
          isCompact ? 'pb-1.5' : 'pb-2'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-black/45 ${
              isCompact ? 'h-9 w-9' : 'h-11 w-11'
            }`}
          >
            <AssetIcon
              src={`/assets/towers/${def.id}.png`}
              alt={loc.name}
              className={`${isCompact ? 'h-7 w-7' : 'h-9 w-9'} object-contain`}
              fallback={<Shield className="h-5 w-5 text-amber-300" />}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate font-display text-sm font-bold text-amber-200">
                {loc.name}
              </h3>
              <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                T{def.tier}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                  def.damageType === 'magic'
                    ? 'bg-violet-500/25 text-violet-200'
                    : def.damageType === 'true'
                      ? 'border border-amber-300/70 bg-gradient-to-r from-amber-500/35 to-yellow-400/25 text-amber-100 shadow-[0_0_8px_rgba(251,191,36,0.35)]'
                      : 'bg-stone-700/80 text-stone-200'
                }`}
              >
                {damageTypeLabel}
              </span>
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-semibold text-sky-200">
                {def.canHitAir ? t('codex.targetsAirGround') : t('codex.targetsGroundOnly')}
              </span>
              <span className="inline-flex items-center gap-0.5 text-amber-200/75">
                <Skull className="h-3 w-3" />
                {tower.kills}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-stone-900/80 text-amber-200 hover:border-amber-400"
          aria-label={t('common.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Stats Grid */}
      <div
        className={`grid grid-cols-3 gap-1.5 rounded-xl bg-black/35 text-center ${
          isCompact ? 'mt-1.5 px-1.5 py-1' : 'mt-2 p-2'
        }`}
      >
        {isBarracks && def.garrison ? (
          <>
            <div>
              <div className="text-[10px] text-amber-200/65">
                {isVi ? 'Lính' : 'Soldiers'}
              </div>
              <div className="font-mono text-xs font-bold text-sky-200">
                {def.garrison.unitCount} × {def.garrison.unitHp}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-amber-200/65">{t('inspector.dmgShort')}</div>
              <div className="font-mono text-xs font-bold text-amber-200">
                {def.garrison.unitDamage}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-amber-200/65">{t('codex.stat.armor')}</div>
              <div className="font-mono text-xs font-bold text-emerald-300">
                {Math.round(def.garrison.unitArmor * 100)}%
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-[10px] text-amber-200/65">{t('inspector.dmgShort')}</div>
              <div className="font-mono text-xs font-bold text-amber-200">{def.damage}</div>
            </div>
            <div>
              <div className="text-[10px] text-amber-200/65">{t('inspector.spdShort')}</div>
              <div className="font-mono text-xs font-bold text-emerald-300">
                {def.attackRate.toFixed(2)}/s
              </div>
            </div>
            <div>
              <div className="text-[10px] text-amber-200/65">{t('inspector.rngShort')}</div>
              <div className="font-mono text-xs font-bold text-sky-200">{def.range}</div>
            </div>
          </>
        )}
      </div>

      {/* Upgrades Section */}
      <div className={isCompact ? 'mt-1.5' : 'mt-2.5'}>
        {nextUpgrades.length === 0 ? (
          <div
            className={`flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-950/35 px-3 text-xs font-bold text-amber-300 ${
              isCompact ? 'py-1.5' : 'py-2'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            {t('inspector.maxTier')}
          </div>
        ) : (
          <div className={isBranching ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
            {nextUpgrades.map(({ def: upg, loc: upgLoc, cost }, idx) => {
              const affordable = gold >= cost;
              return (
                <button
                  key={upg.id}
                  type="button"
                  disabled={!affordable}
                  onMouseEnter={() => onPreviewUpgradeRange?.(upg.range)}
                  onMouseLeave={() => onPreviewUpgradeRange?.(null)}
                  onFocus={() => onPreviewUpgradeRange?.(upg.range)}
                  onBlur={() => onPreviewUpgradeRange?.(null)}
                  onTouchStart={() => onPreviewUpgradeRange?.(upg.range)}
                  onClick={() => {
                    haptics.impactMedium();
                    onPreviewUpgradeRange?.(null);
                    onUpgrade(tower.instanceId, upg.id);
                  }}
                  className={`flex flex-col justify-between rounded-xl border text-left transition ${
                    isCompact ? 'p-1.5' : 'p-2'
                  } ${
                    affordable
                      ? 'border-amber-400/70 bg-gradient-to-b from-amber-900/55 to-stone-900/90 hover:border-amber-300 active:scale-[0.98]'
                      : 'border-stone-700/80 bg-stone-950/70 opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase text-amber-300/90">
                        {isBranching
                          ? idx === 0
                            ? isVi
                              ? 'Nhánh A'
                              : 'Path A'
                            : isVi
                              ? 'Nhánh B'
                              : 'Path B'
                          : `${t('inspector.upgrade')} T${upg.tier}`}
                      </span>
                      <span
                        className={`flex items-center gap-0.5 font-mono text-xs font-extrabold ${
                          affordable ? 'text-amber-300' : 'text-red-400'
                        }`}
                      >
                        <Coins className="h-3 w-3" />
                        {cost}
                      </span>
                    </div>
                    <div className={`${isCompact ? 'mt-0.5' : 'mt-1'} flex items-center gap-1.5`}>
                      <AssetIcon
                        src={`/assets/towers/${upg.id}.png`}
                        alt={upgLoc.name}
                        className={`${isCompact ? 'h-6 w-6' : 'h-7 w-7'} shrink-0 object-contain`}
                        fallback={<ArrowUpCircle className="h-5 w-5 text-amber-300" />}
                      />
                      <span className="font-display text-xs font-bold leading-tight text-amber-100">
                        {upgLoc.name}
                      </span>
                    </div>
                    {!isCompact && (
                      <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-amber-100/75">
                        {upgLoc.description}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tactical Actions Row */}
      <div className={`${isCompact ? 'mt-1.5' : 'mt-2.5'} flex items-center gap-2`}>
        {isBarracks ? (
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onSetRally(tower.instanceId);
            }}
            className={`kb-btn-stone flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-sky-200 ${
              isCompact ? 'min-h-[38px] py-1' : 'min-h-[42px] py-1.5'
            }`}
          >
            <Flag className="h-3.5 w-3.5 text-sky-300" />
            {t('inspector.setRally')}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCyclePriority}
            className={`kb-btn-stone flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold ${
              isCompact ? 'min-h-[38px] py-1' : 'min-h-[42px] py-1.5'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 text-amber-400" />
            <span className="truncate">{t('inspector.priority', { priority: priorityLabel })}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            haptics.impactMedium();
            onSell(tower.instanceId);
          }}
          className={`kb-btn-crimson flex items-center justify-center gap-1 rounded-xl px-3 text-xs font-extrabold ${
            isCompact ? 'min-h-[38px] py-1' : 'min-h-[42px] py-1.5'
          }`}
          title={t('inspector.sell', { gold: tower.sellRefund })}
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>+{t('common.goldValue', { gold: tower.sellRefund })}</span>
        </button>
      </div>
    </aside>
  );
};
