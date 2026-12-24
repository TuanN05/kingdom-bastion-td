import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Flame,
  Heart,
  Infinity as InfinityIcon,
  Lock,
  Play,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  ACHIEVEMENT_LIST,
  BASE_TOWER_IDS,
  CAMPAIGN_MAPS,
  HERO_LIST,
  HEROES,
  isHeroUnlocked,
  MAP_ENDLESS,
  MAPS,
  type GameMode,
  type MapId,
} from '@kingdom-bastion/shared';
import { useI18n } from '../../i18n';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { AssetIcon, StarRating, SyncBadge } from '../components';

interface WorldMapScreenProps {
  initialMapId?: MapId;
  onStartBattle: (mapId: MapId, mode: GameMode) => void;
  onOpenTechTree: () => void;
  onOpenLeaderboard: (mapId: MapId) => void;
  onOpenCodex: () => void;
  onOpenAchievements: () => void;
  onBack: () => void;
}

const DEFAULT_MAP_POS: Record<MapId, { x: number; y: number }> = {
  map_01: { x: 16, y: 64 },
  map_02: { x: 33, y: 38 },
  map_03: { x: 52, y: 66 },
  map_04: { x: 71, y: 36 },
  map_05: { x: 86, y: 60 },
  endless: { x: 55, y: 22 },
};

export const WorldMapScreen: React.FC<WorldMapScreenProps> = ({
  initialMapId,
  onStartBattle,
  onOpenTechTree,
  onOpenLeaderboard,
  onOpenCodex,
  onOpenAchievements,
  onBack,
}) => {
  const save = useProfileStore((s) => s.save);
  const difficulty = useProfileStore((s) => s.selectedDifficulty);
  const selectedMode = useProfileStore((s) => s.selectedGameMode);
  const selectHero = useProfileStore((s) => s.selectHero);
  const setDifficulty = useProfileStore((s) => s.setDifficulty);
  const setGameMode = useProfileStore((s) => s.setGameMode);
  const availableStars = useProfileStore((s) => s.getAvailableStars());
  const { t, isVi, getMapText, getHeroText } = useI18n();

  const [mapBgFailed, setMapBgFailed] = useState(false);

  const allMaps = useMemo(() => [...CAMPAIGN_MAPS, MAP_ENDLESS], []);

  const defaultSelected = useMemo<MapId>(() => {
    if (initialMapId && MAPS[initialMapId]) return initialMapId;
    const highestUnlocked = [...CAMPAIGN_MAPS]
      .reverse()
      .find((m) => save.profile.mapProgress[m.id]?.unlocked);
    return highestUnlocked?.id ?? 'map_01';
  }, [initialMapId, save.profile.mapProgress]);

  const [selectedMapId, setSelectedMapId] = useState<MapId>(defaultSelected);

  const selectedMap = MAPS[selectedMapId];
  const selectedMapLoc = getMapText(selectedMapId);
  const selectedProgress = save.profile.mapProgress[selectedMapId];
  const isSelectedUnlocked =
    selectedMap.isEndless ||
    selectedMapId === 'map_01' ||
    Boolean(selectedProgress?.unlocked);

  const challengeUnlocked = !selectedMap.isEndless && (selectedProgress?.bestStars ?? 0) >= 3;
  const effectiveMode: GameMode =
    selectedMap.isEndless || !challengeUnlocked ? 'campaign' : selectedMode;

  const totalStars = save.profile.totalStarsEarned;
  const unlockedAchievementCount = (save.profile.unlockedAchievements ?? []).length;

  const selectedHeroId = save.profile.selectedHeroId;
  const heroDef = HEROES[selectedHeroId];
  const heroLoc = getHeroText(selectedHeroId);
  const heroProg = save.profile.heroProgress[selectedHeroId];
  const heroLevel = Math.min(10, Math.max(1, heroProg?.level ?? 1));
  const heroLevelStats = heroDef.levels[heroLevel - 1] ?? heroDef.levels[0];

  const getPinPos = (mapId: MapId) => MAPS[mapId]?.worldMapPos ?? DEFAULT_MAP_POS[mapId];

  const campaignPathD = useMemo(() => {
    const pts = CAMPAIGN_MAPS.map((m) => m.worldMapPos ?? DEFAULT_MAP_POS[m.id]);
    if (pts.length === 0) return '';
    return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#14100b] to-[#0f0b08] text-amber-50">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-black/50 px-3 py-1.5 safe-top safe-left safe-right sm:px-4 sm:py-2">
        <div className="flex items-center gap-2">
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
            <h1 className="font-display text-sm font-black uppercase tracking-wider text-amber-200 sm:text-lg">
              {t('worldMap.title')}
            </h1>
            <p className="hidden lg:block text-[11px] text-amber-200/70">
              {t('worldMap.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenCodex();
            }}
            className="kb-btn-stone flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-100"
            title={t('codex.title')}
          >
            <BookOpen className="h-4 w-4 text-sky-300" />
            <span className="hidden sm:inline">{t('worldMap.codexBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenAchievements();
            }}
            className="kb-btn-stone flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-100"
            title={t('achievements.title')}
          >
            <Award className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">{t('worldMap.achievementsBtn')}</span>
            <span className="rounded bg-amber-500/20 px-1 font-mono text-[10px] text-amber-300">
              {unlockedAchievementCount}/{ACHIEVEMENT_LIST.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenTechTree();
            }}
            className="kb-btn-stone relative flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-200"
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">{t('worldMap.techTreeBtn')}</span>
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              ★ {availableStars}
            </span>
          </button>

          <div className="hidden md:block">
            <SyncBadge compact />
          </div>
        </div>
      </header>

      {/* Main Split Body */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto kb-scroll p-2.5 safe-bottom safe-left safe-right md:grid-cols-12 md:overflow-hidden sm:p-3.5">
        {/* Left: Full-Bleed Illustrated Continent Map */}
        <section className="md:col-span-7 flex min-h-[250px] flex-col">
          <div className="relative h-full min-h-[250px] w-full flex-1 overflow-hidden rounded-2xl border-2 border-amber-500/45 bg-[#1b1610] shadow-2xl">
            {!mapBgFailed ? (
              <img
                src="/assets/ui/world_map_bg.png"
                alt={t('worldMap.title')}
                onError={() => setMapBgFailed(true)}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 40% 50%, rgba(120,86,44,0.45), rgba(22,18,13,0.96))',
                }}
              />
            )}

            <div
              className="pointer-events-none absolute inset-0"
              style={{ boxShadow: 'inset 0 0 42px rgba(10,7,4,0.75)' }}
            />

            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <path
                d={campaignPathD}
                fill="none"
                stroke="rgba(18, 12, 6, 0.72)"
                strokeWidth="1.5"
                strokeDasharray="2.4 2"
                strokeLinecap="round"
              />
              <path
                d={campaignPathD}
                fill="none"
                stroke="rgba(253, 224, 71, 0.85)"
                strokeWidth="0.75"
                strokeDasharray="2.4 2"
                strokeLinecap="round"
              />
            </svg>

            {allMaps.map((map) => {
              const pos = getPinPos(map.id);
              const mapLoc = getMapText(map.id);
              const prog = save.profile.mapProgress[map.id];
              const unlocked = map.isEndless || map.id === 'map_01' || Boolean(prog?.unlocked);
              const isSelected = selectedMapId === map.id;

              return (
                <button
                  key={map.id}
                  type="button"
                  onClick={() => {
                    haptics.impactLight();
                    setSelectedMapId(map.id);
                    if (map.isEndless) {
                      setGameMode('campaign');
                    }
                  }}
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="group absolute z-10 flex flex-col items-center focus:outline-none"
                  aria-label={mapLoc.name}
                >
                  <div
                    className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-xl transition duration-150 sm:h-12 sm:w-12 ${
                      isSelected
                        ? 'scale-115 border-amber-200 bg-gradient-to-b from-amber-400 via-amber-600 to-orange-800 text-stone-950 ring-4 ring-amber-300/50'
                        : !unlocked
                          ? 'border-stone-600 bg-stone-900/90 text-stone-400'
                          : map.isEndless
                            ? 'border-red-300 bg-gradient-to-b from-red-600 to-red-950 text-amber-100 hover:scale-105'
                            : prog?.completed
                              ? 'border-emerald-300 bg-gradient-to-b from-emerald-600 to-emerald-950 text-amber-50 hover:scale-105'
                              : 'border-amber-300/90 bg-gradient-to-b from-stone-700 to-stone-950 text-amber-200 hover:scale-105'
                    }`}
                  >
                    {!unlocked ? (
                      <Lock className="h-4 w-4" />
                    ) : map.isEndless ? (
                      <InfinityIcon className="h-5 w-5" />
                    ) : (
                      <span className="font-display text-sm font-black sm:text-base">
                        {map.order}
                      </span>
                    )}

                    {(prog?.heroicCleared || prog?.ironCleared) && (
                      <div className="absolute -right-2 -top-1.5 flex gap-0.5">
                        {prog?.heroicCleared && (
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded-full border border-emerald-200 bg-emerald-600 text-[8px] font-black text-white shadow"
                            title={t('worldMap.mode.heroic')}
                          >
                            H
                          </span>
                        )}
                        {prog?.ironCleared && (
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded-full border border-sky-200 bg-sky-600 text-[8px] font-black text-white shadow"
                            title={t('worldMap.mode.iron')}
                          >
                            I
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`mt-1 flex flex-col items-center rounded-lg border px-1.5 py-0.5 text-center backdrop-blur-sm ${
                      isSelected
                        ? 'border-amber-300/80 bg-stone-950/92'
                        : 'border-amber-500/30 bg-stone-950/80'
                    }`}
                  >
                    <span className="whitespace-nowrap font-display text-[9px] font-bold leading-tight text-amber-100 sm:text-[10px]">
                      {mapLoc.name}
                    </span>
                    {map.isEndless ? (
                      <span className="font-mono text-[9px] font-bold text-red-300">
                        {isVi ? `Cao nhất Đ${prog?.bestWave ?? 0}` : `Best W${prog?.bestWave ?? 0}`}
                      </span>
                    ) : (
                      <div className="mt-0.5 flex items-center gap-0.5">
                        {[0, 1, 2].map((idx) => (
                          <Star
                            key={idx}
                            className={`h-2.5 w-2.5 ${
                              idx < (prog?.bestStars ?? 0)
                                ? 'fill-amber-400 text-amber-400'
                                : 'fill-stone-800 text-stone-600'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}

            <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-stone-950/85 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-sm">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              <span className="font-mono">
                {totalStars} {t('common.stars')}
              </span>
            </div>
          </div>
        </section>

        {/* Right: Stage Briefing, 3-Mode Selector & 3-Hero Selector */}
        <section className="md:col-span-5 flex min-h-0 flex-col gap-2.5 md:overflow-y-auto kb-scroll md:pr-0.5">
          <div className="kb-panel rounded-2xl p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate font-display text-base font-black text-amber-200 sm:text-lg">
                    {selectedMapLoc.name}
                  </h2>
                  {!selectedMap.isEndless && (
                    <StarRating stars={selectedProgress?.bestStars ?? 0} size="sm" />
                  )}
                </div>
                <p className="text-[11px] text-amber-200/75">{selectedMapLoc.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  onOpenLeaderboard(selectedMap.id);
                }}
                className="kb-btn-stone flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-bold text-amber-200"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                {t('title.ranks')}
              </button>
            </div>

            {!selectedMap.isEndless && (
              <div className="mt-2.5">
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/45 p-1">
                  {(
                    [
                      {
                        id: 'campaign' as const,
                        label: t('worldMap.mode.campaign'),
                        locked: false,
                        cleared: false,
                      },
                      {
                        id: 'heroic' as const,
                        label: t('worldMap.mode.heroic'),
                        locked: !challengeUnlocked,
                        cleared: Boolean(selectedProgress?.heroicCleared),
                      },
                      {
                        id: 'iron' as const,
                        label: t('worldMap.mode.iron'),
                        locked: !challengeUnlocked,
                        cleared: Boolean(selectedProgress?.ironCleared),
                      },
                    ] as const
                  ).map((m) => {
                    const active = effectiveMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={m.locked}
                        onClick={() => setGameMode(m.id)}
                        className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-extrabold transition ${
                          active
                            ? m.id === 'heroic'
                              ? 'kb-btn-emerald'
                              : m.id === 'iron'
                                ? 'border border-sky-300 bg-gradient-to-b from-sky-500 to-sky-700 text-white'
                                : 'kb-btn-gold'
                            : m.locked
                              ? 'cursor-not-allowed text-stone-500'
                              : 'text-amber-200/80 hover:bg-white/5 hover:text-amber-100'
                        }`}
                        title={m.locked ? t('worldMap.modeLockedHint') : m.label}
                      >
                        {m.locked && <Lock className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{m.label}</span>
                        {m.cleared && <Star className="h-3 w-3 fill-amber-300 text-amber-300" />}
                      </button>
                    );
                  })}
                </div>

                {effectiveMode !== 'campaign' ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-black/40 px-2.5 py-1.5 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-rose-300">
                        <Heart className="h-3 w-3 fill-rose-500 text-rose-400" />
                        {t('worldMap.oneLifeBadge')}
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-300">
                        {t('worldMap.bonusStarBadge')}
                      </span>
                    </div>
                    {effectiveMode === 'iron' && selectedMap.ironAllowedTowers && (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-sky-200">
                          {t('worldMap.allowedTowers')}:
                        </span>
                        {selectedMap.ironAllowedTowers.map((bt) => (
                          <AssetIcon
                            key={bt}
                            src={`/assets/towers/${BASE_TOWER_IDS[bt]}.png`}
                            alt={bt}
                            className="h-5 w-5 rounded bg-black/50 object-contain"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : !challengeUnlocked ? (
                  <p className="mt-1.5 text-[10px] text-amber-200/60">
                    {t('worldMap.modeLockedHint')} ({t('worldMap.bonusStarBadge')})
                  </p>
                ) : null}
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-mono text-amber-200/85">
                <span>{t('worldMap.startingGold', { gold: selectedMap.startingGold })}</span>
                <span>·</span>
                <span>
                  {selectedMap.isEndless
                    ? t('worldMap.endlessWaves')
                    : t('worldMap.wavesCount', { count: selectedMap.waves.length })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/45 p-0.5">
                <button
                  type="button"
                  onClick={() => setDifficulty('normal')}
                  className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                    difficulty === 'normal'
                      ? 'kb-btn-gold'
                      : 'text-amber-200/75 hover:text-amber-100'
                  }`}
                >
                  {t('worldMap.difficulty.normal')}
                </button>
                <button
                  type="button"
                  onClick={() => setDifficulty('hard')}
                  className={`flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                    difficulty === 'hard'
                      ? 'kb-btn-crimson'
                      : 'text-amber-200/75 hover:text-amber-100'
                  }`}
                >
                  <Flame className="h-3 w-3" />
                  {t('worldMap.difficulty.hard')}
                </button>
              </div>
            </div>
          </div>

          {/* 3-Hero Selector Card */}
          <div className="kb-panel rounded-2xl p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                {t('worldMap.selectHero')}
              </span>
              <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                {t('common.levelShort', { level: heroLevel })} · {heroLoc.styleLabel}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {HERO_LIST.map((hero) => {
                const active = hero.id === selectedHeroId;
                const unlocked = isHeroUnlocked(hero.id, totalStars);
                const reqStars = hero.unlockStars ?? 0;
                const hLoc = getHeroText(hero.id);

                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => selectHero(hero.id)}
                    className={`relative flex flex-col items-center rounded-xl border p-1.5 text-center transition ${
                      !unlocked
                        ? 'border-stone-700/80 bg-black/45 opacity-75'
                        : active
                          ? 'border-amber-300 bg-amber-900/45 ring-1 ring-amber-300/60'
                          : 'border-amber-500/25 bg-black/35 hover:border-amber-400/60'
                    }`}
                  >
                    <div className="relative h-12 w-12 overflow-hidden rounded-xl border-2 border-amber-400/60 bg-stone-950 shadow-md">
                      <AssetIcon
                        src={`/assets/portraits/${hero.id}.png`}
                        fallbackSrc={`/assets/units/hero_${hero.id}.png`}
                        alt={hLoc.name}
                        className={`h-full w-full object-cover ${!unlocked ? 'grayscale brightness-50' : ''}`}
                        fallback={<Shield className="m-auto h-7 w-7 text-amber-300" />}
                      />
                      {!unlocked && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55">
                          <Lock className="h-3.5 w-3.5 text-amber-300" />
                          <span className="font-mono text-[9px] font-black text-amber-200">
                            {reqStars}★
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="mt-1 w-full truncate font-display text-[11px] font-bold text-amber-100">
                      {hero.id === 'sir_roland'
                        ? 'Sir Roland'
                        : hero.id === 'lyra'
                          ? 'Lyra'
                          : 'Ignis'}
                    </div>
                    <div className="w-full truncate text-[9px] text-amber-200/70">
                      {unlocked
                        ? hLoc.title
                        : t('worldMap.heroUnlockAt', { stars: reqStars })}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 rounded-xl bg-black/35 p-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
                <span className="text-emerald-300">HP {heroLevelStats.maxHp}</span>
                <span className="text-amber-300">
                  {t('inspector.dmgShort')} {heroLevelStats.damage}
                </span>
                <span className="text-sky-300">
                  {heroDef.canHitAir
                    ? t('codex.targetsAirGround')
                    : `${t('codex.stat.block')} ${heroDef.blockCount}`}
                </span>
              </div>
              <div className="mt-1 flex items-start gap-1.5 text-[11px] text-amber-100/85">
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="line-clamp-2">
                  <strong className="text-amber-200">{heroLoc.skillName} [E]:</strong>{' '}
                  {heroLoc.skillDescription}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!isSelectedUnlocked}
            onClick={() => {
              haptics.impactHeavy();
              onStartBattle(selectedMap.id, effectiveMode);
            }}
            className="kb-btn-gold flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 font-display text-sm font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
          >
            {isSelectedUnlocked ? (
              <>
                {effectiveMode === 'campaign' ? (
                  <Play className="h-5 w-5 fill-stone-950" />
                ) : (
                  <Swords className="h-5 w-5" />
                )}
                {effectiveMode === 'campaign'
                  ? `${t('worldMap.startBattle')} · ${selectedMapLoc.name}`
                  : `${t(`worldMap.mode.${effectiveMode}`)} · ${selectedMapLoc.name}`}
              </>
            ) : (
              <>
                <Lock className="h-5 w-5" />
                {t('worldMap.stageLocked')}
              </>
            )}
          </button>
        </section>
      </main>
    </div>
  );
};
