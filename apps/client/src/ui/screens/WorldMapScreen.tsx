import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Infinity as InfinityIcon,
  Lock,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  CAMPAIGN_MAPS,
  HERO_LIST,
  HEROES,
  MAP_ENDLESS,
  MAPS,
  type MapId,
} from '@kingdom-bastion/shared';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { AssetIcon, StarRating, SyncBadge } from '../components';

interface WorldMapScreenProps {
  initialMapId?: MapId;
  onStartBattle: (mapId: MapId) => void;
  onOpenTechTree: () => void;
  onOpenLeaderboard: (mapId: MapId) => void;
  onBack: () => void;
}

const BIOME_BADGE: Record<string, string> = {
  emerald_valley: 'Meadows',
  misty_marsh: 'Swamplands',
  frostpeak_pass: 'Glacier Pass',
  ashen_caldera: 'Volcanic Rift',
  obsidian_bastion: 'Dark Citadel',
  eternal_siege: 'Endless Crossroads',
};

export const WorldMapScreen: React.FC<WorldMapScreenProps> = ({
  initialMapId,
  onStartBattle,
  onOpenTechTree,
  onOpenLeaderboard,
  onBack,
}) => {
  const save = useProfileStore((s) => s.save);
  const difficulty = useProfileStore((s) => s.selectedDifficulty);
  const selectHero = useProfileStore((s) => s.selectHero);
  const setDifficulty = useProfileStore((s) => s.setDifficulty);
  const availableStars = useProfileStore((s) => s.getAvailableStars());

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
  const selectedProgress = save.profile.mapProgress[selectedMapId];
  const isSelectedUnlocked =
    selectedMap.isEndless ||
    selectedMapId === 'map_01' ||
    Boolean(selectedProgress?.unlocked);

  const selectedHeroId = save.profile.selectedHeroId;
  const heroDef = HEROES[selectedHeroId];
  const heroProg = save.profile.heroProgress[selectedHeroId];
  const heroLevel = Math.min(10, Math.max(1, heroProg?.level ?? 1));
  const heroLevelStats = heroDef.levels[heroLevel - 1] ?? heroDef.levels[0];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#14100b] to-[#0f0b08] text-amber-50">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-black/45 px-3 py-2 safe-top safe-left safe-right sm:px-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onBack();
            }}
            className="kb-btn-stone flex h-10 w-10 items-center justify-center rounded-xl"
            aria-label="Back to Title"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-base font-black uppercase tracking-wider text-amber-200 sm:text-xl">
              Realm Campaign Map
            </h1>
            <p className="hidden sm:block text-[11px] text-amber-200/70">
              Select a battleground, difficulty, and champion hero
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onOpenTechTree();
            }}
            className="kb-btn-stone relative flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-200"
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span>Tech Tree</span>
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
              ★ {availableStars}
            </span>
          </button>
          <div className="hidden sm:block">
            <SyncBadge compact />
          </div>
        </div>
      </header>

      {/* Main Split Body */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto kb-scroll p-3 safe-bottom safe-left safe-right md:grid-cols-12 sm:p-4">
        {/* Left: Campaign + Endless Stage Grid */}
        <section className="md:col-span-7 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {allMaps.map((map) => {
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
                  }}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border-2 text-left transition ${
                    isSelected
                      ? 'border-amber-300 bg-amber-950/40 shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                      : unlocked
                        ? 'border-amber-500/30 bg-stone-900/80 hover:border-amber-400/70'
                        : 'border-stone-800 bg-stone-950/80 opacity-70'
                  }`}
                >
                  {/* Map Biome Preview */}
                  <div className="relative h-20 w-full overflow-hidden bg-stone-950 sm:h-24">
                    <img
                      src={`/assets/maps/${map.id}.png`}
                      alt={map.name}
                      className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                        !unlocked ? 'grayscale brightness-50' : ''
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                    {/* Stage Order / Endless Pill */}
                    <span
                      className={`absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ${
                        map.isEndless
                          ? 'bg-red-600/90 text-white'
                          : 'bg-stone-950/85 text-amber-300 border border-amber-400/40'
                      }`}
                    >
                      {map.isEndless ? 'Endless' : `Stage ${map.order}`}
                    </span>

                    {!unlocked && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Lock className="h-6 w-6 text-stone-300" />
                      </div>
                    )}

                    {/* Stars / Best Wave overlay */}
                    <div className="absolute bottom-1.5 right-2">
                      {map.isEndless ? (
                        <span className="inline-flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          <InfinityIcon className="h-3 w-3" />
                          Best W{prog?.bestWave ?? 0}
                        </span>
                      ) : (
                        <StarRating stars={prog?.bestStars ?? 0} size="sm" />
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="p-2">
                    <div className="truncate font-display text-xs font-bold text-amber-100 sm:text-sm">
                      {map.name}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-amber-200/65">
                      <span>{BIOME_BADGE[map.biome] ?? map.biome}</span>
                      <span>{map.isEndless ? '∞ Waves' : `${map.waves.length} Waves`}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Stage Briefing & Hero Selector */}
        <section className="md:col-span-5 flex flex-col gap-3">
          {/* Stage Briefing Card */}
          <div className="kb-panel rounded-2xl p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-black text-amber-200">
                  {selectedMap.name}
                </h2>
                <p className="text-xs text-amber-200/75">{selectedMap.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptics.impactLight();
                  onOpenLeaderboard(selectedMap.id);
                }}
                className="kb-btn-stone flex h-9 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold text-amber-200"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                Top Scores
              </button>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-black/35 p-2 text-center text-xs">
              <div>
                <div className="text-[10px] text-amber-200/60">Starting Gold</div>
                <div className="font-mono font-bold text-amber-300">
                  {selectedMap.startingGold}g
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/60">Waves</div>
                <div className="font-mono font-bold text-sky-200">
                  {selectedMap.isEndless ? 'Infinite' : selectedMap.waves.length}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/60">Best Score</div>
                <div className="font-mono font-bold text-emerald-300">
                  {(selectedProgress?.bestScore ?? 0).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Difficulty Toggle */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-200/85">Difficulty</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/45 p-1">
                <button
                  type="button"
                  onClick={() => setDifficulty('normal')}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-bold transition ${
                    difficulty === 'normal'
                      ? 'kb-btn-gold'
                      : 'text-amber-200/75 hover:text-amber-100'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setDifficulty('hard')}
                  className={`flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                    difficulty === 'hard'
                      ? 'kb-btn-crimson'
                      : 'text-amber-200/75 hover:text-amber-100'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  Hard
                </button>
              </div>
            </div>
          </div>

          {/* Hero Selector Card */}
          <div className="kb-panel rounded-2xl p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                Select Champion Hero
              </span>
              <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                Lv.{heroLevel} · {heroDef.combatStyle === 'melee' ? 'Melee Tank' : 'Ranged Arcane'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {HERO_LIST.map((hero) => {
                const active = hero.id === selectedHeroId;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => selectHero(hero.id)}
                    className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                      active
                        ? 'border-amber-300 bg-amber-900/45 ring-1 ring-amber-300/60'
                        : 'border-amber-500/25 bg-black/35 hover:border-amber-400/60'
                    }`}
                  >
                    <AssetIcon
                      src={`/assets/portraits/${hero.id}.png`}
                      fallbackSrc={`/assets/units/hero_${hero.id}.png`}
                      alt={hero.name}
                      className="h-12 w-12 shrink-0 rounded-xl border-2 border-amber-400/60 bg-stone-950 object-cover shadow-md"
                      fallback={<Shield className="h-8 w-8 text-amber-300" />}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-display text-xs font-bold text-amber-100">
                        {hero.name}
                      </div>
                      <div className="truncate text-[10px] text-amber-200/70">{hero.title}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Hero Stats + Skill Preview */}
            <div className="mt-2.5 rounded-xl bg-black/35 p-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span className="text-emerald-300">HP {heroLevelStats.maxHp}</span>
                <span className="text-amber-300">DMG {heroLevelStats.damage}</span>
                <span className="text-sky-300">
                  {heroDef.canHitAir ? 'Hits Air' : `Blocks ${heroDef.blockCount}`}
                </span>
              </div>
              <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-100/85">
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>
                  <strong className="text-amber-200">{heroDef.skill.name}:</strong>{' '}
                  {heroDef.skill.description}
                </span>
              </div>
            </div>
          </div>

          {/* Start Battle CTA */}
          <button
            type="button"
            disabled={!isSelectedUnlocked}
            onClick={() => {
              haptics.impactHeavy();
              onStartBattle(selectedMap.id);
            }}
            className="kb-btn-gold flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-3 font-display text-base font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSelectedUnlocked ? (
              <>
                <Play className="h-5 w-5 fill-stone-950" />
                Defend {selectedMap.name}
              </>
            ) : (
              <>
                <Lock className="h-5 w-5" />
                Complete Previous Stage to Unlock
              </>
            )}
          </button>
        </section>
      </main>
    </div>
  );
};
