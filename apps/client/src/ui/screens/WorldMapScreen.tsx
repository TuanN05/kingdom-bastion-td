import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  Crown,
  Flame,
  Heart,
  Infinity as InfinityIcon,
  Lock,
  Play,
  ScrollText,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Swords,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  ACHIEVEMENT_LIST,
  BASE_TOWER_ID_BY_TYPE,
  BASE_TOWER_IDS,
  CAMPAIGN_REGIONS,
  getMapsByRegion,
  HERO_LIST,
  HEROES,
  isHeroUnlocked,
  MAPS,
  normalizeTowerLoadout,
  REGION_LIST,
  REGIONS,
  type GameMode,
  type MapId,
  type RegionDefinition,
  type RegionId,
  type TowerBaseType,
} from '@kingdom-bastion/shared';
import { useI18n, type UiStringKey } from '../../i18n';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { AssetIcon, StarRating, SyncBadge, TowerLoadoutModal } from '../components';

interface WorldMapScreenProps {
  initialMapId?: MapId;
  startInRegion?: boolean;
  onStartBattle: (mapId: MapId, mode: GameMode) => void;
  onOpenTechTree: () => void;
  onOpenLeaderboard: (mapId: MapId) => void;
  onOpenCodex: () => void;
  onOpenAchievements: () => void;
  onBack: () => void;
}

type ChronicleModalState =
  | { kind: 'prologue' }
  | { kind: 'region'; regionId: RegionId }
  | null;

export const WorldMapScreen: React.FC<WorldMapScreenProps> = ({
  initialMapId,
  startInRegion = false,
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
  const setSelectedTowers = useProfileStore((s) => s.setSelectedTowers);
  const setDifficulty = useProfileStore((s) => s.setDifficulty);
  const setGameMode = useProfileStore((s) => s.setGameMode);
  const markRegionSeen = useProfileStore((s) => s.markRegionSeen);
  const availableStars = useProfileStore((s) => s.getAvailableStars());

  const {
    t,
    isVi,
    getMapText,
    getRegionText,
    getPrologueText,
    getHeroText,
    getLandmarkText,
  } = useI18n();

  const [continentBgFailed, setContinentBgFailed] = useState(false);
  const [regionBgFailed, setRegionBgFailed] = useState(false);

  // Region progress helpers
  const getRegionStats = (region: RegionDefinition) => {
    const maps = getMapsByRegion(region.id);
    const unlocked =
      region.isEndless ||
      region.id === 'region_01' ||
      maps.some((m) => m.id === 'map_01' || Boolean(save.profile.mapProgress[m.id]?.unlocked));
    const clearedStages = maps.filter((m) => Boolean(save.profile.mapProgress[m.id]?.completed))
      .length;
    const totalStages = maps.length;
    const earnedStars = maps.reduce(
      (sum, m) => sum + (save.profile.mapProgress[m.id]?.bestStars ?? 0),
      0,
    );
    const maxStars = region.isEndless ? 0 : totalStages * 3;
    const fullyCleared = !region.isEndless && totalStages > 0 && clearedStages >= totalStages;

    return {
      maps,
      unlocked,
      clearedStages,
      totalStages,
      earnedStars,
      maxStars,
      fullyCleared,
    };
  };

  // Current frontier region = highest unlocked campaign region not yet fully cleared (or region_05)
  const frontierRegionId = useMemo<RegionId>(() => {
    for (const reg of CAMPAIGN_REGIONS) {
      const maps = getMapsByRegion(reg.id);
      const unlocked =
        reg.id === 'region_01' ||
        maps.some((m) => Boolean(save.profile.mapProgress[m.id]?.unlocked));
      const allDone = maps.every((m) => Boolean(save.profile.mapProgress[m.id]?.completed));
      if (unlocked && !allDone) return reg.id;
    }
    return 'region_05';
  }, [save.profile.mapProgress]);

  const initialRegionId = useMemo<RegionId>(() => {
    if (initialMapId && MAPS[initialMapId]) {
      return MAPS[initialMapId].regionId;
    }
    return frontierRegionId;
  }, [initialMapId, frontierRegionId]);

  const [viewMode, setViewMode] = useState<'continent' | 'region'>(
    startInRegion ? 'region' : 'continent',
  );
  const [selectedRegionId, setSelectedRegionId] = useState<RegionId>(initialRegionId);
  const [selectedMapId, setSelectedMapId] = useState<MapId>(() => {
    if (initialMapId && MAPS[initialMapId]) return initialMapId;
    const regMaps = getMapsByRegion(initialRegionId);
    const highestUnlocked = [...regMaps]
      .reverse()
      .find((m) => m.id === 'map_01' || m.isEndless || save.profile.mapProgress[m.id]?.unlocked);
    return highestUnlocked?.id ?? regMaps[0]?.id ?? 'map_01';
  });
  const [chronicleModal, setChronicleModal] = useState<ChronicleModalState>(null);
  const [loadoutModalOpen, setLoadoutModalOpen] = useState(false);

  const selectedTowers: TowerBaseType[] = useMemo(
    () => normalizeTowerLoadout(save.profile.selectedTowers),
    [save.profile.selectedTowers],
  );

  const selectedRegion = REGIONS[selectedRegionId];
  const selectedRegionLoc = getRegionText(selectedRegionId);
  const selectedRegionStats = getRegionStats(selectedRegion);

  const selectedMap = MAPS[selectedMapId];
  const selectedMapLoc = getMapText(selectedMapId);
  const selectedProgress = save.profile.mapProgress[selectedMapId];
  const isSelectedMapUnlocked =
    selectedMap.isEndless ||
    selectedMapId === 'map_01' ||
    Boolean(selectedProgress?.unlocked);

  const challengeUnlocked = !selectedMap.isEndless && (selectedProgress?.bestStars ?? 0) >= 3;
  const effectiveMode: GameMode =
    selectedMap.isEndless || !challengeUnlocked ? 'campaign' : selectedMode;

  const totalStars = save.profile.totalStarsEarned;
  const unlockedAchievementCount = (save.profile.unlockedAchievements ?? []).length;
  const clearedRegionsCount = CAMPAIGN_REGIONS.filter((r) => getRegionStats(r).fullyCleared).length;

  const selectedHeroId = save.profile.selectedHeroId;
  const heroDef = HEROES[selectedHeroId];
  const heroLoc = getHeroText(selectedHeroId);
  const heroProg = save.profile.heroProgress[selectedHeroId];
  const heroLevel = Math.min(10, Math.max(1, heroProg?.level ?? 1));
  const heroLevelStats = heroDef.levels[heroLevel - 1] ?? heroDef.levels[0];

  const continentPathD = useMemo(() => {
    return CAMPAIGN_REGIONS.map(
      (r, idx) => `${idx === 0 ? 'M' : 'L'} ${r.worldMapPos.x} ${r.worldMapPos.y}`,
    ).join(' ');
  }, []);

  const regionMaps = useMemo(() => getMapsByRegion(selectedRegionId), [selectedRegionId]);

  const regionPathD = useMemo(() => {
    if (regionMaps.length <= 1) return '';
    return regionMaps
      .map((m, idx) => `${idx === 0 ? 'M' : 'L'} ${m.regionPos.x} ${m.regionPos.y}`)
      .join(' ');
  }, [regionMaps]);

  const enterRegion = (regionId: RegionId) => {
    const region = REGIONS[regionId];
    const stats = getRegionStats(region);
    if (!stats.unlocked) {
      haptics.notifyWarning();
      setSelectedRegionId(regionId);
      return;
    }

    haptics.impactMedium();
    setSelectedRegionId(regionId);
    setRegionBgFailed(false);

    // Pick best stage inside this region (first incomplete unlocked stage, else last unlocked)
    const maps = stats.maps;
    const nextIncomplete = maps.find(
      (m) =>
        (m.id === 'map_01' || m.isEndless || save.profile.mapProgress[m.id]?.unlocked) &&
        !save.profile.mapProgress[m.id]?.completed,
    );
    const highestUnlocked = [...maps]
      .reverse()
      .find((m) => m.id === 'map_01' || m.isEndless || save.profile.mapProgress[m.id]?.unlocked);
    const pick = nextIncomplete ?? highestUnlocked ?? maps[0];
    if (pick) {
      setSelectedMapId(pick.id);
      if (pick.isEndless) setGameMode('campaign');
    }

    setViewMode('region');

    const seen = save.profile.seenRegions ?? [];
    if (!seen.includes(regionId)) {
      setChronicleModal({ kind: 'region', regionId });
    }
  };

  const handleCloseChronicle = () => {
    if (chronicleModal?.kind === 'region') {
      markRegionSeen(chronicleModal.regionId);
    }
    setChronicleModal(null);
  };

  const prologue = getPrologueText();

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#14100b] to-[#0f0b08] text-amber-50">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-black/55 px-3 py-1.5 safe-top safe-left safe-right sm:px-4 sm:py-2">
        <div className="flex items-center gap-2 min-w-0">
          {viewMode === 'region' ? (
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                setViewMode('continent');
              }}
              className="kb-btn-stone flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-100"
            >
              <ArrowLeft className="h-4 w-4 text-amber-300" />
              <span className="whitespace-nowrap">{t('atlas.continentMap')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onBack();
              }}
              className="kb-btn-stone flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              aria-label={t('common.back')}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-sm font-black uppercase tracking-wider text-amber-200 sm:text-lg">
                {viewMode === 'continent'
                  ? t('atlas.continentTitle')
                  : `${selectedRegion.romanNumeral} · ${selectedRegionLoc.name}`}
              </h1>
              {viewMode === 'continent' && (
                <span className="hidden md:inline-flex items-center rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  {t('atlas.regionsCleared', {
                    cleared: clearedRegionsCount,
                    total: CAMPAIGN_REGIONS.length,
                  })}
                </span>
              )}
            </div>
            <p className="hidden lg:block truncate text-[11px] text-amber-200/70">
              {viewMode === 'continent' ? t('worldMap.subtitle') : selectedRegionLoc.eventTitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Prologue (Level 1) or Region Chronicle (Level 2) Scroll Button */}
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              setChronicleModal(
                viewMode === 'continent'
                  ? { kind: 'prologue' }
                  : { kind: 'region', regionId: selectedRegionId },
              );
            }}
            className="kb-btn-stone flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-200"
            title={viewMode === 'continent' ? t('atlas.prologue') : t('atlas.chronicle')}
          >
            <ScrollText className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">
              {viewMode === 'continent' ? t('atlas.prologue') : t('atlas.chronicle')}
            </span>
          </button>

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
            <span className="hidden md:inline">{t('worldMap.codexBtn')}</span>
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
            <span className="hidden md:inline">{t('worldMap.techTreeBtn')}</span>
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              ★ {availableStars}
            </span>
          </button>

          <div className="hidden xl:block">
            <SyncBadge compact />
          </div>
        </div>
      </header>

      {/* Main Responsive Split Body */}
      <main className="min-h-0 flex-1 overflow-y-auto md:overflow-hidden kb-scroll p-2.5 safe-bottom safe-left safe-right sm:p-3.5">
        <div className="kb-atlas-split">
          {/* ================= LEFT CANVAS: LEVEL 1 CONTINENT OR LEVEL 2 REGION ================= */}
          {viewMode === 'continent' ? (
            <section className="relative flex min-h-[240px] min-w-0 flex-col overflow-hidden rounded-2xl border-2 border-amber-500/45 bg-[#1b1610] shadow-2xl">
              {!continentBgFailed ? (
                <img
                  src="/assets/ui/world_map_bg.png"
                  alt={t('atlas.continentTitle')}
                  onError={() => setContinentBgFailed(true)}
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
                style={{ boxShadow: 'inset 0 0 44px rgba(10,7,4,0.78)' }}
              />

              {/* Inked Dashed Expedition Trail connecting 5 Regions */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <path
                  d={continentPathD}
                  fill="none"
                  stroke="rgba(18, 12, 6, 0.78)"
                  strokeWidth="1.6"
                  strokeDasharray="2.4 1.9"
                  strokeLinecap="round"
                />
                <path
                  d={continentPathD}
                  fill="none"
                  stroke="rgba(253, 224, 71, 0.88)"
                  strokeWidth="0.8"
                  strokeDasharray="2.4 1.9"
                  strokeLinecap="round"
                />
              </svg>

              {/* 5 Region Crest Banners + ∞ Shattered Rift */}
              {REGION_LIST.map((region) => {
                const stats = getRegionStats(region);
                const loc = getRegionText(region.id);
                const isSelected = selectedRegionId === region.id;
                const isFrontier = region.id === frontierRegionId && !stats.fullyCleared;

                return (
                  <button
                    key={region.id}
                    type="button"
                    onClick={() => {
                      if (stats.unlocked) {
                        enterRegion(region.id);
                      } else {
                        haptics.notifyWarning();
                        setSelectedRegionId(region.id);
                      }
                    }}
                    style={{
                      left: `${region.worldMapPos.x}%`,
                      top: `${region.worldMapPos.y}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="group absolute z-10 flex flex-col items-center focus:outline-none"
                    aria-label={`${region.romanNumeral} ${loc.name}`}
                  >
                    <div
                      className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-xl transition duration-150 sm:h-13 sm:w-13 ${
                        !stats.unlocked
                          ? 'border-stone-600 bg-stone-900/90 text-stone-400'
                          : region.isEndless
                            ? 'border-purple-300 bg-gradient-to-b from-purple-700 via-red-800 to-stone-950 text-amber-100 hover:scale-110'
                            : stats.fullyCleared
                              ? 'border-emerald-300 bg-gradient-to-b from-emerald-600 to-emerald-950 text-amber-50 hover:scale-110'
                              : isFrontier
                                ? 'animate-kb-beacon border-amber-200 bg-gradient-to-b from-amber-400 via-amber-600 to-orange-800 text-stone-950 hover:scale-110'
                                : 'border-amber-300/90 bg-gradient-to-b from-stone-700 to-stone-950 text-amber-200 hover:scale-110'
                      } ${isSelected ? 'ring-4 ring-amber-300/55 scale-110' : ''}`}
                    >
                      {!stats.unlocked ? (
                        <Lock className="h-4 w-4" />
                      ) : region.isEndless ? (
                        <InfinityIcon className="h-5 w-5" />
                      ) : (
                        <span className="font-display text-sm font-black sm:text-base">
                          {region.romanNumeral}
                        </span>
                      )}

                      {stats.fullyCleared && (
                        <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-emerald-200 bg-emerald-600 text-white shadow">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>

                    <div
                      className={`mt-1 flex flex-col items-center rounded-lg border px-2 py-0.5 text-center backdrop-blur-sm ${
                        isSelected
                          ? 'border-amber-300/85 bg-stone-950/94'
                          : 'border-amber-500/35 bg-stone-950/82'
                      }`}
                    >
                      <span className="whitespace-nowrap font-display text-[9px] font-bold leading-tight text-amber-100 sm:text-[10px]">
                        {loc.name}
                      </span>
                      {region.isEndless ? (
                        <span className="font-mono text-[9px] font-bold text-purple-300">
                          {isVi
                            ? `Đợt ${save.profile.mapProgress.endless?.bestWave ?? 0}`
                            : `Best W${save.profile.mapProgress.endless?.bestWave ?? 0}`}
                        </span>
                      ) : (
                        <span className="font-mono text-[9px] font-bold text-amber-300">
                          {stats.clearedStages}/{stats.totalStages} · {stats.earnedStars}/
                          {stats.maxStars}★
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {/* Bottom-left Total Stars Pill */}
              <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-stone-950/85 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-sm">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span className="font-mono">
                  {totalStars} {t('common.stars')}
                </span>
              </div>
            </section>
          ) : (
            /* ================= LEVEL 2: ZOOMED-IN REGION EXPEDITION MAP ================= */
            <section className="relative flex min-h-[240px] min-w-0 flex-col overflow-hidden rounded-2xl border-2 border-amber-500/50 bg-[#18120c] shadow-2xl">
              {!regionBgFailed ? (
                <img
                  src={`/assets/maps/${selectedMapId}.png`}
                  alt={selectedRegionLoc.name}
                  onError={() => setRegionBgFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55 brightness-75 saturate-90"
                />
              ) : (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(120,76,34,0.45), rgba(16,12,8,0.96))',
                  }}
                />
              )}

              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(14,10,6,0.82) 0%, rgba(14,10,6,0.22) 38%, rgba(14,10,6,0.72) 100%)',
                }}
              />

              {/* Top Compact Region Chronicle Ribbon */}
              <div className="relative z-10 m-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-stone-950/85 px-3 py-2 backdrop-blur-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <ScrollText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {t('atlas.majorEvent')}: {selectedRegionLoc.eventTitle}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-amber-100/85">
                    {selectedRegionLoc.chronicle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    haptics.impactLight();
                    setChronicleModal({ kind: 'region', regionId: selectedRegionId });
                  }}
                  className="kb-btn-stone shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-amber-200"
                >
                  {t('atlas.readChronicle')}
                </button>
              </div>

              {/* Zoomed Region Stage Pins & Marching Trail */}
              <div className="relative min-h-[160px] flex-1">
                {regionPathD && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    <path
                      d={regionPathD}
                      fill="none"
                      stroke="rgba(16, 10, 5, 0.85)"
                      strokeWidth="2.2"
                      strokeDasharray="3 2.2"
                      strokeLinecap="round"
                    />
                    <path
                      d={regionPathD}
                      fill="none"
                      stroke="rgba(251, 191, 36, 0.92)"
                      strokeWidth="1.05"
                      strokeDasharray="3 2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                )}

                {regionMaps.map((map) => {
                  const mapLoc = getMapText(map.id);
                  const prog = save.profile.mapProgress[map.id];
                  const unlocked =
                    map.isEndless || map.id === 'map_01' || Boolean(prog?.unlocked);
                  const isSelected = selectedMapId === map.id;

                  return (
                    <button
                      key={map.id}
                      type="button"
                      onClick={() => {
                        haptics.impactLight();
                        setSelectedMapId(map.id);
                        setRegionBgFailed(false);
                        if (map.isEndless) setGameMode('campaign');
                      }}
                      style={{
                        left: `${map.regionPos.x}%`,
                        top: `${map.regionPos.y}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="group absolute z-10 flex flex-col items-center focus:outline-none"
                      aria-label={`${map.stageCode} ${mapLoc.name}`}
                    >
                      <div
                        className={`relative flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-2xl transition duration-150 sm:h-14 sm:w-14 ${
                          isSelected
                            ? 'scale-115 border-amber-200 bg-gradient-to-b from-amber-400 via-amber-600 to-orange-800 text-stone-950 ring-4 ring-amber-300/60'
                            : !unlocked
                              ? 'border-stone-600 bg-stone-900/90 text-stone-400'
                              : prog?.completed
                                ? 'border-emerald-300 bg-gradient-to-b from-emerald-600 to-emerald-950 text-amber-50 hover:scale-105'
                                : 'animate-kb-beacon border-amber-300 bg-gradient-to-b from-stone-700 to-stone-950 text-amber-200 hover:scale-105'
                        }`}
                      >
                        {!unlocked ? (
                          <Lock className="h-4 w-4" />
                        ) : map.isEndless ? (
                          <InfinityIcon className="h-5 w-5" />
                        ) : (
                          <span className="font-display text-xs font-black sm:text-sm">
                            {map.stageCode}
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
                        className={`mt-1.5 flex flex-col items-center rounded-xl border px-2 py-1 text-center backdrop-blur-sm ${
                          isSelected
                            ? 'border-amber-300/85 bg-stone-950/95'
                            : 'border-amber-500/35 bg-stone-950/82'
                        }`}
                      >
                        <span className="whitespace-nowrap font-display text-[10px] font-bold leading-tight text-amber-100 sm:text-xs">
                          {mapLoc.name}
                        </span>
                        {map.isEndless ? (
                          <span className="font-mono text-[9px] font-bold text-purple-300">
                            {isVi
                              ? `Đợt ${prog?.bestWave ?? 0}`
                              : `Best W${prog?.bestWave ?? 0}`}
                          </span>
                        ) : (
                          <div className="mt-0.5 flex items-center gap-0.5">
                            {[0, 1, 2].map((idx) => (
                              <Star
                                key={idx}
                                className={`h-3 w-3 ${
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
              </div>

              {/* Bottom Seal Progress Pill */}
              <div className="relative z-10 flex items-center justify-between px-3 pb-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-stone-950/85 px-2.5 py-1 font-bold text-amber-200">
                  {selectedRegionStats.fullyCleared ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      {t('atlas.sealRestored')}
                    </>
                  ) : (
                    <>
                      <Shield className="h-3.5 w-3.5 text-amber-400" />
                      {selectedRegion.isEndless
                        ? selectedRegionLoc.eventTitle
                        : t('atlas.stageProgress', {
                            cleared: selectedRegionStats.clearedStages,
                            total: selectedRegionStats.totalStages,
                          })}
                    </>
                  )}
                </span>
                {!selectedRegion.isEndless && (
                  <span className="rounded-full border border-amber-400/40 bg-stone-950/85 px-2.5 py-1 font-mono font-bold text-amber-300">
                    {selectedRegionStats.earnedStars} / {selectedRegionStats.maxStars}★
                  </span>
                )}
              </div>
            </section>
          )}

          {/* ================= RIGHT PANEL: REGION BRIEFING (L1) OR STAGE BRIEFING (L2) ================= */}
          {viewMode === 'continent' ? (
            <aside className="flex min-h-0 min-w-0 flex-col gap-2.5 md:overflow-y-auto kb-scroll md:pr-0.5">
              {/* Region Chronicle Overview Card */}
              <div className="kb-panel flex flex-col gap-2.5 rounded-2xl p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300/90">
                      <Crown className="h-3.5 w-3.5 text-amber-400" />
                      <span>
                        {selectedRegion.isEndless
                          ? t('title.endlessSiege')
                          : `${selectedRegion.romanNumeral} · ${
                              selectedRegionStats.fullyCleared
                                ? t('atlas.sealRestored')
                                : t('atlas.sealShattered')
                            }`}
                      </span>
                    </div>
                    <h2 className="mt-0.5 truncate font-display text-lg font-black text-amber-100">
                      {selectedRegionLoc.name}
                    </h2>
                    <p className="text-xs font-bold text-amber-300/90">
                      {selectedRegionLoc.eventTitle}
                    </p>
                  </div>
                  {!selectedRegion.isEndless && (
                    <span className="shrink-0 rounded-xl border border-amber-400/40 bg-black/45 px-2.5 py-1 font-mono text-xs font-extrabold text-amber-300">
                      {selectedRegionStats.earnedStars}/{selectedRegionStats.maxStars}★
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-amber-100/85">
                  {selectedRegionLoc.chronicle}
                </p>

                {/* Milestone + Hero Spotlight */}
                <div className="rounded-xl border border-amber-500/25 bg-black/35 p-2.5 text-xs">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-300/80">
                    {t('atlas.expeditionMilestone')}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-amber-100/85">
                    {selectedRegionLoc.milestoneNote}
                  </p>
                </div>

                {selectedRegion.heroHighlightId && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-950/30 p-2">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-amber-300/60 bg-stone-950">
                      <AssetIcon
                        src={`/assets/portraits/${selectedRegion.heroHighlightId}.png`}
                        fallbackSrc={`/assets/units/hero_${selectedRegion.heroHighlightId}.png`}
                        alt={getHeroText(selectedRegion.heroHighlightId).name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase text-amber-300">
                        {t('atlas.heroSpotlight')}
                      </div>
                      <div className="truncate font-display text-xs font-bold text-amber-100">
                        {getHeroText(selectedRegion.heroHighlightId).name} —{' '}
                        <span className="font-sans font-normal text-amber-200/80">
                          {getHeroText(selectedRegion.heroHighlightId).title}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Mini Stage Progress Preview inside this Region */}
                <div className="space-y-1.5">
                  {selectedRegionStats.maps.map((m) => {
                    const mLoc = getMapText(m.id);
                    const p = save.profile.mapProgress[m.id];
                    const stageUnlocked =
                      m.isEndless || m.id === 'map_01' || Boolean(p?.unlocked);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-black/30 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
                            {m.stageCode}
                          </span>
                          <span
                            className={`truncate font-display font-bold ${
                              stageUnlocked ? 'text-amber-100' : 'text-stone-400'
                            }`}
                          >
                            {mLoc.name}
                          </span>
                        </div>
                        {!stageUnlocked ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                        ) : m.isEndless ? (
                          <span className="font-mono text-[10px] text-purple-300">
                            {isVi ? `Đợt ${p?.bestWave ?? 0}` : `W${p?.bestWave ?? 0}`}
                          </span>
                        ) : (
                          <StarRating stars={p?.bestStars ?? 0} size="sm" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Enter Region CTA */}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      haptics.impactLight();
                      setChronicleModal({ kind: 'region', regionId: selectedRegionId });
                    }}
                    className="kb-btn-stone flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-amber-200"
                  >
                    <ScrollText className="h-4 w-4 text-amber-400" />
                    <span className="hidden sm:inline">{t('atlas.chronicle')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!selectedRegionStats.unlocked}
                    onClick={() => enterRegion(selectedRegionId)}
                    className="kb-btn-gold flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 font-display text-sm font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {selectedRegionStats.unlocked ? (
                      <>
                        <span>{t('atlas.enterRegion')}</span>
                        <ChevronRight className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4" />
                        <span className="truncate text-xs">
                          {t('atlas.regionLocked', {
                            region: selectedRegion.unlockAfterRegion
                              ? getRegionText(selectedRegion.unlockAfterRegion).name
                              : '',
                          })}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Compact 4-Tower Loadout Preview on Level 1 */}
              <div className="kb-panel flex items-center justify-between gap-2 rounded-2xl p-2.5">
                <div className="min-w-0">
                  <div className="font-display text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    {t('loadout.activeDeck')}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    {selectedTowers.map((bt) => (
                      <div
                        key={bt}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/40 bg-black/50 p-0.5"
                        title={t(`towerLine.${bt}` as UiStringKey)}
                      >
                        <AssetIcon
                          src={`/assets/towers/${BASE_TOWER_ID_BY_TYPE[bt]}.png`}
                          alt={t(`towerLine.${bt}Short` as UiStringKey)}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    haptics.impactLight();
                    setLoadoutModalOpen(true);
                  }}
                  className="kb-btn-stone flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-200"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                  <span>{t('loadout.changeLoadout')}</span>
                </button>
              </div>
            </aside>
          ) : (
            /* ================= LEVEL 2 RIGHT PANEL: STAGE BRIEFING + MODE + HERO ================= */
            <aside className="flex min-h-0 min-w-0 flex-col gap-2.5 md:overflow-y-auto kb-scroll md:pr-0.5">
              <div className="kb-panel rounded-2xl p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[11px] font-black text-amber-300">
                        {selectedMap.stageCode}
                      </span>
                      <h2 className="truncate font-display text-base font-black text-amber-200 sm:text-lg">
                        {selectedMapLoc.name}
                      </h2>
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

                {/* 1-Line Expedition Field Dispatch + Landmark */}
                <p className="mt-2 rounded-xl border border-amber-500/20 bg-black/35 px-2.5 py-1.5 text-[11px] leading-snug text-amber-100/85">
                  {selectedMapLoc.storyDispatch}
                </p>

                {selectedMap.landmark && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-950/35 px-2 py-1 text-[10px] font-bold text-sky-200">
                    <Compass className="h-3.5 w-3.5 text-sky-300" />
                    <span>
                      {t('worldMap.landmarkLabel')}: {getLandmarkText(selectedMap.landmark.kind).name}
                    </span>
                  </div>
                )}

                {/* 3-Mode Selector */}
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

                {/* Starting Gold / Waves / Difficulty */}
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

                {/* 4-Tower Loadout Strip (Level 2 Stage Briefing) */}
                <div className="kb-panel rounded-2xl p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                      {t('loadout.activeDeck')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        haptics.impactLight();
                        setLoadoutModalOpen(true);
                      }}
                      className="kb-btn-stone flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-amber-200"
                    >
                      <SlidersHorizontal className="h-3 w-3 text-amber-400" />
                      <span>{t('loadout.changeLoadout')}</span>
                    </button>
                  </div>

                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {selectedTowers.map((bt, idx) => (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => {
                          haptics.impactLight();
                          setLoadoutModalOpen(true);
                        }}
                        className="relative flex flex-col items-center rounded-xl border border-amber-500/30 bg-black/40 px-1 py-1.5 transition hover:border-amber-300/75"
                        title={t(`towerLine.${bt}` as UiStringKey)}
                      >
                        <span className="absolute left-1 top-0.5 font-mono text-[8px] font-bold text-amber-300/75">
                          #{idx + 1}
                        </span>
                        <AssetIcon
                          src={`/assets/towers/${BASE_TOWER_ID_BY_TYPE[bt]}.png`}
                          alt={t(`towerLine.${bt}Short` as UiStringKey)}
                          className="h-8 w-8 object-contain drop-shadow"
                        />
                        <span className="mt-0.5 w-full truncate text-center text-[9px] font-bold text-amber-100">
                          {t(`towerLine.${bt}Short` as UiStringKey)}
                        </span>
                      </button>
                    ))}
                  </div>

                  {effectiveMode === 'iron' && (
                    <p className="mt-1.5 rounded-lg border border-sky-400/30 bg-sky-950/35 px-2 py-1 text-[10px] font-semibold text-sky-200">
                      {t('loadout.ironOverrideNote')}
                    </p>
                  )}
                </div>

              {/* 3-Hero Selector */}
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
                        <div className="relative h-11 w-11 overflow-hidden rounded-xl border-2 border-amber-400/60 bg-stone-950 shadow-md">
                          <AssetIcon
                            src={`/assets/portraits/${hero.id}.png`}
                            fallbackSrc={`/assets/units/hero_${hero.id}.png`}
                            alt={hLoc.name}
                            className={`h-full w-full object-cover ${!unlocked ? 'grayscale brightness-50' : ''}`}
                            fallback={<Shield className="m-auto h-6 w-6 text-amber-300" />}
                          />
                          {!unlocked && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55">
                              <Lock className="h-3 w-3 text-amber-300" />
                              <span className="font-mono text-[9px] font-black text-amber-200">
                                {reqStars}★
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="mt-1 w-full truncate font-display text-[10px] font-bold text-amber-100">
                          {hero.id === 'sir_roland'
                            ? 'Sir Roland'
                            : hero.id === 'lyra'
                              ? 'Lyra'
                              : 'Ignis'}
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

              {/* Start Battle CTA */}
              <button
                type="button"
                disabled={!isSelectedMapUnlocked}
                onClick={() => {
                  haptics.impactHeavy();
                  onStartBattle(selectedMap.id, effectiveMode);
                }}
                className="kb-btn-gold flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 font-display text-sm font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
              >
                {isSelectedMapUnlocked ? (
                  <>
                    {effectiveMode === 'campaign' ? (
                      <Play className="h-5 w-5 fill-stone-950" />
                    ) : (
                      <Swords className="h-5 w-5" />
                    )}
                    {t('worldMap.startBattle')} · {selectedMap.stageCode}
                  </>
                ) : (
                  <>
                    <Lock className="h-5 w-5" />
                    {t('worldMap.stageLocked')}
                  </>
                )}
              </button>
            </aside>
          )}
        </div>
      </main>

      {/* ================= 4-TOWER PRE-BATTLE LOADOUT MODAL ================= */}
      <TowerLoadoutModal
        isOpen={loadoutModalOpen}
        initialLoadout={selectedTowers}
        onConfirm={setSelectedTowers}
        onClose={() => setLoadoutModalOpen(false)}
      />

      {/* ================= PROLOGUE / REGION CHRONICLE PARCHMENT MODAL ================= */}
      {chronicleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
          onClick={handleCloseChronicle}
        >
          <div
            className="kb-parchment-modal animate-kb-pop relative w-full max-w-lg max-h-[90vh] overflow-y-auto kb-scroll rounded-2xl p-5 text-amber-50"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleCloseChronicle}
              className="absolute right-3.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/35 bg-black/45 text-amber-200 hover:border-amber-300"
              aria-label={t('common.close')}
            >
              <X className="h-4 w-4" />
            </button>

            {chronicleModal.kind === 'prologue' ? (
              <div className="space-y-3 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-amber-500/20">
                  <ScrollText className="h-6 w-6 text-amber-300" />
                </div>
                <div className="text-[11px] font-black uppercase tracking-[0.22em] text-amber-400">
                  {t('atlas.prologue')}
                </div>
                <h2 className="font-display text-xl font-black text-amber-100 sm:text-2xl">
                  {prologue.title}
                </h2>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
                  {prologue.subtitle}
                </p>
                <p className="rounded-xl border border-amber-500/25 bg-black/35 p-3.5 text-left text-xs leading-relaxed text-amber-100/90 sm:text-sm">
                  {prologue.summary}
                </p>
                <button
                  type="button"
                  onClick={handleCloseChronicle}
                  className="kb-btn-gold mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm font-black uppercase tracking-wider"
                >
                  {t('atlas.marchOnward')}
                </button>
              </div>
            ) : (
              (() => {
                const reg = REGIONS[chronicleModal.regionId];
                const loc = getRegionText(chronicleModal.regionId);
                return (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 pr-8">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-gradient-to-b from-amber-500/35 to-stone-950 font-display text-lg font-black text-amber-200 shadow-lg">
                        {reg.romanNumeral}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
                          {t('atlas.majorEvent')}
                        </div>
                        <h2 className="truncate font-display text-lg font-black text-amber-100 sm:text-xl">
                          {loc.name}
                        </h2>
                        <p className="text-xs font-bold text-amber-300/90">{loc.eventTitle}</p>
                      </div>
                    </div>

                    <p className="rounded-xl border border-amber-500/25 bg-black/35 p-3.5 text-xs leading-relaxed text-amber-100/90 sm:text-sm">
                      {loc.chronicle}
                    </p>

                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-3 text-xs">
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        {t('atlas.expeditionMilestone')}
                      </div>
                      <p className="mt-1 text-amber-100/90">{loc.milestoneNote}</p>
                    </div>

                    {reg.heroHighlightId && (
                      <div className="flex items-center gap-3 rounded-xl border border-amber-400/35 bg-amber-950/30 p-2.5">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 border-amber-300/70 bg-stone-950">
                          <AssetIcon
                            src={`/assets/portraits/${reg.heroHighlightId}.png`}
                            fallbackSrc={`/assets/units/hero_${reg.heroHighlightId}.png`}
                            alt={getHeroText(reg.heroHighlightId).name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-black uppercase text-amber-300">
                            {t('atlas.heroSpotlight')}
                          </div>
                          <div className="font-display text-sm font-bold text-amber-100">
                            {getHeroText(reg.heroHighlightId).name}
                          </div>
                          <div className="truncate text-[11px] text-amber-200/80">
                            {getHeroText(reg.heroHighlightId).title}
                          </div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleCloseChronicle}
                      className="kb-btn-gold flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm font-black uppercase tracking-wider"
                    >
                      {t('atlas.marchOnward')}
                    </button>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
};
