import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_LIST,
  ALL_MAP_IDS,
  ALL_TOWER_BASE_TYPES,
  BASE_TOWER_IDS,
  BASE_TOWER_ID_BY_TYPE,
  CAMPAIGN_MAPS,
  CAMPAIGN_REGIONS,
  DEFAULT_TOWER_LOADOUT,
  ENEMIES,
  ENEMY_LIST,
  HEROES,
  HERO_LIST,
  HUD_BOTTOM_SAFE_MARGIN,
  HUD_TOP_SAFE_MARGIN,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAPS,
  MAP_LIST,
  PROLOGUE_CHRONICLE,
  REGIONS,
  REGION_LIST,
  SELL_REFUND_RATIO,
  SPELLS,
  SYNERGIES,
  SYNERGY_LIST,
  TECH_BRANCHES,
  TECH_NODE_LIST,
  TECH_TREE,
  TOWERS,
  TOWER_LIST,
  TOWER_LOADOUT_SIZE,
  calculateDamage,
  calculateDotTickDamage,
  calculateEarlyCallBonus,
  calculateSellRefund,
  calculateSlowedSpeed,
  calculateSpentStars,
  calculateSplashMultiplier,
  calculateStarRating,
  calculateTotalEarnedStars,
  canUnlockTechNode,
  computeTechModifiers,
  createDefaultSavePayload,
  generateEndlessWave,
  getBattleStartingGold,
  getEffectiveTowerCost,
  getEffectiveTowerStats,
  getEndlessEnemyHpMultiplier,
  getMapsByRegion,
  getModeWaves,
  getSmoothPathMetadata,
  getTowerTotalInvestedCost,
  isHeroUnlocked,
  normalizeTowerLoadout,
  pointToPolylineDistance,
  rollCritical,
  sampleSmoothPath,
  validateSubmittedRun,
  type GameEngineEvent,
  type MapDefinition,
  type TechNodeId,
  type Vec2,
} from '../index.js';

function pointToSegmentDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function minRoadDistance(p: Vec2, map: MapDefinition): number {
  let minD = Infinity;
  for (const path of map.paths) {
    for (let i = 0; i < path.waypoints.length - 1; i++) {
      minD = Math.min(minD, pointToSegmentDist(p, path.waypoints[i], path.waypoints[i + 1]));
    }
  }
  return minD;
}

describe('Combat & Damage Formulas', () => {
  it('applies physical armor reduction and ignores magic resistance for physical damage', () => {
    const res = calculateDamage({
      baseDamage: 100,
      damageType: 'physical',
      targetArmor: 0.5,
      targetMagicResist: 0.8,
    });
    expect(res.finalDamage).toBe(50);
    expect(res.mitigatedFraction).toBe(0.5);
  });

  it('applies magic resistance and ignores physical armor for magic damage', () => {
    const res = calculateDamage({
      baseDamage: 100,
      damageType: 'magic',
      targetArmor: 0.75,
      targetMagicResist: 0.35,
    });
    expect(res.finalDamage).toBe(65);
    expect(res.mitigatedFraction).toBe(0.35);
  });

  it('bypasses all resistances for true damage', () => {
    const res = calculateDamage({
      baseDamage: 80,
      damageType: 'true',
      targetArmor: 0.8,
      targetMagicResist: 0.8,
    });
    expect(res.finalDamage).toBe(80);
    expect(res.mitigatedFraction).toBe(0);
  });

  it('supports armor pierce and critical multipliers', () => {
    const res = calculateDamage({
      baseDamage: 50,
      damageType: 'physical',
      targetArmor: 0.6,
      targetMagicResist: 0,
      armorPierce: 0.5, // effective armor = 0.3
      isCrit: true,
      critMultiplier: 2.0,
    });
    // 50 * 2.0 * (1 - 0.3) = 70
    expect(res.finalDamage).toBe(70);
    expect(res.isCrit).toBe(true);
    expect(rollCritical(0.25, 0.24)).toBe(true);
    expect(rollCritical(0.25, 0.25)).toBe(false);
  });

  it('calculates poison (true) and burn (magic) DoTs, slow caps, and splash falloff', () => {
    expect(calculateDotTickDamage({ dps: 20, deltaSeconds: 0.5, kind: 'poison', targetMagicResist: 0.7 })).toBe(10);
    expect(calculateDotTickDamage({ dps: 20, deltaSeconds: 0.5, kind: 'burn', targetMagicResist: 0.5 })).toBe(5);
    expect(calculateSlowedSpeed(100, 0.4)).toBe(60);
    expect(calculateSlowedSpeed(100, 0.95)).toBe(25); // capped at 75% slow
    expect(calculateSplashMultiplier(0, 100)).toBe(1);
    expect(calculateSplashMultiplier(100, 100)).toBe(0.5);
    expect(calculateSplashMultiplier(101, 100)).toBe(0);
  });
});

describe('Economy & Tech Tree Formulas', () => {
  it('computes cumulative tower invested cost and 75% sell refund', () => {
    // archer_1 (70) + archer_2 (110) + archer_3 (160) + archer_4a (230) = 570
    const invested = getTowerTotalInvestedCost('archer_4a');
    expect(invested).toBe(570);
    expect(SELL_REFUND_RATIO).toBe(0.75);
    expect(calculateSellRefund(invested)).toBe(Math.floor(570 * 0.75));
  });

  it('applies mage cost discount when mage_t3 tech node is unlocked', () => {
    const baseMageCost = getEffectiveTowerCost('mage_1', []);
    const discountedMageCost = getEffectiveTowerCost('mage_1', ['mage_t1', 'mage_t2', 'mage_t3']);
    expect(baseMageCost).toBe(100);
    expect(discountedMageCost).toBe(90);
    expect(getBattleStartingGold('map_01', ['hero_spells_t3'])).toBe(MAPS.map_01.startingGold + 60);
  });

  it('calculates early wave call gold bonus proportionally', () => {
    expect(calculateEarlyCallBonus(30, 10, 10)).toBe(30);
    expect(calculateEarlyCallBonus(30, 5, 10)).toBe(15);
    expect(calculateEarlyCallBonus(30, 0, 10)).toBe(0);
  });

  it('calculates star ratings accurately (3★ >= 18, 2★ >= 10, 1★ >= 1, defeat = 0)', () => {
    expect(calculateStarRating(20, 20, true)).toBe(3);
    expect(calculateStarRating(18, 20, true)).toBe(3);
    expect(calculateStarRating(17, 20, true)).toBe(2);
    expect(calculateStarRating(10, 20, true)).toBe(2);
    expect(calculateStarRating(9, 20, true)).toBe(1);
    expect(calculateStarRating(1, 20, true)).toBe(1);
    expect(calculateStarRating(0, 20, true)).toBe(0);
    expect(calculateStarRating(15, 20, false)).toBe(0);
  });

  it('validates tech tree prerequisites, spending, and modifier aggregation', () => {
    expect(TECH_NODE_LIST).toHaveLength(15);
    expect(Object.keys(TECH_BRANCHES)).toHaveLength(5);

    // Cannot unlock tier 2 without tier 1
    expect(canUnlockTechNode('archer_t2', [], 10)).toBe(false);
    expect(canUnlockTechNode('archer_t1', [], 1)).toBe(true);
    expect(canUnlockTechNode('archer_t2', ['archer_t1'], 2)).toBe(false); // needs 1 + 2 = 3 stars total
    expect(canUnlockTechNode('archer_t2', ['archer_t1'], 3)).toBe(true);

    const unlocked: TechNodeId[] = ['archer_t1', 'archer_t2', 'hero_spells_t2'];
    expect(calculateSpentStars(unlocked)).toBe(5);
    const mods = computeTechModifiers(unlocked);
    expect(mods.archerRangePct).toBeCloseTo(0.1);
    expect(mods.archerDamagePct).toBeCloseTo(0.12);
    expect(mods.spellCooldownPct).toBeCloseTo(-0.18);
  });

  it('creates a valid default SavePayload', () => {
    const save = createDefaultSavePayload({
      playerId: 'p_1',
      username: 'Commander',
      isGuest: true,
      deviceId: 'dev_abc',
      nowIso: '2026-01-01T00:00:00.000Z',
    });
    expect(save.version).toBe(1);
    expect(Object.keys(save.profile.mapProgress)).toHaveLength(16);
    expect(save.profile.mapProgress.map_01.unlocked).toBe(true);
    expect(save.profile.mapProgress.endless.unlocked).toBe(true);
    expect(save.profile.mapProgress.map_01_b.unlocked).toBe(false);
    expect(save.profile.mapProgress.map_02.unlocked).toBe(false);
    expect(save.profile.seenRegions).toEqual([]);
    expect(save.profile.selectedHeroId).toBe('sir_roland');
    expect(save.profile.selectedTowers).toEqual([...DEFAULT_TOWER_LOADOUT]);
    expect(save.profile.gameplay.language).toBe('en');
  });

  it('normalizes 4-tower loadouts and applies tech bonuses to all 8 tower archetypes', () => {
    expect(TOWER_LOADOUT_SIZE).toBe(4);
    expect(ALL_TOWER_BASE_TYPES).toHaveLength(8);
    expect(BASE_TOWER_ID_BY_TYPE).toEqual(BASE_TOWER_IDS);
    expect(normalizeTowerLoadout()).toEqual(['archer', 'barracks', 'mage', 'artillery']);
    expect(normalizeTowerLoadout(['frost', 'tesla'])).toEqual(['frost', 'tesla', 'archer', 'barracks']);
    expect(normalizeTowerLoadout(['sun', 'sun', 'invalid' as never, 'alchemist', 'frost', 'tesla'])).toEqual([
      'sun',
      'alchemist',
      'frost',
      'tesla',
    ]);

    const arcaneTech: TechNodeId[] = ['mage_t1', 'mage_t2', 'mage_t3'];
    const frostStats = getEffectiveTowerStats('frost_1', arcaneTech);
    const sunStats = getEffectiveTowerStats('sun_1', arcaneTech);
    expect(frostStats.cost).toBe(Math.round(TOWERS.frost_1.cost * 0.9));
    expect(frostStats.damage).toBeGreaterThan(TOWERS.frost_1.damage);
    expect(sunStats.cost).toBe(Math.round(TOWERS.sun_1.cost * 0.9));
    expect(sunStats.attackRate).toBeGreaterThan(TOWERS.sun_1.attackRate);

    const siegeTech: TechNodeId[] = ['artillery_t1', 'artillery_t2', 'artillery_t3'];
    const teslaStats = getEffectiveTowerStats('tesla_1', siegeTech);
    const alchStats = getEffectiveTowerStats('alchemist_1', siegeTech);
    expect(teslaStats.damage).toBeGreaterThan(TOWERS.tesla_1.damage);
    expect(teslaStats.burnDps).toBe(10);
    expect(alchStats.splashRadius).toBeGreaterThan(TOWERS.alchemist_1.special!.splashRadius!);
  });
});

describe('Tower, Enemy, Hero, and Spell Data Integrity', () => {
  it('defines all 40 towers across 8 lines with consistent parent/upgrade graphs', () => {
    expect(TOWER_LIST).toHaveLength(40);
    expect(Object.keys(BASE_TOWER_IDS)).toHaveLength(8);
    expect(TOWERS.sun_1.damageType).toBe('true');
    expect(TOWERS.sun_4a.damageType).toBe('true');
    expect(TOWERS.alchemist_1.projectileKey).toBe('proj.acid_flask');
    expect(TOWERS.sun_1.projectileKey).toBe('proj.sun_beam');

    for (const tower of TOWER_LIST) {
      expect(tower.cost).toBeGreaterThan(0);
      expect(tower.range).toBeGreaterThan(0);
      if (tower.tier === 1) {
        expect(tower.parentId).toBeNull();
      } else {
        expect(tower.parentId).not.toBeNull();
        const parent = TOWERS[tower.parentId!];
        expect(parent).toBeDefined();
        expect(parent.upgradesTo).toContain(tower.id);
        expect(parent.tier).toBe(tower.tier - 1);
      }
      if (tower.tier === 4) {
        expect(tower.upgradesTo).toHaveLength(0);
      }
      if (tower.baseType === 'barracks') {
        expect(tower.garrison).toBeDefined();
        expect(tower.garrison!.unitCount).toBe(3);
      }
    }
  });

  it('defines all 21 enemy archetypes including 10 signature region enemies and boss_warlord', () => {
    expect(ENEMY_LIST).toHaveLength(21);
    expect(ENEMIES.boss_warlord.traits).toContain('boss');
    expect(ENEMIES.harpy.traits).toContain('flying');
    expect(ENEMIES.wyvern.traits).toContain('flying');
    expect(ENEMIES.ice_banshee.traits).toContain('flying');
    expect(ENEMIES.void_drake.traits).toContain('flying');
    expect(ENEMIES.shaman.ability?.kind).toBe('heal_allies');
    expect(ENEMIES.necromancer.ability?.kind).toBe('summon_minions');

    const signatureByRegion: Array<[keyof typeof REGIONS, Array<keyof typeof ENEMIES>]> = [
      ['region_01', ['forest_troll', 'goblin_sapper']],
      ['region_02', ['bog_stalker', 'plague_toad']],
      ['region_03', ['frost_yeti', 'ice_banshee']],
      ['region_04', ['magma_hound', 'ember_brute']],
      ['region_05', ['obsidian_knight', 'void_drake']],
    ];
    for (const [regionId, enemyIds] of signatureByRegion) {
      const regionMaps = getMapsByRegion(regionId);
      for (const enemyId of enemyIds) {
        expect(ENEMIES[enemyId].nativeRegion).toBe(regionId);
        // Verify each signature enemy appears across its home region's stages
        for (const map of regionMaps) {
          const appears = map.waves.some((w) => w.groups.some((g) => g.enemyId === enemyId));
          expect(appears).toBe(true);
        }
      }
    }
  });

  it('defines all three heroes (including Ignis) with 10 scaling levels and both spells', () => {
    expect(HERO_LIST).toHaveLength(3);
    expect(HEROES.sir_roland.combatStyle).toBe('melee');
    expect(HEROES.sir_roland.skillTargeting).toBe('self');
    expect(HEROES.sir_roland.unlockStars).toBe(0);
    expect(HEROES.lyra.combatStyle).toBe('ranged');
    expect(HEROES.lyra.skillTargeting).toBe('ground');
    expect(HEROES.lyra.unlockStars).toBe(0);
    expect(HEROES.ignis.combatStyle).toBe('ranged');
    expect(HEROES.ignis.damageType).toBe('magic');
    expect(HEROES.ignis.canHitAir).toBe(true);
    expect(HEROES.ignis.attackRange).toBe(175);
    expect(HEROES.ignis.splashRadius).toBe(42);
    expect(HEROES.ignis.unlockStars).toBe(6);
    expect(HEROES.ignis.skillTargeting).toBe('ground');
    expect(HEROES.ignis.skill.name).toBe('Phoenix Nova');
    expect(HEROES.ignis.skill.cooldown).toBe(22);
    expect(HEROES.ignis.skill.radius).toBe(135);
    expect(HEROES.ignis.skill.burnDps).toBe(24);
    expect(HEROES.ignis.skill.burnDuration).toBe(4);

    expect(isHeroUnlocked('sir_roland', 0)).toBe(true);
    expect(isHeroUnlocked('lyra', 0)).toBe(true);
    expect(isHeroUnlocked('ignis', 5)).toBe(false);
    expect(isHeroUnlocked('ignis', 6)).toBe(true);

    for (const hero of HERO_LIST) {
      expect(hero.levels).toHaveLength(10);
      for (let i = 1; i < hero.levels.length; i++) {
        expect(hero.levels[i].maxHp).toBeGreaterThan(hero.levels[i - 1].maxHp);
        expect(hero.levels[i].damage).toBeGreaterThan(hero.levels[i - 1].damage);
      }
    }

    expect(SPELLS.reinforcements.cooldown).toBe(18);
    expect(SPELLS.reinforcements.summon?.unitCount).toBe(2);
    expect(SPELLS.reinforcements.summon?.duration).toBe(15);
    expect(SPELLS.meteor_strike.cooldown).toBe(45);
  });
});

describe('Maps & Endless Generator Integrity', () => {
  it('has 5 campaign regions (15 stages) + 1 Shattered Rift endless map with expected wave counts and boss', () => {
    expect(REGION_LIST).toHaveLength(6);
    expect(CAMPAIGN_REGIONS).toHaveLength(5);
    expect(PROLOGUE_CHRONICLE.title).toContain('Eclipse');
    expect(MAP_LIST).toHaveLength(16);
    expect(ALL_MAP_IDS).toHaveLength(16);
    expect(CAMPAIGN_MAPS).toHaveLength(15);
    expect(MAPS.map_01.waves).toHaveLength(10);
    expect(MAPS.map_02.waves).toHaveLength(11);
    expect(MAPS.map_03.waves).toHaveLength(12);
    expect(MAPS.map_04.waves).toHaveLength(13);
    expect(MAPS.map_05.waves).toHaveLength(15);

    for (const region of CAMPAIGN_REGIONS) {
      expect(region.mapIds).toHaveLength(3);
      expect(getMapsByRegion(region.id)).toHaveLength(3);
    }
    expect(REGIONS.region_rift.mapIds).toEqual(['endless']);

    const wave15Enemies = MAPS.map_05.waves[14].groups.map((g) => g.enemyId);
    expect(wave15Enemies).toContain('boss_warlord');
  });

  it('ensures every map satisfies 1280x720 bounds, HUD margins, slot spacing, and road clearance', () => {
    const safeMinY = HUD_TOP_SAFE_MARGIN;
    const safeMaxY = LOGICAL_HEIGHT - HUD_BOTTOM_SAFE_MARGIN;

    for (const map of MAP_LIST) {
      expect(map.width).toBe(LOGICAL_WIDTH);
      expect(map.height).toBe(LOGICAL_HEIGHT);
      expect(map.buildSlots.length).toBeGreaterThanOrEqual(8);
      expect(map.buildSlots.length).toBeLessThanOrEqual(12);

      const pathIds = new Set(map.paths.map((p) => p.id));
      for (const path of map.paths) {
        expect(path.waypoints.length).toBeGreaterThanOrEqual(2);
        for (const wp of path.waypoints) {
          expect(wp.x).toBeGreaterThanOrEqual(0);
          expect(wp.x).toBeLessThanOrEqual(LOGICAL_WIDTH);
          expect(wp.y).toBeGreaterThanOrEqual(safeMinY);
          expect(wp.y).toBeLessThanOrEqual(safeMaxY);
        }
      }

      for (let i = 0; i < map.buildSlots.length; i++) {
        const s = map.buildSlots[i];
        expect(s.y).toBeGreaterThanOrEqual(safeMinY);
        expect(s.y).toBeLessThanOrEqual(safeMaxY);
        const roadD = minRoadDistance(s, map);
        expect(roadD).toBeGreaterThanOrEqual(44);
        expect(roadD).toBeLessThanOrEqual(170);

        for (let j = i + 1; j < map.buildSlots.length; j++) {
          const o = map.buildSlots[j];
          expect(Math.hypot(s.x - o.x, s.y - o.y)).toBeGreaterThanOrEqual(72);
        }
      }

      for (const wave of map.waves) {
        for (const g of wave.groups) {
          expect(ENEMIES[g.enemyId]).toBeDefined();
          expect(pathIds.has(g.pathId)).toBe(true);
        }
      }
    }
  });

  it('generates deterministic scaling endless waves with bosses every 10th wave', () => {
    const w10a = generateEndlessWave(10);
    const w10b = generateEndlessWave(10);
    expect(w10a).toEqual(w10b);
    expect(w10a.groups.some((g) => g.enemyId === 'boss_warlord')).toBe(true);
    expect(getEndlessEnemyHpMultiplier(1)).toBe(1);
    expect(getEndlessEnemyHpMultiplier(20)).toBeGreaterThan(getEndlessEnemyHpMultiplier(10));
  });
});

describe('Anti-Cheat Run Validator', () => {
  it('accepts a legitimate campaign victory run and awards accurate stars', () => {
    const res = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'sir_roland',
      victory: true,
      wavesCleared: 10,
      livesRemaining: 19,
      score: 9500,
      enemiesDefeated: 155,
      goldEarned: 1850,
      towersBuilt: 9,
      durationSeconds: 320,
      clientVersion: '1.0.0',
    });
    expect(res.valid).toBe(true);
    expect(res.starsAwarded).toBe(3);
  });

  it('rejects tampered scores, impossible durations, and invalid victory states', () => {
    const tamperedScore = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'lyra',
      victory: true,
      wavesCleared: 10,
      livesRemaining: 20,
      score: 9_999_999,
      enemiesDefeated: 150,
      goldEarned: 1800,
      towersBuilt: 8,
      durationSeconds: 300,
      clientVersion: '1.0.0',
    });
    expect(tamperedScore.valid).toBe(false);

    const tooFast = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'sir_roland',
      victory: true,
      wavesCleared: 10,
      livesRemaining: 20,
      score: 5000,
      enemiesDefeated: 140,
      goldEarned: 1500,
      towersBuilt: 6,
      durationSeconds: 5,
      clientVersion: '1.0.0',
    });
    expect(tooFast.valid).toBe(false);

    const fakeVictory = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'sir_roland',
      victory: true,
      wavesCleared: 3,
      livesRemaining: 20,
      score: 1200,
      enemiesDefeated: 30,
      goldEarned: 500,
      towersBuilt: 4,
      durationSeconds: 80,
      clientVersion: '1.0.0',
    });
    expect(fakeVictory.valid).toBe(false);
  });
});

describe('Smooth Organic Spline Paths & Combat Juice Events', () => {
  it('preserves exact start and end points and rounds sharp corners smoothly', () => {
    const raw: Vec2[] = [
      { x: 0, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 400 },
      { x: 400, y: 400 },
    ];

    const smoothed = sampleSmoothPath(raw, 42, 8);
    expect(smoothed.length).toBeGreaterThan(raw.length);
    expect(smoothed[0]).toEqual(raw[0]);
    expect(smoothed[smoothed.length - 1]).toEqual(raw[raw.length - 1]);

    const meta = getSmoothPathMetadata(raw, 42, 8);
    // Raw 90-degree corners are smoothed into gentle sub-segments (< 20 deg per step)
    expect(meta.maxTurnAngleDeg).toBeLessThan(20);
    // Convex hull guarantee: no overshoot outside original bounding box [0..400] x [200..400]
    for (const pt of meta.points) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(400);
      expect(pt.y).toBeGreaterThanOrEqual(200);
      expect(pt.y).toBeLessThanOrEqual(400);
    }
    expect(meta.totalLength).toBeGreaterThan(0);
    expect(meta.totalLength).toBeLessThan(600); // rounded corners are slightly shorter than 200+200+200
    expect(meta.cumulativeLengths[meta.cumulativeLengths.length - 1]).toBeCloseTo(meta.totalLength, 6);
  });

  it('handles edge cases cleanly (0-2 waypoints, collinear segments, zero radius)', () => {
    expect(sampleSmoothPath([])).toEqual([]);
    expect(sampleSmoothPath([{ x: 10, y: 20 }])).toEqual([{ x: 10, y: 20 }]);
    const two = [
      { x: 0, y: 100 },
      { x: 300, y: 100 },
    ];
    expect(sampleSmoothPath(two)).toEqual(two);
    expect(
      sampleSmoothPath([
        { x: 0, y: 100 },
        { x: 150, y: 100 },
        { x: 300, y: 100 },
      ]),
    ).toEqual([
      { x: 0, y: 100 },
      { x: 150, y: 100 },
      { x: 300, y: 100 },
    ]);
  });

  it('keeps all 16 maps build slots at least 65px clear of both raw and smoothed paths', () => {
    for (const map of MAP_LIST) {
      const smoothedPaths = map.paths.map((p) => sampleSmoothPath(p.waypoints));
      for (const slot of map.buildSlots) {
        let minRawDist = Infinity;
        let minSmoothDist = Infinity;
        for (const path of map.paths) {
          minRawDist = Math.min(minRawDist, pointToPolylineDistance(slot, path.waypoints));
        }
        for (const poly of smoothedPaths) {
          minSmoothDist = Math.min(minSmoothDist, pointToPolylineDistance(slot, poly));
        }
        expect(minRawDist).toBeGreaterThanOrEqual(65);
        expect(minSmoothDist).toBeGreaterThanOrEqual(65);
      }
    }
  });

  it('supports new combat juice events in GameEngineEvent union', () => {
    const events: GameEngineEvent[] = [
      {
        type: 'PROJECTILE_FIRED',
        projectileId: 'p1',
        sourceId: 't1',
        targetId: 'e1',
        from: { x: 100, y: 100 },
        to: { x: 200, y: 150 },
        projectileKey: 'proj.arrow',
        sfxKey: 'sfx.arrow',
        towerId: 'archer_4a',
        angle: 0.46,
      },
      {
        type: 'MELEE_STRIKE',
        attackerId: 'hero_1',
        attackerKind: 'hero',
        from: { x: 300, y: 300 },
        to: { x: 330, y: 300 },
        isCrit: true,
        isBoss: false,
      },
      {
        type: 'HERO_SKILL_USED',
        heroId: 'sir_roland',
        skillName: 'Bastion Slam',
        position: { x: 300, y: 300 },
        radius: 85,
      },
      {
        type: 'BOSS_ABILITY',
        enemyInstanceId: 'boss_1',
        ability: 'tower_stun',
        position: { x: 600, y: 360 },
        radius: 170,
        targetTowerId: 't1',
      },
      {
        type: 'SYNERGY_TRIGGERED',
        synergy: 'shatter',
        position: { x: 400, y: 350 },
        bonusDamage: 65,
      },
      {
        type: 'LANDMARK_ACTIVATED',
        landmarkId: 'lm_map_05_royal_ballista',
        kind: 'royal_ballista',
        position: { x: 790, y: 360 },
        targetPos: { x: 1120, y: 360 },
        radius: 90,
      },
      {
        type: 'KILL_STREAK',
        count: 10,
        label: 'UNSTOPPABLE!',
        bonusGold: 25,
        position: { x: 520, y: 320 },
      },
      {
        type: 'NEW_ENEMY_ENCOUNTERED',
        enemyId: 'wyvern',
      },
    ];
    expect(events).toHaveLength(8);
  });
});

describe('Packages B + C: Synergies, Landmarks, Challenge Modes & Achievements', () => {
  it('defines all 4 elemental synergies and 12 achievements with star rewards', () => {
    expect(SYNERGY_LIST).toHaveLength(4);
    expect(Object.keys(SYNERGIES)).toEqual(['shatter', 'superconduct', 'inferno', 'holy_rally']);

    expect(ACHIEVEMENT_LIST).toHaveLength(12);
    for (const ach of ACHIEVEMENT_LIST) {
      expect(ach.starReward).toBe(1);
      expect(ACHIEVEMENTS[ach.id]).toBeDefined();
    }
  });

  it('computes total earned stars across campaign, Heroic/Iron clears, and achievements', () => {
    const save = createDefaultSavePayload({
      playerId: 'p_star',
      username: 'Tactician',
      isGuest: false,
      deviceId: 'dev_star',
    });
    expect(save.profile.heroProgress.ignis.unlocked).toBe(false);
    expect(save.profile.discoveredEnemies).toEqual([]);
    expect(save.profile.unlockedAchievements).toEqual([]);
    expect(save.profile.tutorialCompleted).toBe(false);

    save.profile.mapProgress.map_01.bestStars = 3;
    save.profile.mapProgress.map_01.heroicCleared = true; // +1
    save.profile.mapProgress.map_01.ironCleared = true; // +1
    save.profile.mapProgress.map_02.bestStars = 2;
    save.profile.unlockedAchievements = ['first_victory', 'flawless_defender', 'first_victory']; // 2 unique = +2

    expect(calculateTotalEarnedStars(save.profile)).toBe(3 + 1 + 1 + 2 + 2);
  });

  it('verifies interactive landmarks, ironAllowedTowers, and unlock chain across all 16 maps', () => {
    const flagshipLandmarks: Array<[keyof typeof MAPS, string]> = [
      ['map_01', 'scout_windmill'],
      ['map_01_c', 'scout_windmill'],
      ['map_02', 'bog_snare'],
      ['map_02_c', 'bog_snare'],
      ['map_03', 'avalanche'],
      ['map_03_c', 'avalanche'],
      ['map_04', 'magma_geyser'],
      ['map_04_c', 'magma_geyser'],
      ['map_05_b', 'royal_ballista'],
      ['map_05', 'royal_ballista'],
    ];

    for (const [id, kind] of flagshipLandmarks) {
      expect(MAPS[id].landmark?.kind).toBe(kind);
    }

    CAMPAIGN_MAPS.forEach((map, idx) => {
      expect(map.order).toBe(idx + 1);
      expect(map.ironAllowedTowers).toHaveLength(2);
      expect(map.worldMapPos).toBeDefined();
      expect(map.regionPos).toBeDefined();
      expect(map.storyDispatch.length).toBeGreaterThan(10);
      if (idx === 0) {
        expect(map.unlockAfter).toBeNull();
      } else {
        expect(map.unlockAfter).toBe(CAMPAIGN_MAPS[idx - 1].id);
      }
      if (map.landmark) {
        for (const slot of map.buildSlots) {
          const d = Math.hypot(map.landmark.x - slot.x, map.landmark.y - slot.y);
          expect(d).toBeGreaterThanOrEqual(52);
        }
      }
    });
    expect(MAPS.endless.worldMapPos).toEqual({ x: 55, y: 18 });
    expect(MAPS.endless.unlockAfter).toBeNull();
  });

  it('generates balanced Heroic (6-wave, 1-life) & Iron (1-mega-wave, 2-tower) modes and validates runs', () => {
    const heroic = getModeWaves(MAPS.map_05, 'heroic');
    expect(heroic.waves).toHaveLength(6);
    expect(heroic.startingLives).toBe(1);
    expect(heroic.startingGold).toBeGreaterThan(MAPS.map_05.startingGold);
    expect(heroic.waves[5].groups.some((g) => g.enemyId === 'boss_warlord')).toBe(true);

    const iron = getModeWaves(MAPS.map_01, 'iron');
    expect(iron.waves).toHaveLength(1);
    expect(iron.startingLives).toBe(1);
    expect(iron.allowedTowers).toEqual(['archer', 'barracks']);
    expect(getBattleStartingGold('map_01', ['hero_spells_t3'], 'iron')).toBe(iron.startingGold + 60);

    const validHeroicRun = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'ignis',
      mode: 'heroic',
      victory: true,
      wavesCleared: 6,
      livesRemaining: 1,
      score: 7500,
      enemiesDefeated: 120,
      goldEarned: 1900,
      towersBuilt: 8,
      durationSeconds: 180,
      clientVersion: '1.1.0',
    });
    expect(validHeroicRun.valid).toBe(true);
    expect(validHeroicRun.starsAwarded).toBe(1);

    const invalidHeroicLives = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'ignis',
      mode: 'heroic',
      victory: true,
      wavesCleared: 6,
      livesRemaining: 5,
      score: 7500,
      enemiesDefeated: 120,
      goldEarned: 1900,
      towersBuilt: 8,
      durationSeconds: 180,
      clientVersion: '1.1.0',
    });
    expect(invalidHeroicLives.valid).toBe(false);

    const validIronRun = validateSubmittedRun({
      mapId: 'map_01',
      heroId: 'sir_roland',
      mode: 'iron',
      victory: true,
      wavesCleared: 1,
      livesRemaining: 1,
      score: 4800,
      enemiesDefeated: 70,
      goldEarned: 1400,
      towersBuilt: 7,
      durationSeconds: 110,
      clientVersion: '1.1.0',
    });
    expect(validIronRun.valid).toBe(true);
    expect(validIronRun.starsAwarded).toBe(1);
  });
});
