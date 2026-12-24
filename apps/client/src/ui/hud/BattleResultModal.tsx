import React from 'react';
import {
  ArrowRight,
  Award,
  Coins,
  Heart,
  Loader2,
  Map,
  RotateCcw,
  Skull,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import type {
  BattleEndedEvent,
  MapId,
  SubmitRunResponseDTO,
} from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { haptics } from '../../platform';
import { StarRating, SyncBadge } from '../components';

interface BattleResultModalProps {
  result: BattleEndedEvent;
  mapName: string;
  isEndless: boolean;
  regionCleared?: boolean;
  regionName?: string;
  nextMapId: MapId | null;
  submittingRun: boolean;
  submitResult: SubmitRunResponseDTO | null;
  runQueuedOffline: boolean;
  onReplay: () => void;
  onNextStage: (nextMapId: MapId) => void;
  onOpenTechTree: () => void;
  onBackToMap: () => void;
}

export const BattleResultModal: React.FC<BattleResultModalProps> = ({
  result,
  mapName,
  isEndless,
  regionCleared = false,
  regionName,
  nextMapId,
  submittingRun,
  submitResult,
  runQueuedOffline,
  onReplay,
  onNextStage,
  onOpenTechTree,
  onBackToMap,
}) => {
  const { t } = useI18n();
  const mins = Math.floor(result.durationSeconds / 60);
  const secs = Math.floor(result.durationSeconds % 60);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="kb-panel animate-kb-pop w-full max-w-md max-h-[94vh] overflow-y-auto kb-scroll rounded-2xl p-5 text-center text-amber-50">
        {/* Banner Header */}
        <div className="mb-3">
          <div
            className={`font-display text-2xl font-black uppercase tracking-wider sm:text-3xl ${
              result.victory
                ? 'bg-gradient-to-b from-amber-200 via-amber-400 to-orange-500 bg-clip-text text-transparent'
                : 'text-red-400'
            }`}
          >
            {result.victory
              ? t('result.victory')
              : isEndless
                ? t('result.siegeEnded')
                : t('result.defeat')}
          </div>
          <p className="mt-0.5 text-xs font-semibold uppercase tracking-widest text-amber-200/75">
            {mapName}
          </p>
          {regionCleared && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-300/75 bg-emerald-950/75 px-3 py-1 text-xs font-black uppercase tracking-wider text-emerald-200 shadow-lg">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>
                {t('atlas.regionComplete')}
                {regionName ? ` · ${regionName}` : ''}
              </span>
            </div>
          )}
        </div>

        {!isEndless && (
          <div className="my-3 flex justify-center">
            <StarRating stars={result.stars} size="lg" animated />
          </div>
        )}

        {/* Stats Grid */}
        <div className="my-4 grid grid-cols-2 gap-2 text-left sm:grid-cols-3">
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Trophy className="h-3 w-3 text-amber-400" />
              {t('result.score')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-200">
              {result.score.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Swords className="h-3 w-3 text-sky-400" />
              {t('result.waves')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-sky-200">
              {result.wavesCleared}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Heart className="h-3 w-3 text-rose-400" />
              {t('result.livesLeft')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-rose-200">
              {result.livesRemaining}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Skull className="h-3 w-3 text-red-400" />
              {t('result.slain')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-100">
              {result.enemiesDefeated}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Coins className="h-3 w-3 text-amber-400" />
              {t('result.goldEarned')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-300">
              {result.goldEarned}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/35 p-2.5">
            <div className="flex items-center gap-1 text-[10px] text-amber-200/65">
              <Award className="h-3 w-3 text-emerald-400" />
              {t('result.duration')}
            </div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-200">
              {mins}:{secs.toString().padStart(2, '0')}
            </div>
          </div>
        </div>

        {/* Cloud / Leaderboard Sync Row */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-black/30 px-3 py-2 text-xs">
          <SyncBadge compact />
          {submittingRun ? (
            <span className="flex items-center gap-1.5 text-amber-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('result.recordingScore')}
            </span>
          ) : submitResult?.accepted ? (
            <span className="font-bold text-emerald-300">
              {submitResult.rank
                ? t('result.rankAchieved', { rank: submitResult.rank })
                : t('result.scoreRecorded')}
            </span>
          ) : runQueuedOffline ? (
            <span className="text-amber-300/90">{t('result.queuedOffline')}</span>
          ) : (
            <span className="text-stone-400">{t('result.savedLocally')}</span>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          {result.victory && nextMapId ? (
            <button
              type="button"
              onClick={() => {
                haptics.impactMedium();
                onNextStage(nextMapId);
              }}
              className="kb-btn-gold col-span-2 flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide"
            >
              {t('result.nextStage')}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onReplay();
            }}
            className={`${
              result.victory && nextMapId ? 'kb-btn-stone' : 'kb-btn-gold'
            } flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold uppercase`}
          >
            <RotateCcw className="h-4 w-4" />
            {t('result.replay')}
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenTechTree();
            }}
            className="kb-btn-stone flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold uppercase text-amber-200"
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            {t('result.techTree')}
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onBackToMap();
            }}
            className="kb-btn-stone col-span-2 flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold uppercase text-amber-100/90"
          >
            <Map className="h-4 w-4 text-amber-400" />
            {t('result.worldMap')}
          </button>
        </div>
      </div>
    </div>
  );
};
