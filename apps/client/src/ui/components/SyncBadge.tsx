import React from 'react';
import { Cloud, CloudOff, Loader2, UploadCloud } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuthStore } from '../../state';

interface SyncBadgeProps {
  compact?: boolean;
  onClick?: () => void;
}

export const SyncBadge: React.FC<SyncBadgeProps> = ({ compact = false, onClick }) => {
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const pendingCount = useAuthStore((s) => s.pendingCount);
  const { t, isVi } = useI18n();

  const config = (() => {
    switch (syncStatus) {
      case 'synced':
        return {
          label: compact ? t('sync.synced') : `${t('sync.online')} · ${t('sync.synced')}`,
          icon: <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
          pillClass: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
        };
      case 'syncing':
        return {
          label: t('sync.syncing'),
          icon: <Loader2 className="w-3.5 h-3.5 text-amber-300 animate-spin shrink-0" />,
          pillClass: 'border-amber-400/50 bg-amber-950/60 text-amber-200',
        };
      case 'pending':
        return {
          label: t('sync.pending', { count: pendingCount }),
          icon: <UploadCloud className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
          pillClass: 'border-amber-500/50 bg-amber-950/70 text-amber-200',
        };
      default:
        return {
          label: compact ? (isVi ? 'Ngoại Tuyến' : 'Offline') : t('sync.offline'),
          icon: <CloudOff className="w-3.5 h-3.5 text-stone-400 shrink-0" />,
          pillClass: 'border-stone-500/50 bg-stone-900/80 text-stone-300',
        };
    }
  })();

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition hover:brightness-110 ${config.pillClass}`}
      title={t('settings.cloudAccount')}
    >
      {config.icon}
      <span className="whitespace-nowrap">{config.label}</span>
    </Tag>
  );
};
