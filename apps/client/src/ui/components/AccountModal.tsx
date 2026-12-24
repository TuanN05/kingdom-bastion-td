import React, { useState } from 'react';
import { Crown, Loader2, LogIn, LogOut, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuthStore, useProfileStore } from '../../state';
import { haptics } from '../../platform';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({ open, onClose }) => {
  const user = useAuthStore((s) => s.user);
  const authLoading = useAuthStore((s) => s.authLoading);
  const authError = useAuthStore((s) => s.authError);
  const register = useAuthStore((s) => s.register);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);
  const clearError = useAuthStore((s) => s.clearError);
  const save = useProfileStore((s) => s.save);
  const { t } = useI18n();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const isGuest = user ? user.isGuest : save.profile.isGuest;
  const displayName = user?.username ?? save.profile.username;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();

    const trimmed = username.trim();
    if (trimmed.length < 3 || trimmed.length > 24) {
      setLocalError(t('account.errUsernameLength'));
      return;
    }
    if (password.length < 6) {
      setLocalError(t('account.errPasswordLength'));
      return;
    }

    haptics.impactLight();
    const ok =
      mode === 'register'
        ? await register(trimmed, password)
        : await login(trimmed, password);

    if (ok) {
      haptics.notifySuccess();
      setUsername('');
      setPassword('');
      onClose();
    } else {
      haptics.notifyError();
    }
  };

  const handleLogout = async () => {
    haptics.impactMedium();
    await logout();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="kb-panel animate-kb-pop relative w-full max-w-md max-h-[92vh] overflow-y-auto kb-scroll rounded-2xl p-5 text-amber-50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-amber-500/25 pb-3">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-amber-200">
              {t('account.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-stone-900/80 text-amber-200 hover:border-amber-400"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-amber-500/30 bg-black/35 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wider text-amber-300/70">
                {t('account.activeCommander')}
              </p>
              <p className="font-display text-base font-bold text-amber-100">{displayName}</p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isGuest
                  ? 'border-stone-500/50 bg-stone-800/80 text-stone-200'
                  : 'border-emerald-400/50 bg-emerald-950/70 text-emerald-300'
              }`}
            >
              {isGuest ? t('account.guestSession') : t('account.registeredBadge')}
            </span>
          </div>
          {isGuest && (
            <p className="mt-2 text-xs text-amber-200/75">{t('account.guestHint')}</p>
          )}
        </div>

        {!isGuest ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/35 p-3 text-sm text-emerald-200">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>{t('account.signedInNote')}</span>
            </div>
            <button
              type="button"
              disabled={authLoading}
              onClick={handleLogout}
              className="kb-btn-crimson flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              {authLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              {t('account.signOut')}
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-black/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setLocalError(null);
                  clearError();
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  mode === 'register'
                    ? 'kb-btn-gold'
                    : 'text-amber-200/75 hover:bg-white/5 hover:text-amber-100'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t('account.tabRegister')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  clearError();
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  mode === 'login'
                    ? 'kb-btn-gold'
                    : 'text-amber-200/75 hover:bg-white/5 hover:text-amber-100'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                {t('account.tabLogin')}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-amber-200/90">
                  {t('account.usernameLabel')}
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('account.usernamePlaceholder')}
                  autoComplete="username"
                  className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 text-sm text-amber-50 placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-amber-200/90">
                  {t('account.passwordLabel')}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('account.passwordPlaceholder')}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl border border-amber-500/35 bg-black/50 px-3.5 py-2.5 text-sm text-amber-50 placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {(localError || authError) && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                  {localError || authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="kb-btn-gold flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide disabled:opacity-60"
              >
                {authLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : mode === 'register' ? (
                  <UserPlus className="h-4 w-4" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {mode === 'register' ? t('account.submitRegister') : t('account.submitLogin')}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
