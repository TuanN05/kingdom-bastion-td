import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  Crown,
  Flame,
  Lock,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  canUnlockTechNode,
  TECH_NODE_LIST,
  type TechBranchId,
} from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';

interface TechTreeScreenProps {
  onBack: () => void;
}

const BRANCH_ORDER: TechBranchId[] = [
  'archer',
  'barracks',
  'mage',
  'artillery',
  'hero_spells',
];

const BRANCH_META: Record<
  TechBranchId,
  { icon: React.ReactNode; accent: string; badge: string }
> = {
  archer: {
    icon: <Crosshair className="h-4 w-4 text-emerald-300" />,
    accent: 'border-emerald-500/40',
    badge: 'bg-emerald-950/70 text-emerald-300',
  },
  barracks: {
    icon: <Shield className="h-4 w-4 text-sky-300" />,
    accent: 'border-sky-500/40',
    badge: 'bg-sky-950/70 text-sky-300',
  },
  mage: {
    icon: <Sparkles className="h-4 w-4 text-violet-300" />,
    accent: 'border-violet-500/40',
    badge: 'bg-violet-950/70 text-violet-300',
  },
  artillery: {
    icon: <Flame className="h-4 w-4 text-orange-300" />,
    accent: 'border-orange-500/40',
    badge: 'bg-orange-950/70 text-orange-300',
  },
  hero_spells: {
    icon: <Crown className="h-4 w-4 text-amber-300" />,
    accent: 'border-amber-500/40',
    badge: 'bg-amber-950/70 text-amber-300',
  },
};

export const TechTreeScreen: React.FC<TechTreeScreenProps> = ({ onBack }) => {
  const save = useProfileStore((s) => s.save);
  const unlockTechNode = useProfileStore((s) => s.unlockTechNode);
  const resetTechTree = useProfileStore((s) => s.resetTechTree);
  const availableStars = useProfileStore((s) => s.getAvailableStars());
  const spentStars = useProfileStore((s) => s.getSpentStars());
  const { t, getTechText, getTechBranchText } = useI18n();

  const unlockedNodes = save.profile.unlockedTechNodes;
  const totalStars = save.profile.totalStarsEarned;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#130f0a] to-[#0d0a07] text-amber-50">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-black/50 px-3 py-2 safe-top safe-left safe-right sm:px-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onBack();
            }}
            className="kb-btn-stone flex h-10 w-10 items-center justify-center rounded-xl"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-base font-black uppercase tracking-wider text-amber-200 sm:text-xl">
              {t('tech.title')}
            </h1>
            <p className="hidden sm:block text-[11px] text-amber-200/70">
              {t('tech.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="kb-hud-pill flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            <span className="font-mono text-amber-200">
              {availableStars}{' '}
              <span className="text-amber-200/60">
                / {totalStars} {t('common.stars')}
              </span>
            </span>
          </div>

          <button
            type="button"
            disabled={spentStars === 0}
            onClick={() => resetTechTree()}
            className="kb-btn-stone flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-200 disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
            <span>{t('tech.resetFree')}</span>
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto kb-scroll p-3 safe-bottom safe-left safe-right sm:p-4">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {BRANCH_ORDER.map((branchId) => {
            const branchLoc = getTechBranchText(branchId);
            const meta = BRANCH_META[branchId];
            const nodes = TECH_NODE_LIST.filter((n) => n.branch === branchId).sort(
              (a, b) => a.tier - b.tier,
            );

            return (
              <div
                key={branchId}
                className={`kb-panel flex flex-col rounded-2xl p-3 ${meta.accent}`}
              >
                <div className="mb-3 border-b border-amber-500/20 pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-lg ${meta.badge}`}
                    >
                      {meta.icon}
                    </span>
                    <h2 className="font-display text-sm font-bold text-amber-100">
                      {branchLoc.name}
                    </h2>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-amber-200/65">
                    {branchLoc.description}
                  </p>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2.5">
                  {nodes.map((node) => {
                    const nodeLoc = getTechText(node.id);
                    const isUnlocked = unlockedNodes.includes(node.id);
                    const canUnlock = canUnlockTechNode(node.id, unlockedNodes, totalStars);
                    const prereqMet =
                      node.requires === null || unlockedNodes.includes(node.requires);

                    return (
                      <div
                        key={node.id}
                        className={`relative rounded-xl border p-2.5 transition ${
                          isUnlocked
                            ? 'border-emerald-400/70 bg-emerald-950/35'
                            : canUnlock
                              ? 'border-amber-400/70 bg-amber-950/30'
                              : 'border-stone-700/70 bg-black/35 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300/90">
                            {t('common.tier', { tier: node.tier })}
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-mono text-xs font-extrabold text-amber-300">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {node.starCost}
                          </span>
                        </div>

                        <h3 className="mt-1 font-display text-xs font-bold text-amber-100">
                          {nodeLoc.name}
                        </h3>
                        <p className="mt-0.5 text-[11px] leading-snug text-amber-100/75">
                          {nodeLoc.description}
                        </p>

                        <div className="mt-2.5">
                          {isUnlocked ? (
                            <div className="flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-900/40 text-xs font-bold text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('tech.unlocked')}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!canUnlock}
                              onClick={() => unlockTechNode(node.id)}
                              className={`flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-extrabold transition ${
                                canUnlock
                                  ? 'kb-btn-gold'
                                  : 'border border-stone-700 bg-stone-900/70 text-stone-400 cursor-not-allowed'
                              }`}
                            >
                              {!prereqMet ? (
                                <>
                                  <Lock className="h-3.5 w-3.5" />
                                  {t('tech.requiresPrev', { tier: node.tier - 1 })}
                                </>
                              ) : canUnlock ? (
                                <>{t('tech.unlock', { cost: node.starCost })}</>
                              ) : (
                                <>{t('tech.notEnoughStars', { cost: node.starCost })}</>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
