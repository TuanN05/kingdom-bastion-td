import React, { useEffect } from 'react';
import { Award, Star, X } from 'lucide-react';
import { ACHIEVEMENTS } from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { useProfileStore } from '../../state';

export const AchievementToast: React.FC = () => {
  const queue = useProfileStore((s) => s.achievementToastQueue);
  const dismiss = useProfileStore((s) => s.dismissAchievementToast);
  const { t, getAchievementText } = useI18n();

  const currentId = queue[0] ?? null;

  useEffect(() => {
    if (!currentId) return;
    const timer = window.setTimeout(() => {
      dismiss();
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [currentId, dismiss]);

  if (!currentId) return null;
  const def = ACHIEVEMENTS[currentId];
  if (!def) return null;
  const localized = getAchievementText(currentId);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3 safe-top"
      role="status"
      aria-live="polite"
    >
      <div
        onClick={dismiss}
        className="pointer-events-auto kb-panel animate-kb-pop flex max-w-md cursor-pointer items-center gap-3 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-950/95 via-stone-900/95 to-amber-950/95 px-4 py-2.5 text-amber-50 shadow-[0_0_28px_rgba(251,191,36,0.45)]"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/80 bg-amber-500/25">
          <Award className="h-6 w-6 text-amber-300" />
        </div>
        <div className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              {t('toast.achievementUnlocked')}
            </span>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/25 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-200">
              +{def.starReward}
              <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
            </span>
          </div>
          <div className="truncate font-display text-sm font-bold text-amber-100">
            {localized.name}
          </div>
          <p className="truncate text-[11px] text-amber-200/80">{localized.description}</p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            dismiss();
          }}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/40 text-amber-200 hover:text-white"
          aria-label={t('common.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
