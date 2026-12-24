export type ElementalSynergyId =
  | 'shatter'
  | 'superconduct'
  | 'inferno'
  | 'holy_rally';

export interface SynergyDefinition {
  id: ElementalSynergyId;
  name: string;
  title: string;
  triggerSummary: string;
  bonusDescription: string;
  accentColor: string;
  iconKey: string;
}
