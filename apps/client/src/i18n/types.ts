import type {
  AchievementId,
  BiomeTheme,
  ElementalSynergyId,
  EnemyId,
  HeroId,
  LanguageCode as SharedLanguageCode,
  MapId,
  MapLandmarkKind,
  RegionId,
  SpellId,
  TechBranchId,
  TechNodeId,
  TowerId,
} from '@kingdom-bastion/shared';

export type LanguageCode = SharedLanguageCode;

export type TemplateParams = Record<string, string | number>;

export interface LocalizedTowerText {
  id: TowerId;
  name: string;
  description: string;
}

export interface LocalizedHeroText {
  id: HeroId;
  name: string;
  title: string;
  description: string;
  styleLabel: string;
  lore: string;
  tip: string;
  skillName: string;
  skillDescription: string;
}

export interface LocalizedEnemyText {
  id: EnemyId;
  name: string;
  shortName: string;
  description: string;
  counterTip: string;
}

export interface LocalizedLandmarkText {
  kind: MapLandmarkKind;
  name: string;
  description: string;
  tip: string;
}

export interface LocalizedMapText {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  storyDispatch: string;
  biome: BiomeTheme;
  biomeLabel: string;
  landmark?: LocalizedLandmarkText;
}

export interface LocalizedRegionText {
  id: RegionId;
  name: string;
  eventTitle: string;
  chronicle: string;
  milestoneNote: string;
}

export interface LocalizedPrologueText {
  title: string;
  subtitle: string;
  summary: string;
}

export interface LocalizedSynergyText {
  id: ElementalSynergyId;
  name: string;
  title: string;
  triggerSummary: string;
  bonusDescription: string;
  placementTip: string;
}

export interface LocalizedSpellText {
  id: SpellId;
  name: string;
  description: string;
}

export interface LocalizedTechNodeText {
  id: TechNodeId;
  name: string;
  description: string;
  branchName: string;
}

export interface LocalizedTechBranchText {
  id: TechBranchId;
  name: string;
  description: string;
}

export interface LocalizedAchievementText {
  id: AchievementId;
  title: string;
  name: string;
  description: string;
}
