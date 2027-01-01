import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bomb,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Crosshair,
  Crown,
  Eye,
  Flame,
  FlaskConical,
  Heart,
  Lock,
  MapPin,
  Search,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  CAMPAIGN_MAPS,
  CAMPAIGN_REGIONS,
  ENEMIES,
  ENEMY_LIST,
  getTowerTotalInvestedCost,
  HERO_LIST,
  HEROES,
  isHeroUnlocked,
  REGIONS,
  SPELL_LIST,
  SYNERGIES,
  SYNERGY_LIST,
  TOWER_LIST,
  TOWERS,
  type ElementalSynergyId,
  type EnemyId,
  type HeroId,
  type MapLandmarkKind,
  type RegionId,
  type TowerBaseType,
  type TowerDefinition,
  type TowerId,
} from '@kingdom-bastion/shared';
import {
  getEnemyText as getEnemyTextForLang,
  getHeroText as getHeroTextForLang,
  getLandmarkText as getLandmarkTextForLang,
  getRegionText as getRegionTextForLang,
  getSpellText as getSpellTextForLang,
  getSynergyText as getSynergyTextForLang,
  getTowerText as getTowerTextForLang,
  useI18n,
  type UiStringKey,
} from '../../i18n';
import { useProfileStore } from '../../state';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface CodexScreenProps {
  onBack: () => void;
  isOverlay?: boolean;
}

type LibraryTab = 'towers' | 'heroes' | 'enemies' | 'synergies' | 'spells_landmarks';

const TOWER_LINES: Array<{
  baseType: TowerBaseType;
  labelKey: UiStringKey;
  icon: React.ReactNode;
}> = [
  {
    baseType: 'archer',
    labelKey: 'towerLine.archer',
    icon: <Crosshair className="h-3.5 w-3.5 text-emerald-300" />,
  },
  {
    baseType: 'barracks',
    labelKey: 'towerLine.barracks',
    icon: <Shield className="h-3.5 w-3.5 text-sky-300" />,
  },
  {
    baseType: 'mage',
    labelKey: 'towerLine.mage',
    icon: <Sparkles className="h-3.5 w-3.5 text-violet-300" />,
  },
  {
    baseType: 'artillery',
    labelKey: 'towerLine.artillery',
    icon: <Bomb className="h-3.5 w-3.5 text-orange-300" />,
  },
  {
    baseType: 'frost',
    labelKey: 'towerLine.frost',
    icon: <Snowflake className="h-3.5 w-3.5 text-cyan-300" />,
  },
  {
    baseType: 'tesla',
    labelKey: 'towerLine.tesla',
    icon: <Zap className="h-3.5 w-3.5 text-indigo-300" />,
  },
  {
    baseType: 'alchemist',
    labelKey: 'towerLine.alchemist',
    icon: <FlaskConical className="h-3.5 w-3.5 text-lime-300" />,
  },
  {
    baseType: 'sun',
    labelKey: 'towerLine.sun',
    icon: <Sun className="h-3.5 w-3.5 text-amber-300" />,
  },
];

const ENEMY_COUNTER_TOWERS: Record<EnemyId, TowerId[]> = {
  goblin: ['artillery_1', 'barracks_1', 'tesla_1'],
  wolf: ['barracks_2', 'frost_1', 'archer_2'],
  orc_knight: ['mage_1', 'sun_1', 'alchemist_1'],
  golem: ['mage_4a', 'sun_4a', 'alchemist_4a'],
  dark_acolyte: ['archer_2', 'artillery_2', 'barracks_2'],
  wraith: ['archer_3', 'archer_4a', 'sun_3'],
  harpy: ['archer_2', 'tesla_2', 'frost_2'],
  wyvern: ['archer_4a', 'tesla_4a', 'sun_4a'],
  shaman: ['archer_4a', 'alchemist_4a', 'artillery_3'],
  necromancer: ['artillery_4a', 'tesla_4a', 'alchemist_4b'],
  boss_warlord: ['sun_4a', 'mage_4a', 'barracks_4a', 'frost_4a'],
  forest_troll: ['alchemist_2', 'sun_2', 'artillery_2'],
  goblin_sapper: ['frost_1', 'artillery_1', 'tesla_1'],
  bog_stalker: ['archer_2', 'alchemist_2', 'barracks_2'],
  plague_toad: ['mage_2', 'sun_2', 'frost_2'],
  frost_yeti: ['mage_3', 'sun_3', 'alchemist_3'],
  ice_banshee: ['archer_3', 'sun_3', 'alchemist_3'],
  magma_hound: ['archer_3', 'frost_3', 'barracks_3'],
  ember_brute: ['sun_4a', 'alchemist_4a', 'frost_4a'],
  obsidian_knight: ['sun_4a', 'mage_4a', 'frost_4a'],
  void_drake: ['sun_4a', 'archer_4a', 'tesla_4a'],
};

const SYNERGY_RECIPE_ICONS: Record<
  ElementalSynergyId,
  Array<{ label: string; src: string; fallbackSrc?: string }>
> = {
  shatter: [
    { label: 'Frost Spire', src: '/assets/towers/frost_4a.png' },
    { label: 'Artillery / Rime Lancer', src: '/assets/towers/artillery_4a.png' },
  ],
  superconduct: [
    { label: 'Plague Alchemist / Venom', src: '/assets/towers/alchemist_4a.png' },
    { label: 'Storm Conduit / Tesla', src: '/assets/towers/tesla_4a.png' },
  ],
  inferno: [
    { label: 'Wildfire / Hellfire', src: '/assets/towers/alchemist_4b.png' },
    { label: 'Sun Sanctum / Arcane', src: '/assets/towers/sun_4a.png' },
  ],
  holy_rally: [
    { label: 'Paladin Keep', src: '/assets/towers/barracks_4a.png' },
    {
      label: 'Sun Sanctum / Sir Roland',
      src: '/assets/towers/sun_4b.png',
      fallbackSrc: '/assets/portraits/sir_roland.png',
    },
  ],
};

const LANDMARK_ASSETS: Record<MapLandmarkKind, { src: string; tintClass: string }> = {
  scout_windmill: { src: '/assets/landmarks/scout_windmill.png', tintClass: '' },
  bog_snare: { src: '/assets/landmarks/rune_shrine.png', tintClass: 'hue-rotate-[65deg] saturate-125' },
  avalanche: { src: '/assets/landmarks/rune_shrine.png', tintClass: 'hue-rotate-[165deg] brightness-110' },
  magma_geyser: { src: '/assets/landmarks/rune_shrine.png', tintClass: 'hue-rotate-[-25deg] saturate-150' },
  royal_ballista: { src: '/assets/landmarks/royal_ballista.png', tintClass: '' },
};

function getTowerSynergies(tower: TowerDefinition): ElementalSynergyId[] {
  const result: ElementalSynergyId[] = [];
  if (
    tower.baseType === 'frost' ||
    tower.id === 'mage_4b' ||
    tower.id === 'archer_4a' ||
    (tower.baseType === 'artillery' && tower.id !== 'artillery_4b')
  ) {
    result.push('shatter');
  }
  if (
    tower.baseType === 'tesla' ||
    tower.baseType === 'alchemist' ||
    tower.baseType === 'frost' ||
    tower.id === 'archer_4b' ||
    tower.id === 'artillery_4b'
  ) {
    result.push('superconduct');
  }
  if (
    tower.id === 'artillery_4a' ||
    tower.id === 'mage_4a' ||
    tower.id === 'alchemist_4b' ||
    tower.baseType === 'sun'
  ) {
    result.push('inferno');
  }
  if (tower.id === 'barracks_4a' || tower.baseType === 'mage' || tower.baseType === 'sun') {
    result.push('holy_rally');
  }
  return result;
}

function getTowerSpecialBadges(tower: TowerDefinition, isVi: boolean): string[] {
  const badges: string[] = [];
  const s = tower.special;
  if (!s) return badges;
  if (s.critChance) {
    badges.push(
      isVi
        ? `${Math.round(s.critChance * 100)}% Chí Mạng (${s.critMultiplier ?? 2}×)`
        : `${Math.round(s.critChance * 100)}% Crit (${s.critMultiplier ?? 2}×)`,
    );
  }
  if (s.armorPierce) {
    badges.push(
      isVi
        ? `Xuyên ${Math.round(s.armorPierce * 100)}% Phòng Thủ`
        : `Pierces ${Math.round(s.armorPierce * 100)}% Defense`,
    );
  }
  if (s.poisonDps) {
    badges.push(
      isVi
        ? `Độc ${s.poisonDps} Sát Thương Chuẩn/s (${s.poisonDuration ?? 4}s)`
        : `Poison ${s.poisonDps} True DPS (${s.poisonDuration ?? 4}s)`,
    );
  }
  if (s.burnDps) {
    badges.push(
      isVi
        ? `Thiêu Đốt ${s.burnDps} DPS (${s.burnDuration ?? 4}s)`
        : `Burn ${s.burnDps} DPS (${s.burnDuration ?? 4}s)`,
    );
  }
  if (s.slowFactor) {
    badges.push(
      isVi
        ? `Làm Chậm ${Math.round(s.slowFactor * 100)}% (${s.slowDuration ?? 2.5}s)`
        : `Slow ${Math.round(s.slowFactor * 100)}% (${s.slowDuration ?? 2.5}s)`,
    );
  }
  if (s.splashRadius) {
    badges.push(isVi ? `Nổ Lan ${s.splashRadius}px` : `Splash ${s.splashRadius}px AOE`);
  }
  if (s.chainCount) {
    badges.push(
      isVi
        ? `Sét Dây Chuyền ×${s.chainCount} (${s.chainRange ?? 115}px)`
        : `Chain Lightning ×${s.chainCount} (${s.chainRange ?? 115}px)`,
    );
  }
  if (s.executeChance) {
    badges.push(
      isVi
        ? `${Math.round(s.executeChance * 100)}% Kết Liễu Tức Thì`
        : `${Math.round(s.executeChance * 100)}% Instant Execute`,
    );
  }
  if (s.bonusGoldOnKill) {
    badges.push(
      isVi ? `+${s.bonusGoldOnKill}g Cướp Vàng` : `+${s.bonusGoldOnKill}g Plunder on Kill`,
    );
  }
  return badges;
}

export const CodexScreen: React.FC<CodexScreenProps> = ({ onBack, isOverlay = false }) => {
  const [tab, setTab] = useState<LibraryTab>('towers');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTowerId, setSelectedTowerId] = useState<TowerId>('archer_1');
  const [selectedHeroId, setSelectedHeroId] = useState<HeroId>('sir_roland');
  const [heroPreviewLevel, setHeroPreviewLevel] = useState<number>(1);
  const [selectedEnemyId, setSelectedEnemyId] = useState<EnemyId>('goblin');
  const [enemyRegionFilter, setEnemyRegionFilter] = useState<'all' | RegionId>('all');

  const {
    t,
    isVi,
    getTowerText,
    getHeroText,
    getEnemyText,
    getRegionText,
    getLandmarkText,
    getSynergyText,
    getSpellText,
  } = useI18n();

  useEffect(() => {
    if (!isOverlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOverlay, onBack]);

  const save = useProfileStore((s) => s.save);
  const discovered = save.profile.discoveredEnemies ?? [];
  const totalStars = save.profile.totalStarsEarned;

  const q = searchQuery.trim().toLowerCase();

  // Quick Search filters against BOTH English and Vietnamese names/descriptions!
  const filteredTowers = useMemo(() => {
    if (!q) return TOWER_LIST;
    return TOWER_LIST.filter((tower) => {
      const en = getTowerTextForLang(tower.id, 'en');
      const vi = getTowerTextForLang(tower.id, 'vi');
      return (
        en.name.toLowerCase().includes(q) ||
        en.description.toLowerCase().includes(q) ||
        vi.name.toLowerCase().includes(q) ||
        vi.description.toLowerCase().includes(q) ||
        tower.baseType.toLowerCase().includes(q) ||
        tower.damageType.toLowerCase().includes(q)
      );
    });
  }, [q]);

  const filteredHeroes = useMemo(() => {
    if (!q) return HERO_LIST;
    return HERO_LIST.filter((hero) => {
      const en = getHeroTextForLang(hero.id, 'en');
      const vi = getHeroTextForLang(hero.id, 'vi');
      return (
        en.name.toLowerCase().includes(q) ||
        en.title.toLowerCase().includes(q) ||
        en.description.toLowerCase().includes(q) ||
        en.skillName.toLowerCase().includes(q) ||
        vi.name.toLowerCase().includes(q) ||
        vi.title.toLowerCase().includes(q) ||
        vi.description.toLowerCase().includes(q) ||
        vi.skillName.toLowerCase().includes(q)
      );
    });
  }, [q]);

  const filteredEnemies = useMemo(() => {
    const byRegion =
      enemyRegionFilter === 'all'
        ? ENEMY_LIST
        : ENEMY_LIST.filter((enemy) => enemy.nativeRegion === enemyRegionFilter);
    if (!q) return byRegion;
    return byRegion.filter((enemy) => {
      const en = getEnemyTextForLang(enemy.id, 'en');
      const vi = getEnemyTextForLang(enemy.id, 'vi');
      const regEn = enemy.nativeRegion ? getRegionTextForLang(enemy.nativeRegion, 'en').name : '';
      const regVi = enemy.nativeRegion ? getRegionTextForLang(enemy.nativeRegion, 'vi').name : '';
      return (
        en.name.toLowerCase().includes(q) ||
        en.description.toLowerCase().includes(q) ||
        vi.name.toLowerCase().includes(q) ||
        vi.description.toLowerCase().includes(q) ||
        regEn.toLowerCase().includes(q) ||
        regVi.toLowerCase().includes(q) ||
        enemy.traits.some((tr) => tr.replace('_', ' ').includes(q))
      );
    });
  }, [q, enemyRegionFilter]);

  const filteredSynergies = useMemo(() => {
    if (!q) return SYNERGY_LIST;
    return SYNERGY_LIST.filter((syn) => {
      const en = getSynergyTextForLang(syn.id, 'en');
      const vi = getSynergyTextForLang(syn.id, 'vi');
      return (
        en.name.toLowerCase().includes(q) ||
        en.title.toLowerCase().includes(q) ||
        en.triggerSummary.toLowerCase().includes(q) ||
        en.bonusDescription.toLowerCase().includes(q) ||
        vi.name.toLowerCase().includes(q) ||
        vi.title.toLowerCase().includes(q) ||
        vi.triggerSummary.toLowerCase().includes(q) ||
        vi.bonusDescription.toLowerCase().includes(q)
      );
    });
  }, [q]);

  // Deduplicate the 5 iconic interactive landmarks by kind, showing their Region
  const landmarksList = useMemo(() => {
    const seen = new Set<MapLandmarkKind>();
    const unique: Array<{
      regionId: RegionId;
      regionOrder: number;
      romanNumeral: string;
      landmark: NonNullable<(typeof CAMPAIGN_MAPS)[number]['landmark']>;
    }> = [];
    for (const m of CAMPAIGN_MAPS) {
      if (!m.landmark || seen.has(m.landmark.kind)) continue;
      seen.add(m.landmark.kind);
      const reg = REGIONS[m.regionId];
      unique.push({
        regionId: m.regionId,
        regionOrder: reg?.order ?? 1,
        romanNumeral: reg?.romanNumeral ?? 'I',
        landmark: m.landmark,
      });
    }
    return unique;
  }, []);

  const filteredSpells = useMemo(() => {
    if (!q) return SPELL_LIST;
    return SPELL_LIST.filter((spell) => {
      const en = getSpellTextForLang(spell.id, 'en');
      const vi = getSpellTextForLang(spell.id, 'vi');
      return (
        en.name.toLowerCase().includes(q) ||
        en.description.toLowerCase().includes(q) ||
        vi.name.toLowerCase().includes(q) ||
        vi.description.toLowerCase().includes(q)
      );
    });
  }, [q]);

  const filteredLandmarks = useMemo(() => {
    if (!q) return landmarksList;
    return landmarksList.filter((item) => {
      const enLm = getLandmarkTextForLang(item.landmark.kind, 'en');
      const viLm = getLandmarkTextForLang(item.landmark.kind, 'vi');
      const enReg = getRegionTextForLang(item.regionId, 'en');
      const viReg = getRegionTextForLang(item.regionId, 'vi');
      return (
        enLm.name.toLowerCase().includes(q) ||
        enLm.description.toLowerCase().includes(q) ||
        viLm.name.toLowerCase().includes(q) ||
        viLm.description.toLowerCase().includes(q) ||
        enReg.name.toLowerCase().includes(q) ||
        viReg.name.toLowerCase().includes(q)
      );
    });
  }, [q, landmarksList]);

  const activeTower =
    filteredTowers.find((tw) => tw.id === selectedTowerId) ??
    filteredTowers[0] ??
    TOWERS[selectedTowerId];
  const activeTowerLoc = getTowerText(activeTower.id);
  const activeTowerLine = TOWER_LIST.filter((tw) => tw.baseType === activeTower.baseType);
  const activeTowerTotalInvested = getTowerTotalInvestedCost(activeTower.id);
  const activeTowerSpecials = getTowerSpecialBadges(activeTower, isVi);
  const activeTowerSynergies = getTowerSynergies(activeTower);

  const activeHero =
    filteredHeroes.find((h) => h.id === selectedHeroId) ??
    filteredHeroes[0] ??
    HEROES[selectedHeroId];
  const activeHeroLoc = getHeroText(activeHero.id);
  const activeHeroUnlocked = isHeroUnlocked(activeHero.id, totalStars);
  const activeHeroStats =
    activeHero.levels[Math.max(0, Math.min(activeHero.levels.length - 1, heroPreviewLevel - 1))];

  const activeEnemy =
    filteredEnemies.find((e) => e.id === selectedEnemyId) ??
    filteredEnemies[0] ??
    ENEMIES[selectedEnemyId];
  const activeEnemyLoc = getEnemyText(activeEnemy.id);
  const activeEnemyDiscovered = discovered.includes(activeEnemy.id);
  const activeEnemyCounters = ENEMY_COUNTER_TOWERS[activeEnemy.id] ?? [];

  const tabs: Array<{ id: LibraryTab; label: string; count: number }> = [
    { id: 'towers', label: t('codex.tab.towers'), count: TOWER_LIST.length },
    { id: 'heroes', label: t('codex.tab.heroes'), count: HERO_LIST.length },
    { id: 'enemies', label: t('codex.tab.enemies'), count: ENEMY_LIST.length },
    { id: 'synergies', label: t('codex.tab.synergies'), count: SYNERGY_LIST.length },
    {
      id: 'spells_landmarks',
      label: t('codex.tab.spellsLandmarks'),
      count: SPELL_LIST.length + landmarksList.length,
    },
  ];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#1a130c] via-[#130f0a] to-[#0d0a07] text-amber-50">
      {/* Header + Search */}
      <header className="flex shrink-0 flex-col gap-2 border-b border-amber-500/25 bg-black/55 px-3 py-2 safe-top safe-left safe-right sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onBack();
              }}
              className="kb-btn-stone flex h-10 w-10 items-center justify-center rounded-xl"
              aria-label={isOverlay ? t('common.close') : t('common.back')}
            >
              {isOverlay ? <X className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
            </button>
            <div>
              <h1 className="flex items-center gap-1.5 font-display text-sm font-black uppercase tracking-wider text-amber-200 sm:text-lg">
                <BookOpen className="h-4 w-4 text-amber-400 sm:h-5 sm:w-5" />
                {t('codex.title')}
              </h1>
              <p className="hidden lg:block text-[11px] text-amber-200/70">
                {t('codex.subtitle')}
              </p>
            </div>
          </div>

          {/* Bulletproof Flex Search Bar */}
          <div className="kb-library-search">
            <Search className="h-3.5 w-3.5 shrink-0 text-amber-300/75" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('codex.searchPlaceholder')}
              aria-label={t('codex.title')}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-amber-300/80 hover:text-amber-100"
                aria-label={t('common.close')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 5 Interactive Tabs */}
        <nav className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => {
                haptics.impactLight();
                setTab(tb.id);
              }}
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                tab === tb.id
                  ? 'kb-btn-gold'
                  : 'border border-amber-500/25 bg-stone-900/75 text-amber-200/85 hover:border-amber-400/60'
              }`}
            >
              <span>{tb.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                  tab === tb.id
                    ? 'bg-stone-950/25 text-stone-950'
                    : 'bg-black/45 text-amber-300/90'
                }`}
              >
                {tb.count}
              </span>
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="min-h-0 flex-1 overflow-hidden p-2.5 safe-bottom safe-left safe-right sm:p-3.5">
        {/* ================= TAB 1: TOWERS (20) ================= */}
        {tab === 'towers' && (
          <div className="kb-library-split kb-library-split--wide-list">
            <aside className="kb-panel min-w-0 min-h-0 overflow-y-auto kb-scroll rounded-2xl p-2.5">
              {filteredTowers.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-400">{t('codex.noResults')}</p>
              ) : (
                <div className="space-y-3">
                  {TOWER_LINES.map((line) => {
                    const items = filteredTowers.filter((tw) => tw.baseType === line.baseType);
                    if (items.length === 0) return null;
                    return (
                      <div key={line.baseType}>
                        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-black uppercase tracking-wider text-amber-300/85">
                          {line.icon}
                          <span>{t(line.labelKey)}</span>
                        </div>
                        <div className="space-y-1">
                          {items.map((tower) => {
                            const selected = activeTower.id === tower.id;
                            const loc = getTowerText(tower.id);
                            return (
                              <button
                                key={tower.id}
                                type="button"
                                onClick={() => {
                                  haptics.impactLight();
                                  setSelectedTowerId(tower.id);
                                }}
                                className={`flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                                  selected
                                    ? 'border-amber-300 bg-amber-900/45 shadow-md'
                                    : 'border-amber-500/15 bg-black/30 hover:border-amber-400/50'
                                }`}
                              >
                                <AssetIcon
                                  src={`/assets/towers/${tower.id}.png`}
                                  alt={loc.name}
                                  className="h-9 w-9 shrink-0 object-contain"
                                  fallback={<Shield className="h-6 w-6 text-amber-300" />}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="truncate font-display text-xs font-bold text-amber-100">
                                    {loc.name}
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] text-amber-200/70">
                                    <span className="font-mono font-bold text-amber-300">
                                      T{tower.tier}
                                      {tower.id.endsWith('a')
                                        ? 'A'
                                        : tower.id.endsWith('b')
                                          ? 'B'
                                          : ''}
                                    </span>
                                    <span>
                                      {tower.canHitAir
                                        ? t('codex.targetsAirGround')
                                        : t('codex.targetsGroundOnly')}
                                    </span>
                                  </div>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-xs font-extrabold text-amber-300">
                                  <Coins className="h-3 w-3" />
                                  {tower.cost}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>

            <section className="kb-panel min-w-0 min-h-0 overflow-y-auto kb-scroll rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center gap-3 border-b border-amber-500/25 pb-3">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-2 border-amber-400/50 bg-gradient-to-b from-stone-800/80 to-black/70 p-1.5 shadow-lg sm:h-28 sm:w-28">
                  <AssetIcon
                    src={`/assets/towers/${activeTower.id}.png`}
                    alt={activeTowerLoc.name}
                    className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)]"
                    fallback={<Shield className="h-12 w-12 text-amber-300" />}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-amber-500/25 px-2 py-0.5 font-mono text-[11px] font-black text-amber-300">
                      {t('common.tier', { tier: activeTower.tier })}
                      {activeTower.id.endsWith('a')
                        ? 'A'
                        : activeTower.id.endsWith('b')
                          ? 'B'
                          : ''}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        activeTower.damageType === 'true'
                          ? 'border border-amber-300/70 bg-gradient-to-r from-amber-500/35 to-yellow-400/25 text-amber-100'
                          : activeTower.damageType === 'magic'
                            ? 'bg-violet-500/20 text-violet-200'
                            : 'bg-stone-700/80 text-stone-200'
                      }`}
                    >
                      {t(`damageType.${activeTower.damageType}`)}
                    </span>
                    <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                      {activeTower.canHitAir
                        ? t('codex.targetsAirGround')
                        : t('codex.targetsGroundOnly')}
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-lg font-black text-amber-100 sm:text-2xl">
                    {activeTowerLoc.name}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-amber-100/85">
                    {activeTowerLoc.description}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="rounded-xl bg-black/35 p-2.5">
                  <div className="text-[10px] uppercase text-amber-200/60">
                    {t('codex.stat.cost')}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-300">
                    {activeTower.cost}g{' '}
                    <span className="text-[10px] font-normal text-amber-200/65">
                      ({t('codex.stat.totalInvested')} {activeTowerTotalInvested}g)
                    </span>
                  </div>
                </div>

                {activeTower.garrison ? (
                  <>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.garrisonUnits')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-sky-200">
                        {activeTower.garrison.unitCount} × {activeTower.garrison.unitHp} HP
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.damage')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-200">
                        {activeTower.garrison.unitDamage} / {activeTower.garrison.unitAttackCooldown}s
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.armor')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-300">
                        {Math.round(activeTower.garrison.unitArmor * 100)}%
                        {activeTower.garrison.unitDodge
                          ? ` · ${Math.round(activeTower.garrison.unitDodge * 100)}% ${isVi ? 'Né' : 'Dodge'}`
                          : ''}
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.respawn')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-100">
                        {activeTower.garrison.respawnTime}s
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.range')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-sky-300">
                        {activeTower.range}px
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.damage')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-200">
                        {activeTower.damage}
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.attackRate')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-300">
                        {activeTower.attackRate.toFixed(2)}/s
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">DPS</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-orange-300">
                        {(activeTower.damage * activeTower.attackRate).toFixed(1)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {t('codex.stat.range')}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-sky-300">
                        {activeTower.range}px
                      </div>
                    </div>
                    <div className="rounded-xl bg-black/35 p-2.5">
                      <div className="text-[10px] uppercase text-amber-200/60">
                        {isVi ? 'Hoàn Vàng (75%)' : 'Sell Refund (75%)'}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-300">
                        +{Math.floor(activeTowerTotalInvested * 0.75)}g
                      </div>
                    </div>
                  </>
                )}
              </div>

              {activeTowerSpecials.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300/80">
                    {t('codex.specialAbilities')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeTowerSpecials.map((badge) => (
                      <span
                        key={badge}
                        className="rounded-lg border border-amber-400/40 bg-amber-950/50 px-2.5 py-1 text-xs font-bold text-amber-200"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-3.5">
                <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300/80">
                  {t('codex.upgradePath')}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeTowerLine.map((step) => {
                    const isCurrent = step.id === activeTower.id;
                    const stepLoc = getTowerText(step.id);
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => {
                          haptics.impactLight();
                          setSelectedTowerId(step.id);
                        }}
                        className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                          isCurrent
                            ? 'border-amber-300 bg-amber-500/25 text-amber-100 ring-1 ring-amber-300/60'
                            : 'border-amber-500/25 bg-black/40 text-amber-200/80 hover:border-amber-400'
                        }`}
                      >
                        <span className="font-mono text-[10px] text-amber-300">
                          T{step.tier}
                          {step.id.endsWith('a') ? 'A' : step.id.endsWith('b') ? 'B' : ''}
                        </span>
                        <span>{stepLoc.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeTowerSynergies.length > 0 && (
                <div className="mt-3.5">
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-300/85">
                    {t('codex.synergyLinks')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeTowerSynergies.map((synId) => {
                      const syn = SYNERGIES[synId];
                      const synLoc = getSynergyText(synId);
                      return (
                        <button
                          key={synId}
                          type="button"
                          onClick={() => {
                            haptics.impactLight();
                            setTab('synergies');
                          }}
                          style={{ borderColor: `${syn.accentColor}88` }}
                          className="flex items-center gap-2 rounded-xl border bg-black/40 px-3 py-1.5 text-left text-xs transition hover:brightness-110"
                        >
                          <Zap style={{ color: syn.accentColor }} className="h-4 w-4 shrink-0" />
                          <div>
                            <div
                              style={{ color: syn.accentColor }}
                              className="font-display font-bold"
                            >
                              {synLoc.name}
                            </div>
                            <div className="text-[10px] text-amber-100/75">
                              {synLoc.bonusDescription}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================= TAB 2: HEROES (3) ================= */}
        {tab === 'heroes' && (
          <div className="kb-library-split">
            <aside className="kb-panel min-w-0 min-h-0 overflow-y-auto kb-scroll rounded-2xl p-2.5">
              {filteredHeroes.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-400">{t('codex.noResults')}</p>
              ) : (
                <div className="space-y-2">
                  {filteredHeroes.map((hero) => {
                    const selected = activeHero.id === hero.id;
                    const unlocked = isHeroUnlocked(hero.id, totalStars);
                    const hLoc = getHeroText(hero.id);
                    return (
                      <button
                        key={hero.id}
                        type="button"
                        onClick={() => {
                          haptics.impactLight();
                          setSelectedHeroId(hero.id);
                        }}
                        className={`flex min-h-[68px] w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                          selected
                            ? 'border-amber-300 bg-amber-900/45 shadow-lg'
                            : 'border-amber-500/20 bg-black/30 hover:border-amber-400/55'
                        }`}
                      >
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-amber-400/60 bg-stone-950">
                          <AssetIcon
                            src={`/assets/portraits/${hero.id}.png`}
                            fallbackSrc={`/assets/units/hero_${hero.id}.png`}
                            alt={hLoc.name}
                            className="h-full w-full object-cover"
                            fallback={<Crown className="m-auto h-7 w-7 text-amber-300" />}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-sm font-black text-amber-100">
                            {hLoc.name}
                          </div>
                          <div className="truncate text-[11px] text-amber-200/75">{hLoc.title}</div>
                          <div className="mt-1">
                            {unlocked ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                {t('common.unlocked')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                <Lock className="h-3 w-3" />
                                {t('worldMap.heroUnlockAt', { stars: hero.unlockStars ?? 6 })}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            <section className="kb-panel min-w-0 min-h-0 overflow-y-auto kb-scroll rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-start gap-3.5 border-b border-amber-500/25 pb-3.5">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-300/80 bg-stone-950 shadow-xl sm:h-32 sm:w-32">
                  <AssetIcon
                    src={`/assets/portraits/${activeHero.id}.png`}
                    fallbackSrc={`/assets/units/hero_${activeHero.id}.png`}
                    alt={activeHeroLoc.name}
                    className="h-full w-full object-cover"
                    fallback={<Crown className="m-auto h-12 w-12 text-amber-300" />}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-amber-500/25 px-2 py-0.5 text-[10px] font-black uppercase text-amber-200">
                      {activeHeroLoc.styleLabel}
                    </span>
                    <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                      {activeHero.canHitAir
                        ? t('codex.targetsAirGround')
                        : `${t('codex.stat.block')} ${activeHero.blockCount}`}
                    </span>
                    {activeHeroUnlocked ? (
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        {t('common.unlocked')}
                      </span>
                    ) : (
                      <span className="rounded-md bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {t('codex.unlockCondition', { stars: activeHero.unlockStars ?? 6 })} (
                        {totalStars}/{activeHero.unlockStars ?? 6}★)
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 font-display text-xl font-black text-amber-100 sm:text-2xl">
                    {activeHeroLoc.name}
                  </h2>
                  <p className="text-xs font-semibold text-amber-300/85">{activeHeroLoc.title}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-amber-100/85">
                    {activeHeroLoc.lore}
                  </p>
                </div>
              </div>

              {/* Interactive Level 1-10 Slider */}
              <div className="mt-3 rounded-2xl border border-amber-500/30 bg-black/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-xs font-black uppercase tracking-wider text-amber-200">
                    {t('codex.heroLevelSlider')} — {t('common.levelShort', { level: heroPreviewLevel })}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 5, 10].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setHeroPreviewLevel(lv)}
                        className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                          heroPreviewLevel === lv
                            ? 'bg-amber-400 text-stone-950'
                            : 'bg-stone-800 text-amber-200 hover:bg-stone-700'
                        }`}
                      >
                        {t('common.levelShort', { level: lv })}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="range"
                  min={1}
                  max={10}
                  value={heroPreviewLevel}
                  onChange={(e) => setHeroPreviewLevel(Number(e.target.value))}
                  aria-label={t('codex.heroLevelSlider')}
                  className="mt-2 h-2 w-full cursor-pointer accent-amber-400"
                />

                <div className="kb-library-stats-6 mt-2.5 text-center">
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">{t('codex.stat.hp')}</div>
                    <div className="font-mono text-sm font-extrabold text-emerald-300">
                      {activeHeroStats.maxHp}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">{t('codex.stat.damage')}</div>
                    <div className="font-mono text-sm font-extrabold text-amber-300">
                      {activeHeroStats.damage}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">{t('codex.stat.armor')}</div>
                    <div className="font-mono text-sm font-extrabold text-stone-200">
                      {Math.round(activeHeroStats.armor * 100)}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">{t('codex.stat.magicResist')}</div>
                    <div className="font-mono text-sm font-extrabold text-violet-300">
                      {Math.round(activeHeroStats.magicResist * 100)}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">{t('codex.stat.attackRate')}</div>
                    <div className="font-mono text-sm font-extrabold text-sky-300">
                      {activeHeroStats.attackRate}/s
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/45 p-2">
                    <div className="text-[10px] text-stone-400">XP</div>
                    <div className="font-mono text-sm font-extrabold text-amber-200">
                      {activeHeroStats.xpRequired}
                    </div>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-3 text-[11px] font-mono text-amber-200/75">
                  <span>
                    {t('codex.stat.speed')}: {activeHero.moveSpeed}
                  </span>
                  <span>
                    {t('codex.stat.range')}: {activeHero.attackRange}px
                  </span>
                  <span>
                    {t('codex.stat.respawn')}: {activeHero.respawnTime}s
                  </span>
                  <span>
                    {isVi ? 'Hồi Máu' : 'Regen'}: +{activeHero.outOfCombatRegen}/s
                  </span>
                </div>
              </div>

              {/* Active Ultimate Skill Card */}
              <div className="mt-3 rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-950/55 via-stone-900/80 to-black/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-amber-300" />
                    <span className="font-display text-sm font-black text-amber-200">
                      {t('codex.heroSignatureUlt')}: {activeHeroLoc.skillName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded bg-black/50 px-2 py-0.5 text-amber-300">
                      {t('codex.stat.cooldown')} {activeHero.skill.cooldown}s
                    </span>
                    <span className="rounded bg-black/50 px-2 py-0.5 text-sky-200">
                      {t('codex.stat.radius')} {activeHero.skill.radius}px
                    </span>
                    <span className="rounded bg-black/50 px-2 py-0.5 text-emerald-300">
                      {activeHero.skillTargeting === 'self'
                        ? isVi
                          ? 'Quanh Bản Thân'
                          : 'Self Aura'
                        : isVi
                          ? 'Chỉ Định Vùng'
                          : 'Ground Target'}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-amber-100/90">
                  {activeHeroLoc.skillDescription}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px] text-amber-300/90">
                  <span>
                    {isVi ? 'Hệ Số' : 'Power'}: {activeHero.skill.damageMultiplier}×
                  </span>
                  {activeHero.skill.healAmount && (
                    <span>
                      {isVi ? 'Hồi Máu' : 'Heal'}: +{activeHero.skill.healAmount} HP
                    </span>
                  )}
                  {activeHero.skill.slowFactor && (
                    <span>
                      {isVi ? 'Làm Chậm' : 'Slow'}: {Math.round(activeHero.skill.slowFactor * 100)}%
                      ({activeHero.skill.slowDuration}s)
                    </span>
                  )}
                  {activeHero.skill.burnDps && (
                    <span>
                      {isVi ? 'Thiêu Đốt' : 'Burn'}: {activeHero.skill.burnDps} DPS (
                      {activeHero.skill.burnDuration}s)
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5 text-xs text-emerald-200/95">
                <strong className="text-emerald-300">{t('codex.commanderTip')}:</strong>{' '}
                {activeHeroLoc.tip}
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 3: ENEMIES (21) ================= */}
        {tab === 'enemies' && (
          <div className="kb-library-split kb-library-split--wide-list">
            <aside className="kb-panel flex min-w-0 min-h-0 flex-col overflow-hidden rounded-2xl p-2.5">
              {/* Compact Region Filter Pills */}
              <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1 border-b border-amber-500/20 pb-2">
                <button
                  type="button"
                  onClick={() => {
                    haptics.impactLight();
                    setEnemyRegionFilter('all');
                  }}
                  className={`min-h-[28px] rounded-lg px-2 py-0.5 text-[10px] font-extrabold transition ${
                    enemyRegionFilter === 'all'
                      ? 'kb-btn-gold'
                      : 'border border-amber-500/25 bg-black/40 text-amber-200/85 hover:border-amber-400/60'
                  }`}
                >
                  {t('codex.allRegions')}
                </button>
                {CAMPAIGN_REGIONS.map((region) => {
                  const active = enemyRegionFilter === region.id;
                  const regName = getRegionText(region.id).name;
                  return (
                    <button
                      key={region.id}
                      type="button"
                      onClick={() => {
                        haptics.impactLight();
                        setEnemyRegionFilter(region.id);
                      }}
                      title={`${region.romanNumeral} · ${regName}`}
                      className={`min-h-[28px] min-w-[30px] rounded-lg px-2 py-0.5 font-display text-[10px] font-black transition ${
                        active
                          ? 'kb-btn-gold'
                          : 'border border-amber-500/25 bg-black/40 text-amber-200/85 hover:border-amber-400/60'
                      }`}
                    >
                      {region.romanNumeral}
                    </button>
                  );
                })}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto kb-scroll pr-0.5">
                {filteredEnemies.length === 0 ? (
                  <p className="py-8 text-center text-xs text-stone-400">{t('codex.noResults')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredEnemies.map((enemy) => {
                      const selected = activeEnemy.id === enemy.id;
                      const met = discovered.includes(enemy.id);
                      const eLoc = getEnemyText(enemy.id);
                      const nativeReg = enemy.nativeRegion ? REGIONS[enemy.nativeRegion] : null;
                      return (
                        <button
                          key={enemy.id}
                          type="button"
                          onClick={() => {
                            haptics.impactLight();
                            setSelectedEnemyId(enemy.id);
                          }}
                          className={`flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                            selected
                              ? 'border-amber-300 bg-amber-900/45 shadow-md'
                              : 'border-amber-500/15 bg-black/30 hover:border-amber-400/50'
                          }`}
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-amber-500/30 bg-black/50">
                            <AssetIcon
                              src={
                                enemy.id === 'boss_warlord'
                                  ? '/assets/portraits/boss_warlord.png'
                                  : `/assets/units/enemy_${enemy.id}.png`
                              }
                              fallbackSrc={`/assets/units/enemy_${enemy.id}.png`}
                              alt={eLoc.name}
                              className="h-9 w-9 object-contain"
                              fallback={<Skull className="h-5 w-5 text-red-400" />}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-xs font-bold text-amber-100">
                              {eLoc.name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-amber-200/70">
                              <span className="text-rose-300">{enemy.maxHp} HP</span>
                              <span>·</span>
                              <span>+{enemy.goldReward}g</span>
                              {nativeReg && (
                                <span className="rounded bg-amber-500/20 px-1 py-0.2 font-display text-[9px] font-black text-amber-300">
                                  {nativeReg.romanNumeral}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                              met
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-stone-800 text-stone-400'
                            }`}
                          >
                            {met ? t('codex.encountered') : t('codex.notYetMet')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            <section className="kb-panel min-w-0 min-h-0 overflow-y-auto kb-scroll rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-start gap-3.5 border-b border-amber-500/25 pb-3">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-red-400/50 bg-gradient-to-b from-stone-800/80 to-black/80 p-1.5 shadow-lg sm:h-28 sm:w-28">
                  <AssetIcon
                    src={
                      activeEnemy.id === 'boss_warlord'
                        ? '/assets/portraits/boss_warlord.png'
                        : `/assets/units/enemy_${activeEnemy.id}.png`
                    }
                    fallbackSrc={`/assets/units/enemy_${activeEnemy.id}.png`}
                    alt={activeEnemyLoc.name}
                    className={`h-full w-full ${
                      activeEnemy.id === 'boss_warlord' ? 'object-cover rounded-xl' : 'object-contain'
                    }`}
                    fallback={<Skull className="h-12 w-12 text-red-400" />}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        activeEnemyDiscovered
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      {activeEnemyDiscovered ? t('codex.encountered') : t('codex.notYetMet')}
                    </span>
                    {activeEnemy.nativeRegion && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        <MapPin className="h-3 w-3 text-amber-400" />
                        {t('codex.nativeRegion')}: {REGIONS[activeEnemy.nativeRegion].romanNumeral}{' '}
                        · {getRegionText(activeEnemy.nativeRegion).name}
                      </span>
                    )}
                    {activeEnemy.traits.map((trait) => (
                      <span
                        key={trait}
                        className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200"
                      >
                        {t(`trait.${trait}`)}
                      </span>
                    ))}
                  </div>
                  <h2 className="mt-1 font-display text-lg font-black text-amber-100 sm:text-2xl">
                    {activeEnemyLoc.name}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-amber-100/85">
                    {activeEnemyLoc.description}
                  </p>
                </div>
              </div>

              <div className="kb-library-stats-6 mt-3 text-center">
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.hp')}</div>
                  <div className="font-mono text-sm font-extrabold text-rose-300">
                    {activeEnemy.maxHp}
                  </div>
                </div>
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.armor')}</div>
                  <div className="font-mono text-sm font-extrabold text-stone-200">
                    {Math.round(activeEnemy.armor * 100)}%
                  </div>
                </div>
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.magicResist')}</div>
                  <div className="font-mono text-sm font-extrabold text-violet-300">
                    {Math.round(activeEnemy.magicResist * 100)}%
                  </div>
                </div>
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.speed')}</div>
                  <div className="font-mono text-sm font-extrabold text-sky-300">
                    {activeEnemy.speed}
                  </div>
                </div>
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.bounty')}</div>
                  <div className="font-mono text-sm font-extrabold text-amber-300">
                    +{activeEnemy.goldReward}g
                  </div>
                </div>
                <div className="rounded-xl bg-black/35 p-2">
                  <div className="text-[10px] text-stone-400">{t('codex.stat.livesCost')}</div>
                  <div className="inline-flex items-center gap-0.5 font-mono text-sm font-extrabold text-red-400">
                    <Heart className="h-3.5 w-3.5 fill-red-500 text-red-400" />
                    {activeEnemy.livesCost}
                  </div>
                </div>
              </div>

              {activeEnemy.ability && (
                <div className="mt-3 rounded-xl border border-red-400/40 bg-red-950/35 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs font-black uppercase text-red-200">
                    <span className="flex items-center gap-1.5">
                      <Swords className="h-4 w-4 text-red-400" />
                      {t('codex.enemyAbility')}:{' '}
                      {activeEnemy.ability.kind === 'heal_allies'
                        ? isVi
                          ? 'Huyết Thuật Hồi Phục'
                          : 'Blood Mend (AoE Heal)'
                        : activeEnemy.ability.kind === 'summon_minions'
                          ? isVi
                            ? 'Triệu Hồi Hắc Ám'
                            : 'Necrotic Summon'
                          : activeEnemy.id === 'boss_warlord'
                            ? isVi
                              ? 'Tiếng Hú, Choáng Tháp & Triệu Hồi'
                              : 'War Cry, Tower Stun & Summons'
                            : isVi
                              ? 'Tiếng Hú Tăng Tốc'
                              : 'War Cry Haste'}
                    </span>
                    <span className="font-mono text-[10px] text-amber-300">
                      CD {activeEnemy.ability.cooldown}s
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-amber-100/85">
                    {activeEnemy.ability.kind === 'heal_allies'
                      ? isVi
                        ? `Hồi +${activeEnemy.ability.value} HP cho toàn bộ đồng minh trong bán kính ${activeEnemy.ability.radius}px.`
                        : `Restores +${activeEnemy.ability.value} HP to all nearby enemies within ${activeEnemy.ability.radius}px.`
                      : activeEnemy.ability.kind === 'summon_minions'
                        ? isVi
                          ? `Triệu hồi ${activeEnemy.ability.value} Yêu Tinh Cướp Phá trực tiếp trên chiến trường.`
                          : `Conjures ${activeEnemy.ability.value} fresh Goblin Raiders right onto the lane.`
                        : activeEnemy.id === 'boss_warlord'
                          ? isVi
                            ? `Gầm vang tăng tốc đồng minh +${Math.round((activeEnemy.ability.value - 1) * 100)}%, làm choáng tháp phòng thủ gần đó và triệu hồi viện binh.`
                            : `Unleashes War Cry hastening nearby allies by ${Math.round((activeEnemy.ability.value - 1) * 100)}%, stuns nearby defense towers, and summons goblin reinforcements.`
                          : isVi
                            ? `Gầm vang tăng tốc toàn bộ đồng minh trong bán kính ${activeEnemy.ability.radius}px thêm +${Math.round((activeEnemy.ability.value - 1) * 100)}%.`
                            : `Rallies nearby enemies within ${activeEnemy.ability.radius}px, boosting their movement speed by +${Math.round((activeEnemy.ability.value - 1) * 100)}%.`}
                  </p>
                </div>
              )}

              <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3">
                <div className="text-xs font-bold text-emerald-300">
                  {activeEnemyLoc.counterTip}
                </div>
                {activeEnemyCounters.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-200/75">
                      {t('codex.counterTowers')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeEnemyCounters.map((tid) => {
                        const tLoc = getTowerText(tid);
                        return (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => {
                              haptics.impactLight();
                              setSelectedTowerId(tid);
                              setTab('towers');
                            }}
                            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-black/45 px-2.5 py-1 text-xs font-bold text-amber-100 transition hover:border-amber-300"
                          >
                            <AssetIcon
                              src={`/assets/towers/${tid}.png`}
                              alt={tLoc.name}
                              className="h-6 w-6 object-contain"
                            />
                            <span>{tLoc.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB 4: SYNERGIES (4) ================= */}
        {tab === 'synergies' && (
          <div className="mx-auto h-full max-w-6xl overflow-y-auto kb-scroll pr-0.5">
            {filteredSynergies.length === 0 ? (
              <p className="py-10 text-center text-xs text-stone-400">{t('codex.noResults')}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredSynergies.map((syn) => {
                  const synLoc = getSynergyText(syn.id);
                  const ingredients = SYNERGY_RECIPE_ICONS[syn.id];
                  return (
                    <article
                      key={syn.id}
                      style={{ borderColor: `${syn.accentColor}88` }}
                      className="kb-panel flex flex-col justify-between rounded-2xl border-2 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              style={{
                                borderColor: `${syn.accentColor}aa`,
                                backgroundColor: `${syn.accentColor}22`,
                              }}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                            >
                              <Zap style={{ color: syn.accentColor }} className="h-6 w-6" />
                            </div>
                            <div>
                              <h3
                                style={{ color: syn.accentColor }}
                                className="font-display text-base font-black uppercase tracking-wider"
                              >
                                {synLoc.name}
                              </h3>
                              <p className="text-xs font-semibold text-amber-200/80">
                                {synLoc.title}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-black/45 px-2 py-1">
                            {ingredients.map((ing, idx) => (
                              <React.Fragment key={ing.label}>
                                {idx > 0 && (
                                  <span className="font-mono text-xs font-black text-amber-400">
                                    +
                                  </span>
                                )}
                                <AssetIcon
                                  src={ing.src}
                                  fallbackSrc={ing.fallbackSrc}
                                  alt={ing.label}
                                  className="h-9 w-9 rounded-lg object-contain"
                                />
                              </React.Fragment>
                            ))}
                          </div>
                        </div>

                        <div className="mt-3 space-y-2 rounded-xl bg-black/35 p-3 text-xs">
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300/80">
                              {t('codex.synergyRecipe')}
                            </span>
                            <p className="mt-0.5 font-semibold text-amber-100">
                              {synLoc.triggerSummary}
                            </p>
                          </div>
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300/80">
                              {t('codex.synergyEffect')}
                            </span>
                            <p className="mt-0.5 text-amber-100/90">{synLoc.bonusDescription}</p>
                          </div>
                        </div>
                      </div>

                      <p className="mt-2.5 text-[11px] leading-snug text-sky-200/90">
                        <strong className="text-sky-300">{t('codex.placementTip')}:</strong>{' '}
                        {synLoc.placementTip}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 5: SPELLS & LANDMARKS (7) ================= */}
        {tab === 'spells_landmarks' && (
          <div className="mx-auto h-full max-w-6xl space-y-4 overflow-y-auto kb-scroll pr-0.5">
            {filteredSpells.length > 0 && (
              <section>
                <div className="mb-2 flex items-center gap-2 font-display text-xs font-black uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  {t('codex.spellsSection')} ({filteredSpells.length})
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {filteredSpells.map((spell) => {
                    const sLoc = getSpellText(spell.id);
                    return (
                      <article key={spell.id} className="kb-panel rounded-2xl p-3.5">
                        <div className="flex items-start gap-3">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-amber-400/50 bg-black/50 p-1.5">
                            <AssetIcon
                              src={`/assets/icons/${spell.id}.png`}
                              alt={sLoc.name}
                              className="h-full w-full object-contain"
                              fallback={<Flame className="h-7 w-7 text-amber-400" />}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <h3 className="font-display text-sm font-black text-amber-100">
                                {sLoc.name}
                              </h3>
                              <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                <Clock className="h-3 w-3" />
                                CD {spell.cooldown}s
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-amber-100/85">{sLoc.description}</p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-2 rounded-xl bg-black/35 px-3 py-2 font-mono text-[11px] text-amber-200/90">
                          <span>[{spell.id === 'reinforcements' ? 'Q' : 'W'}]</span>
                          <span>·</span>
                          <span>
                            {t('codex.stat.radius')}: {spell.targetRadius}px
                          </span>
                          {spell.summon && (
                            <>
                              <span>·</span>
                              <span className="text-sky-300">
                                {spell.summon.unitCount}× ({spell.summon.unitHp} HP,{' '}
                                {spell.summon.duration}s)
                              </span>
                            </>
                          )}
                          {spell.damage && (
                            <>
                              <span>·</span>
                              <span className="text-orange-300">
                                {spell.damage.meteorCount}× {spell.damage.damage} +{' '}
                                {spell.damage.burnDps} DPS
                              </span>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {filteredLandmarks.length > 0 && (
              <section>
                <div className="mb-2 flex items-center gap-2 font-display text-xs font-black uppercase tracking-wider text-amber-300">
                  <Compass className="h-4 w-4 text-amber-400" />
                  {t('codex.landmarksSection')} ({filteredLandmarks.length})
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredLandmarks.map(({ regionId, romanNumeral, landmark }) => {
                    const meta = LANDMARK_ASSETS[landmark.kind];
                    const lmLoc = getLandmarkText(landmark.kind);
                    const regLoc = getRegionText(regionId);
                    return (
                      <article
                        key={landmark.kind}
                        className="kb-panel flex flex-col justify-between rounded-2xl p-3.5"
                      >
                        <div>
                          <div className="flex items-start gap-3">
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-black/50 p-1">
                              <AssetIcon
                                src={meta.src}
                                alt={lmLoc.name}
                                className={`h-full w-full object-contain ${meta.tintClass}`}
                                fallback={<Wind className="h-8 w-8 text-amber-300" />}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-amber-300/80">
                                <MapPin className="h-3 w-3" />
                                {romanNumeral} · {regLoc.name}
                              </div>
                              <h3 className="font-display text-sm font-black text-amber-100">
                                {lmLoc.name}
                              </h3>
                              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[10px]">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-extrabold ${
                                    landmark.cost === 0
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                  }`}
                                >
                                  {landmark.cost === 0 ? t('common.free') : `${landmark.cost}g`}
                                </span>
                                <span className="rounded bg-black/45 px-1.5 py-0.5 text-sky-200">
                                  CD {landmark.cooldown}s
                                </span>
                                <span className="rounded bg-black/45 px-1.5 py-0.5 text-amber-200">
                                  {landmark.duration}s
                                </span>
                              </div>
                            </div>
                          </div>

                          <p className="mt-2 text-xs leading-snug text-amber-100/85">
                            {lmLoc.description}
                          </p>
                        </div>

                        <p className="mt-2.5 rounded-lg bg-black/35 p-2 text-[11px] leading-snug text-emerald-200/90">
                          <strong className="text-emerald-300">{t('codex.commanderTip')}:</strong>{' '}
                          {lmLoc.tip}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {filteredSpells.length === 0 && filteredLandmarks.length === 0 && (
              <p className="py-10 text-center text-xs text-stone-400">{t('codex.noResults')}</p>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
