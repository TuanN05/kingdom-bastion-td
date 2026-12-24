import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Crown,
  Globe,
  Infinity as InfinityIcon,
  Settings,
  Sparkles,
  Swords,
  Trophy,
  User,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuthStore, useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { SyncBadge } from '../components';

interface TitleScreenProps {
  onPlayCampaign: () => void;
  onPlayEndless: () => void;
  onOpenTechTree: () => void;
  onOpenCodex: () => void;
  onOpenAchievements: () => void;
  onOpenLeaderboard: () => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
}

const TITLE_EMBERS: Array<{
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
}> = [
  { left: '7%', size: 4, duration: '7.4s', delay: '-1.2s', drift: '20px' },
  { left: '14%', size: 6, duration: '8.8s', delay: '-4.5s', drift: '-16px' },
  { left: '22%', size: 3, duration: '6.2s', delay: '-2.1s', drift: '26px' },
  { left: '31%', size: 5, duration: '9.1s', delay: '-6.0s', drift: '-22px' },
  { left: '39%', size: 4, duration: '6.8s', delay: '-0.8s', drift: '14px' },
  { left: '47%', size: 6, duration: '8.2s', delay: '-3.6s', drift: '-18px' },
  { left: '54%', size: 3, duration: '5.9s', delay: '-5.1s', drift: '24px' },
  { left: '62%', size: 5, duration: '7.9s', delay: '-1.7s', drift: '-20px' },
  { left: '70%', size: 4, duration: '6.5s', delay: '-4.2s', drift: '18px' },
  { left: '77%', size: 6, duration: '9.4s', delay: '-2.9s', drift: '-15px' },
  { left: '84%', size: 4, duration: '7.1s', delay: '-5.7s', drift: '22px' },
  { left: '91%', size: 5, duration: '8.4s', delay: '-0.5s', drift: '-24px' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onPlayCampaign,
  onPlayEndless,
  onOpenTechTree,
  onOpenCodex,
  onOpenAchievements,
  onOpenLeaderboard,
  onOpenSettings,
  onOpenAccount,
}) => {
  const [bgFailed, setBgFailed] = useState(false);
  const save = useProfileStore((s) => s.save);
  const availableStars = useProfileStore((s) => s.getAvailableStars());
  const user = useAuthStore((s) => s.user);
  const { lang, setLanguage, t, isVi } = useI18n();
  const displayName = user?.username ?? save.profile.username;

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#120e0a]">
      {/* Background Splash Art + Rich Medieval Gradient Fallback */}
      {!bgFailed ? (
        <img
          src="/assets/ui/title_bg.png"
          alt="Kingdom Bastion Citadel"
          onError={() => setBgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-90 scale-[1.01]"
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 28%, rgba(217,119,6,0.38) 0%, rgba(71,35,12,0.52) 38%, rgba(18,14,10,0.98) 78%)',
          }}
        />
      )}

      {/* Balanced Edge Vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(18,14,10,0.14) 0%, rgba(14,10,7,0.46) 62%, rgba(10,7,5,0.86) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(12,9,6,0.55) 0%, rgba(18,14,10,0.12) 40%, rgba(12,9,6,0.78) 100%)',
        }}
      />

      {/* Lightweight Pure-CSS Floating Golden Embers */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {TITLE_EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className="kb-ember"
            style={
              {
                left: ember.left,
                width: `${ember.size}px`,
                height: `${ember.size}px`,
                '--ember-duration': ember.duration,
                '--ember-delay': ember.delay,
                '--ember-drift': ember.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Top Account / Language / Sync Bar */}
      <header className="relative z-10 flex items-center justify-between gap-2 px-4 pt-3 safe-top safe-left safe-right">
        <button
          type="button"
          onClick={() => {
            haptics.impactLight();
            onOpenAccount();
          }}
          className="kb-hud-pill flex min-h-[42px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-amber-100 transition hover:border-amber-300"
        >
          <User className="h-4 w-4 text-amber-400" />
          <span className="max-w-[140px] truncate">{displayName}</span>
          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] text-amber-300">
            ★ {save.profile.totalStarsEarned}
          </span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="hidden sm:block">
            <SyncBadge onClick={onOpenSettings} />
          </div>

          {/* 1-Tap EN | VI Language Toggle Pill */}
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              setLanguage(lang === 'en' ? 'vi' : 'en');
            }}
            className="kb-hud-pill flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold text-amber-100 transition hover:border-amber-300"
            title="Switch Language / Đổi Ngôn Ngữ (EN / VI)"
            aria-label="Toggle language EN or VI"
          >
            <Globe className="h-4 w-4 text-amber-400 shrink-0" />
            <span className={lang === 'en' ? 'text-amber-300' : 'text-stone-400'}>EN</span>
            <span className="text-stone-500">|</span>
            <span className={lang === 'vi' ? 'text-amber-300' : 'text-stone-400'}>VI</span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenSettings();
            }}
            className="kb-hud-pill flex h-11 w-11 items-center justify-center rounded-xl text-amber-200 transition hover:border-amber-300"
            aria-label={t('title.settings')}
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Center Crest & Navigation */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-2 text-center">
        {/* Animated Medieval Logo */}
        <div className="animate-kb-float mb-4 sm:mb-6">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-gradient-to-b from-amber-500/35 to-stone-950/90 shadow-[0_0_24px_rgba(245,158,11,0.45)] sm:h-16 sm:w-16">
            <Crown className="h-7 w-7 text-amber-300 sm:h-9 sm:w-9" />
          </div>
          <h1 className="font-display text-3xl font-black uppercase tracking-wider text-amber-100 drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-5xl">
            <span className="bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-transparent">
              Kingdom Bastion
            </span>{' '}
            <span className="text-amber-400">TD</span>
          </h1>
          <p className="mt-1 hidden sm:block text-xs font-semibold uppercase tracking-[0.2em] text-amber-200/85">
            {t('title.subtitle')}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="w-full max-w-lg space-y-2.5 sm:space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                haptics.impactMedium();
                onPlayCampaign();
              }}
              className="kb-btn-gold flex min-h-[50px] items-center justify-center gap-2.5 rounded-2xl px-6 py-3 font-display text-sm font-black uppercase tracking-wider sm:text-base"
            >
              <Swords className="h-5 w-5" />
              {t('title.playCampaign')}
            </button>

            <button
              type="button"
              onClick={() => {
                haptics.impactMedium();
                onPlayEndless();
              }}
              className="kb-btn-crimson flex min-h-[50px] items-center justify-center gap-2.5 rounded-2xl px-6 py-3 font-display text-sm font-black uppercase tracking-wider sm:text-base"
            >
              <InfinityIcon className="h-5 w-5" />
              {t('title.endlessSiege')}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onOpenTechTree();
              }}
              className="kb-btn-stone relative flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold sm:text-sm"
            >
              <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate">{isVi ? 'Công Nghệ' : t('title.techTree')}</span>
              {availableStars > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-amber-200 bg-amber-500 px-1 font-mono text-[10px] font-black text-stone-950 shadow">
                  {availableStars}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onOpenCodex();
              }}
              className="kb-btn-stone flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold sm:text-sm"
            >
              <BookOpen className="h-4 w-4 text-sky-300 shrink-0" />
              <span className="truncate">{t('title.library')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onOpenAchievements();
              }}
              className="kb-btn-stone flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold sm:text-sm"
            >
              <Award className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate">{t('title.achievements')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onOpenLeaderboard();
              }}
              className="kb-btn-stone flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold sm:text-sm"
            >
              <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate">{t('title.ranks')}</span>
            </button>
          </div>
        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="relative z-10 flex items-center justify-between px-4 pb-2 text-[11px] text-amber-200/55 safe-bottom safe-left safe-right">
        <span>{isVi ? 'Chơi Ngoại Tuyến · PC & Android' : 'Offline-First · PC & Android'}</span>
        <span>v1.0.0 · {t('title.version')}</span>
      </footer>
    </div>
  );
};
