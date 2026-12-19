import React, { useState } from 'react';
import {
  Cloud,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuthStore, useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { SyncBadge } from './SyncBadge';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAccount: () => void;
  onQuitBattle?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  onOpenAccount,
  onQuitBattle,
}) => {
  const save = useProfileStore((s) => s.save);
  const updateAudioSettings = useProfileStore((s) => s.updateAudioSettings);
  const updateGameplaySettings = useProfileStore((s) => s.updateGameplaySettings);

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
    setSyncMessage(
      ok
        ? 'Cloud save synchronized successfully.'
        : 'Saved locally. Will auto-sync when online.',
    );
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
              Bastion Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/35 bg-stone-900/80 text-amber-200 hover:border-amber-400"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Audio Section */}
          <section className="rounded-xl border border-amber-500/25 bg-black/30 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                {audio.muted ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-amber-400" />
                )}
                Audio Controls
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
                {audio.muted ? 'Muted' : 'Sound On'}
              </button>
            </div>

            <div className="space-y-2.5">
              {[
                { label: 'Master Volume', key: 'masterVolume' as const, value: audio.masterVolume },
                { label: 'Music (BGM)', key: 'bgmVolume' as const, value: audio.bgmVolume },
                { label: 'Sound FX', key: 'sfxVolume' as const, value: audio.sfxVolume },
              ].map((slider) => (
                <div key={slider.key} className="flex items-center gap-3">
                  <span className="w-28 text-xs font-medium text-amber-100/85">{slider.label}</span>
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
              Battlefield Preferences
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
                <span className="font-medium text-amber-100">Damage Numbers</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    gameplay.showDamageNumbers
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-stone-700 text-stone-400'
                  }`}
                >
                  {gameplay.showDamageNumbers ? 'ON' : 'OFF'}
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
                  Haptic Feedback
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    gameplay.hapticsEnabled
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-stone-700 text-stone-400'
                  }`}
                >
                  {gameplay.hapticsEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </section>

          {/* Cloud & Account Section */}
          <section className="rounded-xl border border-amber-500/25 bg-black/30 p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
                <Cloud className="h-4 w-4 text-amber-400" />
                Account & Cloud Save
              </div>
              <SyncBadge />
            </div>

            <div className="mb-3 flex items-center justify-between rounded-xl bg-black/35 px-3 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-amber-400" />
                <div>
                  <p className="font-bold text-amber-100">{displayName}</p>
                  <p className="text-[11px] text-amber-200/65">
                    {isGuest ? 'Guest · Local + Auto Cloud' : 'Registered Royal Account'}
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
                {isGuest ? 'Login / Register' : 'Manage'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-stone-400">
                {lastSyncedAt
                  ? `Last synced: ${new Date(lastSyncedAt).toLocaleTimeString()}`
                  : 'All progress is safely stored locally on this device.'}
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
                Force Cloud Sync
              </button>
            </div>

            {syncMessage && (
              <p className="mt-2 text-xs text-amber-300">{syncMessage}</p>
            )}
          </section>

          {onQuitBattle && (
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="kb-btn-stone flex-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold"
              >
                Resume Battle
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
                Retreat to Map
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
