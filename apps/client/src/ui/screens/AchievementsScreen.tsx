import React from 'react';
import { ArrowLeft, Award, CheckCircle2, Lock, Star } from 'lucide-react';
import { ACHIEVEMENT_LIST } from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';

interface AchievementsScreenProps {
  onBack: () => void;
}

export const AchievementsScreen: React.FC<AchievementsScreenProps> = ({ onBack }) => {
  const unlocked = useProfileStore((s) => s.save.profile.unlockedAchievements ?? []);
  const { t, getAchievementText } = useI18n();
  const unlockedCount = unlocked.length;
  const totalCount = ACHIEVEMENT_LIST.length;
  const progressPct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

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
            <h1 className="flex items-center gap-2 font-display text-base font-black uppercase tracking-wider text-amber-200 sm:text-xl">
              <Award className="h-5 w-5 text-amber-400" />
              {t('achievements.title')}
            </h1>
            <p className="hidden sm:block text-[11px] text-amber-200/70">
              {t('achievements.subtitle')}
            </p>
          </div>
        </div>

        <div className="kb-hud-pill flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-xs font-bold">
          <span className="font-mono text-amber-200">
            {t('achievements.progress', { unlocked: unlockedCount, total: totalCount })}
          </span>
          <div className="h-2 w-20 overflow-hidden rounded-full bg-stone-900">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto kb-scroll p-3 safe-bottom safe-left safe-right sm:p-4">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACHIEVEMENT_LIST.map((ach) => {
            const loc = getAchievementText(ach.id);
            const isUnlocked = unlocked.includes(ach.id);
            return (
              <article
                key={ach.id}
                className={`kb-panel flex items-start gap-3 rounded-2xl p-3.5 transition ${
                  isUnlocked
                    ? 'border-amber-300/75 bg-gradient-to-br from-amber-950/55 via-stone-900/90 to-stone-950/95 shadow-[0_0_20px_rgba(251,191,36,0.18)]'
                    : 'border-stone-700/60 opacity-75'
                }`}
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 ${
                    isUnlocked
                      ? 'border-amber-300 bg-amber-500/25 text-amber-300'
                      : 'border-stone-700 bg-black/45 text-stone-500'
                  }`}
                >
                  {isUnlocked ? (
                    <Award className="h-6 w-6" />
                  ) : (
                    <Lock className="h-5 w-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2
                      className={`font-display text-sm font-bold leading-snug ${
                        isUnlocked ? 'text-amber-100' : 'text-stone-300'
                      }`}
                    >
                      {loc.name}
                    </h2>
                    <span
                      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                        isUnlocked
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {isUnlocked ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          {t('achievements.completed')}
                        </>
                      ) : (
                        <>
                          +{ach.starReward}
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-snug text-amber-100/75">
                    {loc.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
};
