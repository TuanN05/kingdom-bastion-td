import { useCallback, useEffect } from 'react';
import {
  ACHIEVEMENTS,
  ENEMIES,
  HEROES,
  MAPS,
  PROLOGUE_CHRONICLE,
  REGIONS,
  SPELLS,
  SYNERGIES,
  TECH_BRANCHES,
  TECH_TREE,
  TOWERS,
  type AchievementId,
  type BiomeTheme,
  type ElementalSynergyId,
  type EnemyId,
  type HeroId,
  type MapId,
  type MapLandmarkKind,
  type RegionId,
  type SpellId,
  type TechBranchId,
  type TechNodeId,
  type TowerId,
} from '@kingdom-bastion/shared';
import { useProfileStore } from '../state/useProfileStore.js';
import {
  ACHIEVEMENTS_VI,
  BIOME_LABELS_EN,
  BIOME_LABELS_VI,
  ENEMIES_VI,
  ENEMY_COUNTER_TIPS_EN,
  HEROES_VI,
  HERO_EXTRA_EN,
  LANDMARKS_VI,
  LANDMARK_TIPS_EN,
  MAPS_VI,
  MAP_DESCRIPTIONS_EN,
  PROLOGUE_VI,
  REGIONS_VI,
  SPELLS_VI,
  SYNERGIES_VI,
  SYNERGY_PLACEMENT_TIPS_EN,
  TECH_BRANCHES_VI,
  TECH_NODES_VI,
  TOWERS_VI,
  WAVE_ANNOUNCEMENTS_VI,
} from './gameDataVi.js';
import type {
  LanguageCode,
  LocalizedAchievementText,
  LocalizedEnemyText,
  LocalizedHeroText,
  LocalizedLandmarkText,
  LocalizedMapText,
  LocalizedPrologueText,
  LocalizedRegionText,
  LocalizedSpellText,
  LocalizedSynergyText,
  LocalizedTechBranchText,
  LocalizedTechNodeText,
  LocalizedTowerText,
  TemplateParams,
} from './types.js';
import { UI_STRINGS, type UiStringKey } from './uiStrings.js';

export type {
  LanguageCode,
  LocalizedAchievementText,
  LocalizedEnemyText,
  LocalizedHeroText,
  LocalizedLandmarkText,
  LocalizedMapText,
  LocalizedPrologueText,
  LocalizedRegionText,
  LocalizedSpellText,
  LocalizedSynergyText,
  LocalizedTechBranchText,
  LocalizedTechNodeText,
  LocalizedTowerText,
  TemplateParams,
} from './types.js';
export { UI_STRINGS, UI_STRINGS_EN, UI_STRINGS_VI, type UiStringKey } from './uiStrings.js';
export { WAVE_ANNOUNCEMENTS_VI } from './gameDataVi.js';

// ============================================================================
// NON-REACT LANGUAGE BRIDGE (for Phaser renderer & audio modules)
// ============================================================================

type LanguageListener = (lang: LanguageCode) => void;

let currentLanguage: LanguageCode = 'en';
const languageListeners = new Set<LanguageListener>();

export function getCurrentLanguage(): LanguageCode {
  return currentLanguage;
}

export function setCurrentLanguage(lang: LanguageCode): void {
  const normalized: LanguageCode = lang === 'vi' ? 'vi' : 'en';
  if (normalized === currentLanguage) return;
  currentLanguage = normalized;
  for (const listener of Array.from(languageListeners)) {
    if (languageListeners.has(listener)) {
      listener(normalized);
    }
  }
}

export function subscribeLanguage(listener: LanguageListener): () => void {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

// ============================================================================
// TEMPLATE INTERPOLATION & TRANSLATION HELPERS
// ============================================================================

function interpolate(template: string, params?: TemplateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const val = params[key];
    return val !== undefined ? String(val) : match;
  });
}

export function t(
  lang: LanguageCode,
  key: UiStringKey | (string & {}),
  params?: TemplateParams,
): string {
  const dict = UI_STRINGS[lang] as Record<string, string>;
  const fallbackDict = UI_STRINGS.en as Record<string, string>;
  const raw = dict[key] ?? fallbackDict[key] ?? key;
  return interpolate(raw, params);
}

/**
 * Static translation helper for non-React modules (Phaser scenes, VFX pools, callouts).
 * Uses the active language synchronized via `setCurrentLanguage`.
 */
export function tStatic(
  key: UiStringKey | (string & {}),
  params?: TemplateParams,
): string {
  return t(currentLanguage, key, params);
}

// ============================================================================
// SHARED GAME DATA LOCALIZATION HELPERS
// ============================================================================

function defaultShortName(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? parts[parts.length - 1] : name;
}

export function getBiomeLabel(biome: BiomeTheme, lang: LanguageCode = currentLanguage): string {
  return lang === 'vi' ? BIOME_LABELS_VI[biome] : BIOME_LABELS_EN[biome];
}

export function getPrologueText(
  lang: LanguageCode = currentLanguage,
): LocalizedPrologueText {
  if (lang === 'vi') {
    return { ...PROLOGUE_VI };
  }
  return {
    title: PROLOGUE_CHRONICLE.title,
    subtitle: PROLOGUE_CHRONICLE.subtitle,
    summary: PROLOGUE_CHRONICLE.summary,
  };
}

export function getRegionText(
  regionId: RegionId,
  lang: LanguageCode = currentLanguage,
): LocalizedRegionText {
  const def = REGIONS[regionId];
  if (lang === 'vi') {
    const vi = REGIONS_VI[regionId];
    return {
      id: regionId,
      name: vi?.name ?? def.name,
      eventTitle: vi?.eventTitle ?? def.eventTitle,
      chronicle: vi?.chronicle ?? def.chronicle,
      milestoneNote: vi?.milestoneNote ?? def.milestoneNote,
    };
  }
  return {
    id: regionId,
    name: def.name,
    eventTitle: def.eventTitle,
    chronicle: def.chronicle,
    milestoneNote: def.milestoneNote,
  };
}

const IRON_TOWER_LABEL_VI: Record<string, string> = {
  ARCHER: 'CUNG THỦ',
  BARRACKS: 'DOANH TRẠI',
  MAGE: 'PHÁP SƯ',
  ARTILLERY: 'PHÁO ĐÀI',
};

export function localizeWaveAnnouncement(
  raw: string | undefined,
  waveNumber: number,
  isBoss = false,
  lang: LanguageCode = currentLanguage,
): string {
  if (lang !== 'vi') {
    if (raw && raw.trim().length > 0) return raw;
    return isBoss ? `BOSS WAVE ${waveNumber}!` : `Wave ${waveNumber} Incoming!`;
  }

  if (raw && raw.trim().length > 0) {
    const exact = WAVE_ANNOUNCEMENTS_VI[raw];
    if (exact) return exact;

    // Endless procedural boss wave pattern
    const endlessBoss = raw.match(/^ENDLESS BOSS WAVE (\d+):/i);
    if (endlessBoss) {
      return `ĐỢT TRÙM VÔ TẬN ${endlessBoss[1]}: Binh Đoàn Chiến Tướng Đang Tiến Đến!`;
    }

    // Iron Challenge dynamic allowed-towers banner
    const ironMatch = raw.match(/^IRON CHALLENGE: One relentless siege — (.+) only!$/i);
    if (ironMatch) {
      const translatedTowers = ironMatch[1]
        .split('+')
        .map((part) => {
          const upper = part.trim().toUpperCase();
          return IRON_TOWER_LABEL_VI[upper] ?? upper;
        })
        .join(' + ');
      return `THỬ THÁCH THIẾT GIÁP: Một đại đợt liên hoàn — chỉ dùng ${translatedTowers}!`;
    }

    return raw;
  }

  return isBoss ? `ĐỢT TRÙM ${waveNumber}!` : `Đợt ${waveNumber} Đang Tiến Đến!`;
}

export function getTowerText(
  towerId: TowerId,
  lang: LanguageCode = currentLanguage,
): LocalizedTowerText {
  const def = TOWERS[towerId];
  if (lang === 'vi') {
    const vi = TOWERS_VI[towerId];
    return {
      id: towerId,
      name: vi?.name ?? def.name,
      description: vi?.description ?? def.description,
    };
  }
  return {
    id: towerId,
    name: def.name,
    description: def.description,
  };
}

export function getHeroText(
  heroId: HeroId,
  lang: LanguageCode = currentLanguage,
): LocalizedHeroText {
  const def = HEROES[heroId];
  const enExtra = HERO_EXTRA_EN[heroId];
  if (lang === 'vi') {
    const vi = HEROES_VI[heroId];
    return {
      id: heroId,
      name: vi?.name ?? def.name,
      title: vi?.title ?? def.title,
      description: vi?.description ?? def.description,
      styleLabel: vi?.styleLabel ?? enExtra.styleLabel,
      lore: vi?.lore ?? enExtra.lore,
      tip: vi?.tip ?? enExtra.tip,
      skillName: vi?.skillName ?? def.skill.name,
      skillDescription: vi?.skillDescription ?? def.skill.description,
    };
  }
  return {
    id: heroId,
    name: def.name,
    title: def.title,
    description: def.description,
    styleLabel: enExtra.styleLabel,
    lore: enExtra.lore,
    tip: enExtra.tip,
    skillName: def.skill.name,
    skillDescription: def.skill.description,
  };
}

export function getEnemyText(
  enemyId: EnemyId,
  lang: LanguageCode = currentLanguage,
): LocalizedEnemyText {
  const def = ENEMIES[enemyId];
  if (lang === 'vi') {
    const vi = ENEMIES_VI[enemyId];
    return {
      id: enemyId,
      name: vi?.name ?? def.name,
      shortName: vi?.shortName ?? defaultShortName(def.name),
      description: vi?.description ?? def.description,
      counterTip: vi?.counterTip ?? ENEMY_COUNTER_TIPS_EN[enemyId],
    };
  }
  return {
    id: enemyId,
    name: def.name,
    shortName: defaultShortName(def.name),
    description: def.description,
    counterTip: ENEMY_COUNTER_TIPS_EN[enemyId],
  };
}

export function getLandmarkText(
  kind: MapLandmarkKind,
  lang: LanguageCode = currentLanguage,
): LocalizedLandmarkText {
  const matchingMap = Object.values(MAPS).find((m) => m.landmark?.kind === kind);
  const enDef = matchingMap?.landmark;
  if (lang === 'vi') {
    const vi = LANDMARKS_VI[kind];
    return {
      kind,
      name: vi?.name ?? enDef?.name ?? kind,
      description: vi?.description ?? enDef?.description ?? '',
      tip: vi?.tip ?? LANDMARK_TIPS_EN[kind],
    };
  }
  return {
    kind,
    name: enDef?.name ?? kind,
    description: enDef?.description ?? '',
    tip: LANDMARK_TIPS_EN[kind],
  };
}

export function getMapText(
  mapId: MapId,
  lang: LanguageCode = currentLanguage,
): LocalizedMapText {
  const def = MAPS[mapId];
  const landmark = def.landmark ? getLandmarkText(def.landmark.kind, lang) : undefined;

  if (lang === 'vi') {
    const vi = MAPS_VI[mapId];
    return {
      id: mapId,
      name: vi?.name ?? def.name,
      subtitle: vi?.subtitle ?? def.subtitle,
      description: vi?.description ?? MAP_DESCRIPTIONS_EN[mapId],
      storyDispatch: vi?.storyDispatch ?? def.storyDispatch,
      biome: def.biome,
      biomeLabel: BIOME_LABELS_VI[def.biome],
      landmark,
    };
  }

  return {
    id: mapId,
    name: def.name,
    subtitle: def.subtitle,
    description: MAP_DESCRIPTIONS_EN[mapId],
    storyDispatch: def.storyDispatch,
    biome: def.biome,
    biomeLabel: BIOME_LABELS_EN[def.biome],
    landmark,
  };
}

export function getSynergyText(
  synergyId: ElementalSynergyId,
  lang: LanguageCode = currentLanguage,
): LocalizedSynergyText {
  const def = SYNERGIES[synergyId];
  if (lang === 'vi') {
    const vi = SYNERGIES_VI[synergyId];
    return {
      id: synergyId,
      name: vi?.name ?? def.name,
      title: vi?.title ?? def.title,
      triggerSummary: vi?.triggerSummary ?? def.triggerSummary,
      bonusDescription: vi?.bonusDescription ?? def.bonusDescription,
      placementTip: vi?.placementTip ?? SYNERGY_PLACEMENT_TIPS_EN[synergyId],
    };
  }
  return {
    id: synergyId,
    name: def.name,
    title: def.title,
    triggerSummary: def.triggerSummary,
    bonusDescription: def.bonusDescription,
    placementTip: SYNERGY_PLACEMENT_TIPS_EN[synergyId],
  };
}

export function getSpellText(
  spellId: SpellId,
  lang: LanguageCode = currentLanguage,
): LocalizedSpellText {
  const def = SPELLS[spellId];
  if (lang === 'vi') {
    const vi = SPELLS_VI[spellId];
    return {
      id: spellId,
      name: vi?.name ?? def.name,
      description: vi?.description ?? def.description,
    };
  }
  return {
    id: spellId,
    name: def.name,
    description: def.description,
  };
}

export function getTechBranchText(
  branchId: TechBranchId,
  lang: LanguageCode = currentLanguage,
): LocalizedTechBranchText {
  const def = TECH_BRANCHES[branchId];
  if (lang === 'vi') {
    const vi = TECH_BRANCHES_VI[branchId];
    return {
      id: branchId,
      name: vi?.name ?? def.name,
      description: vi?.description ?? def.description,
    };
  }
  return {
    id: branchId,
    name: def.name,
    description: def.description,
  };
}

export function getTechText(
  nodeId: TechNodeId,
  lang: LanguageCode = currentLanguage,
): LocalizedTechNodeText {
  const def = TECH_TREE[nodeId];
  const branchText = getTechBranchText(def.branch, lang);
  if (lang === 'vi') {
    const vi = TECH_NODES_VI[nodeId];
    return {
      id: nodeId,
      name: vi?.name ?? def.name,
      description: vi?.description ?? def.description,
      branchName: branchText.name,
    };
  }
  return {
    id: nodeId,
    name: def.name,
    description: def.description,
    branchName: branchText.name,
  };
}

export function getAchievementText(
  achievementId: AchievementId,
  lang: LanguageCode = currentLanguage,
): LocalizedAchievementText {
  const def = ACHIEVEMENTS[achievementId];
  if (lang === 'vi') {
    const vi = ACHIEVEMENTS_VI[achievementId];
    const title = vi?.title ?? def.name;
    return {
      id: achievementId,
      title,
      name: title,
      description: vi?.description ?? def.description,
    };
  }
  return {
    id: achievementId,
    title: def.name,
    name: def.name,
    description: def.description,
  };
}

// ============================================================================
// REACT HOOK: useI18n()
// ============================================================================

export function useI18n() {
  const lang: LanguageCode = useProfileStore(
    (s) => s.save.profile.gameplay.language ?? 'en',
  );
  const updateGameplaySettings = useProfileStore((s) => s.updateGameplaySettings);

  useEffect(() => {
    setCurrentLanguage(lang);
  }, [lang]);

  const setLanguage = useCallback(
    (nextLang: LanguageCode) => {
      setCurrentLanguage(nextLang);
      updateGameplaySettings({ language: nextLang });
    },
    [updateGameplaySettings],
  );

  const translate = useCallback(
    (key: UiStringKey | (string & {}), params?: TemplateParams) =>
      t(lang, key, params),
    [lang],
  );

  const towerText = useCallback((id: TowerId) => getTowerText(id, lang), [lang]);
  const heroText = useCallback((id: HeroId) => getHeroText(id, lang), [lang]);
  const enemyText = useCallback((id: EnemyId) => getEnemyText(id, lang), [lang]);
  const mapText = useCallback((id: MapId) => getMapText(id, lang), [lang]);
  const regionText = useCallback((id: RegionId) => getRegionText(id, lang), [lang]);
  const prologueText = useCallback(() => getPrologueText(lang), [lang]);
  const waveAnnouncement = useCallback(
    (raw: string | undefined, waveNumber: number, isBoss = false) =>
      localizeWaveAnnouncement(raw, waveNumber, isBoss, lang),
    [lang],
  );
  const synergyText = useCallback((id: ElementalSynergyId) => getSynergyText(id, lang), [lang]);
  const spellText = useCallback((id: SpellId) => getSpellText(id, lang), [lang]);
  const landmarkText = useCallback((kind: MapLandmarkKind) => getLandmarkText(kind, lang), [lang]);
  const techText = useCallback((id: TechNodeId) => getTechText(id, lang), [lang]);
  const techBranchText = useCallback((id: TechBranchId) => getTechBranchText(id, lang), [lang]);
  const achievementText = useCallback((id: AchievementId) => getAchievementText(id, lang), [lang]);

  return {
    lang,
    isVi: lang === 'vi',
    setLanguage,
    t: translate,
    getTowerText: towerText,
    getHeroText: heroText,
    getEnemyText: enemyText,
    getMapText: mapText,
    getRegionText: regionText,
    getPrologueText: prologueText,
    localizeWaveAnnouncement: waveAnnouncement,
    getSynergyText: synergyText,
    getSpellText: spellText,
    getLandmarkText: landmarkText,
    getTechText: techText,
    getTechBranchText: techBranchText,
    getAchievementText: achievementText,
  };
}
