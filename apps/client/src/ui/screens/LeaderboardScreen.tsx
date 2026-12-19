import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CloudOff,
  Loader2,
  Medal,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import {
  HEROES,
  MAP_LIST,
  MAPS,
  type LeaderboardEntryDTO,
  type MapId,
} from '@kingdom-bastion/shared';
import { apiClient, haptics } from '../../platform';
import { useAuthStore, useProfileStore } from '../../state';
import { StarRating, SyncBadge } from '../components';

interface LeaderboardScreenProps {
  initialMapId?: MapId;
  onBack: () => void;
}

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  initialMapId = 'map_01',
  onBack,
}) => {
  const [selectedMapId, setSelectedMapId] = useState<MapId>(initialMapId);
  const [entries, setEntries] = useState<LeaderboardEntryDTO[]>([]);
  const [playerEntry, setPlayerEntry] = useState<LeaderboardEntryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineFallback, setOfflineFallback] = useState(false);

  const save = useProfileStore((s) => s.save);
  const user = useAuthStore((s) => s.user);

  const loadLeaderboard = useCallback(async (mapId: MapId) => {
    setLoading(true);
    setOfflineFallback(false);
    try {
      const res = await apiClient.getLeaderboard(mapId);
      setEntries(res.entries);
      setPlayerEntry(res.playerEntry);
    } catch {
      setEntries([]);
      setPlayerEntry(null);
      setOfflineFallback(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(selectedMapId);
  }, [selectedMapId, loadLeaderboard]);

  const localBest = save.profile.mapProgress[selectedMapId];
  const currentMap = MAPS[selectedMapId];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#130f0a] to-[#0d0a07] text-amber-50">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-black/50 px-3 py-2 safe-top safe-left safe-right sm:px-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onBack();
            }}
            className="kb-btn-stone flex h-10 w-10 items-center justify-center rounded-xl"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-base font-black uppercase tracking-wider text-amber-200 sm:text-xl">
              Hall of Champions
            </h1>
            <p className="hidden sm:block text-[11px] text-amber-200/70">
              Verified top commanders across all campaign battlefields and Eternal Siege
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <SyncBadge compact />
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              void loadLeaderboard(selectedMapId);
            }}
            className="kb-btn-stone flex h-10 w-10 items-center justify-center rounded-xl"
            aria-label="Refresh leaderboard"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Map Tabs */}
      <nav className="shrink-0 overflow-x-auto border-b border-amber-500/20 bg-black/30 px-3 py-2 safe-left safe-right">
        <div className="mx-auto flex max-w-5xl items-center gap-1.5">
          {MAP_LIST.map((map) => {
            const active = selectedMapId === map.id;
            return (
              <button
                key={map.id}
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  setSelectedMapId(map.id);
                }}
                className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'kb-btn-gold'
                    : 'border border-amber-500/25 bg-stone-900/75 text-amber-200/80 hover:border-amber-400/60'
                }`}
              >
                {map.isEndless ? '∞ Eternal Siege' : `${map.order}. ${map.name}`}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Leaderboard Body */}
      <main className="min-h-0 flex-1 overflow-y-auto kb-scroll p-3 safe-bottom safe-left safe-right sm:p-4">
        <div className="mx-auto max-w-4xl space-y-3">
          {/* Player Personal Best Strip */}
          <div className="kb-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Trophy className="h-5 w-5 text-amber-400" />
              <div>
                <div className="font-bold text-amber-100">
                  Your Local Best on {currentMap.name}
                </div>
                <div className="text-[11px] text-amber-200/70">
                  {playerEntry ? `Global Rank #${playerEntry.rank}` : 'Play to climb the global ranks'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 font-mono">
              <div className="text-right">
                <div className="text-[10px] text-amber-200/60">Best Wave</div>
                <div className="font-bold text-sky-200">W{localBest?.bestWave ?? 0}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-amber-200/60">Best Score</div>
                <div className="font-bold text-amber-300">
                  {(localBest?.bestScore ?? 0).toLocaleString()}
                </div>
              </div>
              {!currentMap.isEndless && (
                <StarRating stars={localBest?.bestStars ?? 0} size="sm" />
              )}
            </div>
          </div>

          {loading ? (
            <div className="kb-panel flex flex-col items-center justify-center rounded-2xl py-14 text-amber-200/80">
              <Loader2 className="mb-2 h-7 w-7 animate-spin text-amber-400" />
              <span className="text-sm font-medium">Loading rankings...</span>
            </div>
          ) : offlineFallback ? (
            <div className="kb-panel flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
              <CloudOff className="mb-3 h-10 w-10 text-stone-400" />
              <h2 className="font-display text-base font-bold text-amber-200">
                Offline Mode — Global Ranks Unavailable
              </h2>
              <p className="mt-1 max-w-md text-xs text-amber-100/70">
                The Royal Leaderboard server could not be reached right now. Your battle runs are saved locally and queued to submit automatically when you reconnect!
              </p>
              <button
                type="button"
                onClick={() => void loadLeaderboard(selectedMapId)}
                className="kb-btn-gold mt-4 min-h-[42px] rounded-xl px-5 py-2 text-xs font-extrabold uppercase"
              >
                Retry Connection
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="kb-panel flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
              <Medal className="mb-2 h-9 w-9 text-amber-400/80" />
              <h2 className="font-display text-base font-bold text-amber-200">
                No Recorded Runs Yet
              </h2>
              <p className="mt-1 text-xs text-amber-100/70">
                Be the first commander to claim #1 on {currentMap.name}!
              </p>
            </div>
          ) : (
            <div className="kb-panel overflow-hidden rounded-2xl">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-amber-500/25 bg-black/40 text-[11px] uppercase tracking-wider text-amber-300/80">
                    <th className="px-3 py-2.5 w-14">Rank</th>
                    <th className="px-3 py-2.5">Commander</th>
                    <th className="hidden sm:table-cell px-3 py-2.5">Hero</th>
                    <th className="px-3 py-2.5 text-center">
                      {currentMap.isEndless ? 'Waves' : 'Stars'}
                    </th>
                    <th className="px-3 py-2.5 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-500/15">
                  {entries.map((entry, idx) => {
                    const rank = entry.rank || idx + 1;
                    const isSelf = user && entry.userId === user.id;
                    const heroName = HEROES[entry.heroId]?.name ?? entry.heroId;

                    return (
                      <tr
                        key={`${entry.userId}-${rank}`}
                        className={isSelf ? 'bg-amber-500/15' : 'hover:bg-white/5'}
                      >
                        <td className="px-3 py-2.5 font-mono font-extrabold">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs ${
                              rank === 1
                                ? 'bg-amber-400 text-stone-950'
                                : rank === 2
                                  ? 'bg-stone-300 text-stone-950'
                                  : rank === 3
                                    ? 'bg-orange-600 text-amber-50'
                                    : 'text-amber-200/80'
                            }`}
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-bold text-amber-100">
                          {entry.username}
                          {isSelf && (
                            <span className="ml-1.5 rounded bg-amber-400/25 px-1.5 py-0.5 text-[10px] text-amber-300">
                              You
                            </span>
                          )}
                        </td>
                        <td className="hidden sm:table-cell px-3 py-2.5 text-xs text-amber-200/75">
                          {heroName}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {currentMap.isEndless ? (
                            <span className="font-mono font-bold text-sky-300">
                              W{entry.wavesCleared}
                            </span>
                          ) : (
                            <StarRating stars={entry.stars} size="sm" />
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-extrabold text-amber-300">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
