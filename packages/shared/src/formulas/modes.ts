import type { GameMode, MapDefinition, WaveDefinition, WaveGroup } from '../types/map.js';
import type { TowerBaseType } from '../types/tower.js';

export const ALL_TOWER_BASE_TYPES: TowerBaseType[] = [
  'archer',
  'barracks',
  'mage',
  'artillery',
];

export interface ModeWaveConfig {
  mode: GameMode;
  waves: WaveDefinition[];
  startingLives: number;
  startingGold: number;
  allowedTowers: TowerBaseType[];
  enemyHpMultiplier: number;
}

/**
 * Generates deterministic, balanced wave configurations and battle rules for
 * Campaign, Heroic Challenge (6 intense waves, 1 life), and Iron Challenge
 * (1 continuous mega-wave, 1 life, restricted to 2 tower archetypes).
 */
export function getModeWaves(map: MapDefinition, mode: GameMode): ModeWaveConfig {
  if (mode === 'campaign' || map.isEndless) {
    return {
      mode: map.isEndless ? 'campaign' : mode,
      waves: map.waves,
      startingLives: map.startingLives,
      startingGold: map.startingGold,
      allowedTowers: [...ALL_TOWER_BASE_TYPES],
      enemyHpMultiplier: 1,
    };
  }

  if (mode === 'heroic') {
    const targetWaveCount = 6;
    const sourceWaves = map.waves;
    const heroicWaves: WaveDefinition[] = [];

    for (let wIdx = 0; wIdx < targetWaveCount; wIdx++) {
      const startSrc = Math.floor((wIdx * sourceWaves.length) / targetWaveCount);
      const endSrc = Math.max(
        startSrc + 1,
        Math.floor(((wIdx + 1) * sourceWaves.length) / targetWaveCount),
      );

      const mergedGroups: WaveGroup[] = [];
      let delayCursor = 0;

      for (let s = startSrc; s < endSrc; s++) {
        const src = sourceWaves[s];
        let maxSrcEnd = 0;
        for (const grp of src.groups) {
          const isBoss = grp.enemyId === 'boss_warlord';
          const scaledCount = isBoss ? grp.count : Math.max(1, Math.round(grp.count * 0.92));
          const scaledInterval = Number(Math.max(0.32, grp.interval * 0.82).toFixed(2));
          const groupDelay = Number((delayCursor + grp.delay * 0.7).toFixed(2));
          mergedGroups.push({
            enemyId: grp.enemyId,
            count: scaledCount,
            interval: scaledInterval,
            delay: groupDelay,
            pathId: grp.pathId,
          });
          const endTime = grp.delay * 0.7 + scaledCount * scaledInterval;
          if (endTime > maxSrcEnd) maxSrcEnd = endTime;
        }
        delayCursor += Math.min(8, Math.max(2.5, maxSrcEnd * 0.45));
      }

      heroicWaves.push({
        waveNumber: wIdx + 1,
        announcement:
          wIdx === 0
            ? `HEROIC CHALLENGE: 6 relentless waves, 1 Bastion Life!`
            : wIdx === targetWaveCount - 1
              ? `HEROIC FINALE: Hold the line!`
              : undefined,
        earlyCallBonus: 35 + wIdx * 10,
        prepTime: 11,
        groups: mergedGroups,
      });
    }

    return {
      mode: 'heroic',
      waves: heroicWaves,
      startingLives: 1,
      startingGold: Math.round(map.startingGold * 1.45),
      allowedTowers: [...ALL_TOWER_BASE_TYPES],
      enemyHpMultiplier: 1.15,
    };
  }

  // Iron Challenge: 1 giant continuous multi-phase mega-wave, 1 life, 2 allowed towers
  const allowedTowers: TowerBaseType[] =
    map.ironAllowedTowers && map.ironAllowedTowers.length > 0
      ? [...map.ironAllowedTowers]
      : ['archer', 'mage'];

  const ironGroups: WaveGroup[] = [];
  let phaseOffset = 0;

  // Pick up to 6 representative escalating waves across the map to form one continuous siege
  const sampleCount = Math.min(6, map.waves.length);
  for (let i = 0; i < sampleCount; i++) {
    const srcIdx =
      i === sampleCount - 1
        ? map.waves.length - 1
        : Math.floor((i * (map.waves.length - 1)) / (sampleCount - 1));
    const srcWave = map.waves[srcIdx];
    let phaseSpan = 0;

    for (const grp of srcWave.groups) {
      const isBoss = grp.enemyId === 'boss_warlord';
      const scaledCount = isBoss ? grp.count : Math.max(2, Math.round(grp.count * 0.8));
      const scaledInterval = Number(Math.max(0.35, grp.interval * 0.85).toFixed(2));
      const delay = Number((phaseOffset + grp.delay * 0.65).toFixed(2));
      ironGroups.push({
        enemyId: grp.enemyId,
        count: scaledCount,
        interval: scaledInterval,
        delay,
        pathId: grp.pathId,
      });
      const localSpan = grp.delay * 0.65 + scaledCount * scaledInterval;
      if (localSpan > phaseSpan) phaseSpan = localSpan;
    }

    phaseOffset += Math.min(14, Math.max(7, phaseSpan * 0.72));
  }

  const ironMegaWave: WaveDefinition = {
    waveNumber: 1,
    announcement: `IRON CHALLENGE: One relentless siege — ${allowedTowers.map((t) => t.toUpperCase()).join(' + ')} only!`,
    earlyCallBonus: 0,
    prepTime: 12,
    groups: ironGroups,
  };

  return {
    mode: 'iron',
    waves: [ironMegaWave],
    startingLives: 1,
    startingGold: Math.round(map.startingGold * 2.15),
    allowedTowers,
    enemyHpMultiplier: 1.1,
  };
}
