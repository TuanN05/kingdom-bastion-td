import React, { useState } from 'react';
import {
  BookOpen,
  Cloud,
  Globe,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuthStore, useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { SyncBadge } from './SyncBadge';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAccount: () => void;
  onOpenLibrary?: () => void;
  onQuitBattle?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  onOpenAccount,
  onOpenLibrary,
  onQuitBattle,
}) => {
  const save = useProfileStore((s) => s.save);
  const updateAudioSettings = useProfileStore((s) => s.updateAudioSettings);
  const updateGameplaySettings = useProfileStore((s) => s.updateGameplaySettings);
  const { lang, setLanguage, t } = useI18n();

  const user = useAuthStore((s) => s.user);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const forceSync = useAuthStore((s) => s.forceSync);

  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  if (!open) return null;

  const { audio, gameplay } = save.profile;
  const displayName = user?.username ?? save.profile.username;
  const isGuest = user ? user.isGuest : save.profile.isGuest;

  const handleForceSync = async () => {
    haptics.impactLight();
    setSyncMessage(null);
    const ok = await forceSync();
    setSyncMessage(ok ? t('settings.syncSuccess') : t('settings.syncOffline'));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="kb-panel animate-kb-pop relative w-full max-w-lg max-h-[92vh] overflow-y-auto kb-scroll rounded-2xl p-4 sm:p-5 text-amber-50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-amber-500/25 pb-3">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-amber-200">
              {t('settings.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/35 bg-stone-900/80 text-amber-200 hover:border-amber-400"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Language / Ngôn ngữ Selector */}
          <section className="rounded-xl border border-amber-500/30 bg-black/35 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                <Globe className="h-4 w-4 text-amber-400" />
                <span>{t('settings.language')} / Ngôn ngữ</span>
              </div>
              <span className="text-[11px] text-amber-200/65">{t('settings.languageDesc')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  setLanguage('en');
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
                  lang === 'en'
                    ? 'kb-btn-gold'
                    : 'kb-btn-stone text-amber-100/85'
                }`}
              >
                <span>🇬🇧</span>
                <span>{t('settings.lang.en')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  setLanguage('vi');
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
                  lang === 'vi'
                    ? 'kb-btn-gold'
                    : 'kb-btn-stone text-amber-100/85'
                }`}
              >
                <span>🇻🇳</span>
                <span>{t('settings.lang.vi')}</span>
              </button>
            </div>
          </section>

          {/* Audio Section */}
          <section className="rounded-xl border border-amber-500/25 bg-black/30 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                {audio.muted ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-amber-400" />
                )}
                {t('settings.audioTitle')}
              </div>
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  updateAudioSettings({ muted: !audio.muted });
                }}
                className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold transition ${
                  audio.muted
                    ? 'border-red-400/60 bg-red-950/70 text-red-200'
                    : 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200'
                }`}
              >
                {audio.muted ? t('settings.muted') : t('settings.soundOn')}
              </button>
            </div>

            <div className="space-y-2.5">
              {[
                { label: t('settings.masterVolume'), key: 'masterVolume' as const, value: audio.masterVolume },
                { label: t('settings.bgmVolume'), key: 'bgmVolume' as const, value: audio.bgmVolume },
                { label: t('settings.sfxVolume'), key: 'sfxVolume' as const, value: audio.sfxVolume },
              ].map((slider) => (
                <div key={slider.key} className="flex items-center gap-3">
                  <span className="w-32 text-xs font-medium text-amber-100/85">{slider.label}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(slider.value * 100)}
                    onChange={(e) =>
                      updateAudioSettings({
                        [slider.key]: Number(e.target.value) / 100,
                        muted: false,
                      })
                    }
                    className="h-2 flex-1 cursor-pointer accent-amber-400"
                  />
                  <span className="w-10 text-right font-mono text-xs text-amber-300">
                    {Math.round(slider.value * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Gameplay Section */}
          <section className="rounded-xl border border-amber-500/25 bg-black/30 p-3.5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-400" />
              {t('settings.battlefieldPrefs')}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  updateGameplaySettings({ showDamageNumbers: !gameplay.showDamageNumbers });
                }}
                className="flex min-h-[44px] items-center justify-between rounded-xl border border-amber-500/25 bg-stone-900/70 px-3 py-2 text-xs"
              >
                <span className="font-medium text-amber-100">{t('settings.damageNumbers')}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    gameplay.showDamageNumbers
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-stone-700 text-stone-400'
                  }`}
                >
                  {gameplay.showDamageNumbers ? t('common.on') : t('common.off')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  updateGameplaySettings({ hapticsEnabled: !gameplay.hapticsEnabled });
                }}
                className="flex min-h-[44px] items-center justify-between rounded-xl border border-amber-500/25 bg-stone-900/70 px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-1.5 font-medium text-amber-100">
                  <Smartphone className="h-3.5 w-3.5 text-amber-400" />
                  {t('settings.haptics')}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    gameplay.hapticsEnabled
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-stone-700 text-stone-400'
                  }`}
                >
                  {gameplay.hapticsEnabled ? t('common.on') : t('common.off')}
                </span>
              </button>
            </div>
          </section>

          {/* Cloud & Account Section */}
          <section className="rounded-xl border border-amber-500/25 bg-black/30 p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                <Cloud className="h-4 w-4 text-amber-400" />
                {t('settings.cloudAccount')}
              </div>
              <SyncBadge />
            </div>

            <div className="mb-3 flex items-center justify-between rounded-xl bg-black/35 px-3 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-amber-400" />
                <div>
                  <p className="font-bold text-amber-100">{displayName}</p>
                  <p className="text-[11px] text-amber-200/65">
                    {isGuest ? t('settings.guestAccount') : t('settings.registeredAccount')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  onClose();
                  onOpenAccount();
                }}
                className="kb-btn-stone min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold"
              >
                {t('settings.manageAccount')}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-stone-400">
                {lastSyncedAt
                  ? t('settings.lastSynced', { time: new Date(lastSyncedAt).toLocaleTimeString() })
                  : t('settings.syncOffline')}
              </div>
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={handleForceSync}
                className="kb-btn-gold flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                {t('settings.forceSync')}
              </button>
            </div>

            {syncMessage && <p className="mt-2 text-xs text-amber-300">{syncMessage}</p>}
          </section>

          {onOpenLibrary && (
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onClose();
                onOpenLibrary();
              }}
              className="kb-btn-stone flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-amber-100"
            >
              <BookOpen className="h-4 w-4 text-sky-300" />
              {t('settings.openLibrary')}
            </button>
          )}

          {onQuitBattle && (
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="kb-btn-stone flex-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold"
              >
                {t('settings.resume')}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.impactMedium();
                  onClose();
                  onQuitBattle();
                }}
                className="kb-btn-crimson flex-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold"
              >
                {t('settings.quitBattle')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
