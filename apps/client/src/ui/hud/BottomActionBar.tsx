import React from 'react';
import { Flame, Shield, Sparkles, Swords, X, Zap } from 'lucide-react';
import {
  HEROES,
  SPELLS,
  type BattleSnapshot,
  type HeroId,
  type SpellId,
} from '@kingdom-bastion/shared';
import type { InteractionMode } from '../../game/renderer';
import { useI18n } from '../../i18n';
import { haptics } from '../../platform';
import { AssetIcon } from '../components';

interface BottomActionBarProps {
  snapshot: BattleSnapshot;
  interactionMode: InteractionMode;
  onToggleMoveHero: () => void;
  onTriggerHeroUlt: () => void;
  onToggleSpell: (spellId: SpellId) => void;
  onCancelMode: () => void;
}

const HERO_SHORT_NAMES: Record<HeroId, string> = {
  sir_roland: 'Sir Roland',
  lyra: 'Lyra',
  ignis: 'Ignis',
};

const HERO_ULT_SHORT_EN: Record<HeroId, string> = {
  sir_roland: 'Slam',
  lyra: 'Starfall',
  ignis: 'Phoenix',
};

const HERO_ULT_SHORT_VI: Record<HeroId, string> = {
  sir_roland: 'Nện Khiên',
  lyra: 'Mưa Sao',
  ignis: 'Phượng',
};

export const BottomActionBar: React.FC<BottomActionBarProps> = ({
  snapshot,
  interactionMode,
  onToggleMoveHero,
  onTriggerHeroUlt,
  onToggleSpell,
  onCancelMode,
}) => {
  const { t, isVi, getHeroText, getSpellText } = useI18n();
  const heroDef = HEROES[snapshot.hero.heroId];
  const heroLoc = getHeroText(heroDef.id);
  const heroHpPct =
    snapshot.hero.maxHp > 0
      ? Math.max(0, Math.min(100, (snapshot.hero.hp / snapshot.hero.maxHp) * 100))
      : 0;

  const ultReady = snapshot.hero.alive && snapshot.hero.ultimateReady;
  const ultRemaining = snapshot.hero.ultimateCooldownRemaining;
  const ultChargePct = Math.max(0, Math.min(100, (snapshot.hero.ultimateChargePct ?? 0) * 100));
  const ultTargetingActive = interactionMode === 'cast_hero_ult';

  const modeHint = (() => {
    switch (interactionMode) {
      case 'move_hero':
        return t('actionBar.tapToMoveHero', { name: HERO_SHORT_NAMES[heroDef.id] ?? heroLoc.name });
      case 'set_rally':
        return t('actionBar.tapToSetRally');
      case 'cast_reinforcements':
        return t('actionBar.tapToTarget', { name: getSpellText('reinforcements').name });
      case 'cast_meteor':
        return t('actionBar.tapToTarget', { name: getSpellText('meteor_strike').name });
      case 'cast_hero_ult':
        return t('actionBar.tapToTarget', { name: heroLoc.skillName });
      default:
        return '';
    }
  })();

  const spellsOrder: Array<{ id: SpellId; hotkey: string; iconPath: string; shortLabel: string }> = [
    {
      id: 'reinforcements',
      hotkey: 'Q',
      iconPath: '/assets/icons/reinforcements.png',
      shortLabel: isVi ? 'Viện Binh' : 'Militia',
    },
    {
      id: 'meteor_strike',
      hotkey: 'W',
      iconPath: '/assets/icons/meteor_strike.png',
      shortLabel: isVi ? 'Thiên Thạch' : 'Meteor',
    },
  ];

  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 safe-bottom safe-left safe-right">
      <div className="mx-auto flex max-w-[1440px] items-end justify-between gap-2 px-2 pb-1.5 sm:px-4 sm:pb-2.5">
        {/* Left: Hero Command Portrait + Gleaming Active Hero Ultimate [E] */}
        <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              haptics.impactLight();
              onToggleMoveHero();
            }}
            className={`kb-hud-pill relative flex min-h-[54px] items-center gap-2 rounded-2xl px-2 py-1.5 text-left transition sm:min-h-[60px] sm:gap-2.5 sm:px-3 ${
              interactionMode === 'move_hero'
                ? 'border-amber-300 bg-amber-900/75 ring-2 ring-amber-300/70'
                : 'hover:border-amber-400'
            }`}
            title={`${heroLoc.name} (H)`}
          >
            <span className="absolute -right-1 -top-1.5 hidden sm:flex h-5 w-5 items-center justify-center rounded-full border border-amber-400/70 bg-stone-950 font-mono text-[10px] font-bold text-amber-300">
              H
            </span>

            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border-2 border-amber-400/65 bg-stone-900 shadow-inner">
              <AssetIcon
                src={`/assets/portraits/${heroDef.id}.png`}
                fallbackSrc={`/assets/units/hero_${heroDef.id}.png`}
                alt={heroLoc.name}
                className={`h-full w-full object-cover ${
                  !snapshot.hero.alive ? 'grayscale opacity-50' : ''
                }`}
                fallback={<Shield className="m-auto h-6 w-6 text-amber-300" />}
              />
              {!snapshot.hero.alive && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/65 font-mono text-xs font-extrabold text-red-300">
                  {Math.ceil(snapshot.hero.respawnRemaining)}s
                </div>
              )}
              <span className="absolute bottom-0 right-0 rounded-tl-md bg-stone-950/90 px-1 font-mono text-[9px] font-black text-amber-300">
                Lv{snapshot.hero.level}
              </span>
            </div>

            <div className="min-w-[84px] sm:min-w-[110px]">
              <div className="flex items-center justify-between gap-1">
                <span className="whitespace-nowrap font-display text-xs font-bold text-amber-100 sm:text-sm">
                  {HERO_SHORT_NAMES[heroDef.id] ?? heroLoc.name}
                </span>
                <span className="text-[10px] font-semibold text-amber-300/80">
                  {snapshot.hero.alive ? t('actionBar.moveHero') : isVi ? 'Tử Trận' : 'Fallen'}
                </span>
              </div>
              {/* HP Bar */}
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-950 ring-1 ring-amber-500/30">
                <div
                  className={`h-full transition-all duration-150 ${
                    heroHpPct > 40 ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${snapshot.hero.alive ? heroHpPct : 0}%` }}
                />
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-amber-200/80">
                {snapshot.hero.alive
                  ? `${Math.ceil(snapshot.hero.hp)} / ${Math.ceil(snapshot.hero.maxHp)}`
                  : t('actionBar.respawning', { sec: Math.ceil(snapshot.hero.respawnRemaining) })}
              </div>
            </div>
          </button>

          {/* Hero Ultimate Button [E] */}
          <button
            type="button"
            disabled={!ultReady}
            onClick={() => {
              haptics.impactMedium();
              onTriggerHeroUlt();
            }}
            className={`relative flex h-[54px] w-[58px] flex-col items-center justify-center overflow-hidden rounded-2xl border-2 transition sm:h-[60px] sm:w-[68px] ${
              ultTargetingActive
                ? 'scale-105 border-amber-200 bg-gradient-to-b from-amber-600 to-orange-800 ring-2 ring-amber-200'
                : ultReady
                  ? 'animate-kb-horn border-amber-300 bg-gradient-to-b from-amber-500/90 via-amber-700/90 to-stone-950 hover:brightness-110 active:scale-95'
                  : 'border-stone-700 bg-stone-950/90 opacity-85'
            }`}
            title={`${heroLoc.skillName} (E) — ${heroLoc.skillDescription}`}
          >
            {!ultReady && (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-amber-500/25 transition-all duration-150"
                style={{ height: `${ultChargePct}%` }}
              />
            )}

            <span className="absolute right-1 top-0.5 hidden sm:inline font-mono text-[9px] font-black text-amber-100">
              E
            </span>

            {heroDef.id === 'ignis' ? (
              <Flame
                className={`relative z-10 h-6 w-6 ${
                  ultReady ? 'text-amber-100 drop-shadow-[0_0_6px_rgba(251,146,60,0.9)]' : 'text-orange-400/50'
                }`}
              />
            ) : heroDef.id === 'lyra' ? (
              <Sparkles
                className={`relative z-10 h-6 w-6 ${
                  ultReady ? 'text-cyan-200 drop-shadow-[0_0_6px_rgba(56,189,248,0.9)]' : 'text-sky-400/50'
                }`}
              />
            ) : (
              <Zap
                className={`relative z-10 h-6 w-6 ${
                  ultReady ? 'text-amber-100 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]' : 'text-amber-400/50'
                }`}
              />
            )}

            <span className="relative z-10 mt-0.5 text-[9px] font-black uppercase leading-none text-amber-50">
              {(isVi ? HERO_ULT_SHORT_VI : HERO_ULT_SHORT_EN)[heroDef.id] ?? t('actionBar.ultimate')}
            </span>

            {!ultReady && snapshot.hero.alive && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 font-mono text-xs font-black text-amber-200">
                {Math.ceil(ultRemaining)}s
              </div>
            )}
          </button>
        </div>

        {/* Center: Active Targeting Hint Pill */}
        {interactionMode !== 'default' && (
          <div className="pointer-events-auto animate-kb-pop flex items-center gap-2 rounded-full border border-amber-300/80 bg-stone-950/92 px-3 py-1.5 text-xs font-bold text-amber-100 shadow-2xl sm:px-3.5 sm:py-2">
            <span className="truncate max-w-[165px] sm:max-w-none">{modeHint}</span>
            <button
              type="button"
              onClick={() => {
                haptics.impactLight();
                onCancelMode();
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-600/80 text-white hover:bg-red-500"
              title={t('actionBar.cancelMode')}
              aria-label={t('common.cancel')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Right: 2 Active Spell Buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {spellsOrder.map(({ id, hotkey, iconPath, shortLabel }) => {
            const def = SPELLS[id];
            const loc = getSpellText(id);
            const state = snapshot.spells[id];
            const ready = state ? state.ready : true;
            const remaining = state ? state.cooldownRemaining : 0;
            const total = state && state.cooldownTotal > 0 ? state.cooldownTotal : def.cooldown;
            const cooldownPct = ready ? 0 : Math.min(100, Math.max(0, (remaining / total) * 100));

            const isActive =
              (id === 'reinforcements' && interactionMode === 'cast_reinforcements') ||
              (id === 'meteor_strike' && interactionMode === 'cast_meteor');

            return (
              <button
                key={id}
                type="button"
                disabled={!ready}
                onClick={() => {
                  haptics.impactLight();
                  onToggleSpell(id);
                }}
                className={`relative flex h-[54px] w-[58px] flex-col items-center justify-center overflow-hidden rounded-2xl border-2 transition sm:h-[60px] sm:w-[68px] ${
                  isActive
                    ? 'scale-105 border-amber-300 bg-amber-900/85 ring-2 ring-amber-300/70'
                    : ready
                      ? 'border-amber-400/75 bg-gradient-to-b from-stone-800/95 to-stone-950/95 hover:border-amber-300 active:scale-95'
                      : 'border-stone-700 bg-stone-950/90 opacity-85'
                }`}
                title={`${loc.name} (${hotkey}) — ${loc.description}`}
              >
                {!ready && (
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/75 transition-all duration-100"
                    style={{ height: `${cooldownPct}%` }}
                  />
                )}

                <span className="absolute right-1 top-0.5 hidden sm:inline font-mono text-[9px] font-bold text-amber-300/90">
                  {hotkey}
                </span>

                <AssetIcon
                  src={iconPath}
                  alt={loc.name}
                  className={`relative z-10 h-7 w-7 object-contain sm:h-8 sm:w-8 ${
                    !ready ? 'opacity-45 grayscale' : ''
                  }`}
                  fallback={
                    id === 'meteor_strike' ? (
                      <Flame className="relative z-10 h-6 w-6 text-orange-400" />
                    ) : (
                      <Swords className="relative z-10 h-6 w-6 text-sky-300" />
                    )
                  }
                />

                <span className="relative z-10 mt-0.5 max-w-full truncate px-0.5 text-[9px] font-bold leading-none text-amber-100">
                  {shortLabel}
                </span>

                {!ready && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center font-mono text-sm font-black text-amber-200 drop-shadow">
                    {Math.ceil(remaining)}s
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </footer>
  );
};
