import { describe, expect, it } from 'vitest';
import {
  ENEMIES,
  HEROES,
  MAPS,
  SPELLS,
  TOWERS,
  calculateSellRefund,
  getEndlessEnemyHpMultiplier,
  sampleSmoothPath,
  validateSubmittedRun,
} from '@kingdom-bastion/shared';
import type { GameEngineEvent } from '@kingdom-bastion/shared';
import { GameEngine } from '../GameEngine.js';
import type { SimContext } from '../entities/types.js';
import { spawnEnemy } from '../systems/WaveSystem.js';

/** Helper to access internal SimContext strictly inside white-box unit tests */
function getCtx(engine: GameEngine): SimContext {
  return (engine as unknown as { ctx: SimContext }).ctx;
}

/** Deterministic PRNG (LCG) for reproducible test rolls */
function makeRng(seed = 12345): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Constant-roll RNG for testing crits, dodges, executes deterministically */
function fixedRng(val: number): () => number {
  return () => val;
}

describe('GameEngine — Core Simulation', () => {
  describe('Tower build, upgrade, T4 branching, and 75% sell refund', () => {
    it('builds, upgrades through T1->T3->T4a/T4b, tracks invested gold, and refunds 75% on sell', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 }, // Plenty of gold for full upgrade test
      });
      const events: GameEngineEvent[] = [];
      engine.subscribe((e) => events.push(e));

      const startGold = engine.getSnapshot().gold;
      const slot1 = MAPS.map_01.buildSlots[0].id;
      const slot2 = MAPS.map_01.buildSlots[1].id;

      // Invalid slot fails
      expect(engine.buildTower('nonexistent_slot', 'archer')).toBe(false);

      // Build archer_1
      expect(engine.buildTower(slot1, 'archer')).toBe(true);
      // Duplicate slot fails
      expect(engine.buildTower(slot1, 'mage')).toBe(false);

      const t1 = engine.getRenderState().towers[0];
      expect(t1.towerId).toBe('archer_1');
      expect(t1.totalInvested).toBe(TOWERS.archer_1.cost);
      expect(t1.sellRefund).toBe(calculateSellRefund(TOWERS.archer_1.cost));

      // Cannot skip directly to tier 3
      expect(engine.upgradeTower(t1.instanceId, 'archer_3')).toBe(false);

      // Upgrade T1 -> T2 -> T3 -> T4a (Marksman)
      expect(engine.upgradeTower(t1.instanceId, 'archer_2')).toBe(true);
      expect(engine.upgradeTower(t1.instanceId, 'archer_3')).toBe(true);
      expect(engine.upgradeTower(t1.instanceId, 'archer_4a')).toBe(true);
      // Already tier 4 -> cannot upgrade further
      expect(engine.upgradeTower(t1.instanceId, 'archer_4b')).toBe(false);

      const expectedInvested =
        TOWERS.archer_1.cost +
        TOWERS.archer_2.cost +
        TOWERS.archer_3.cost +
        TOWERS.archer_4a.cost;
      const snap = engine.getSelectedTowerSnapshot(t1.instanceId);
      expect(snap).not.toBeNull();
      expect(snap!.towerId).toBe('archer_4a');
      expect(snap!.totalInvested).toBe(expectedInvested);
      expect(snap!.sellRefund).toBe(Math.floor(expectedInvested * 0.75));

      // Also verify Branch B on slot 2
      expect(engine.buildTower(slot2, 'archer')).toBe(true);
      const t2 = engine.getRenderState().towers[1];
      expect(engine.upgradeTower(t2.instanceId, 'archer_2')).toBe(true);
      expect(engine.upgradeTower(t2.instanceId, 'archer_3')).toBe(true);
      expect(engine.upgradeTower(t2.instanceId, 'archer_4b')).toBe(true);
      expect(engine.getSelectedTowerSnapshot(t2.instanceId)?.towerId).toBe('archer_4b');

      // Sell T4a tower -> receives exact 75% refund and frees slot
      const goldBeforeSell = engine.getSnapshot().gold;
      const expectedRefund = Math.floor(expectedInvested * 0.75);
      expect(engine.sellTower(t1.instanceId)).toBe(true);
      expect(engine.getSnapshot().gold).toBe(goldBeforeSell + expectedRefund);
      expect(engine.getSelectedTowerSnapshot(t1.instanceId)).toBeNull();

      // Slot can be rebuilt after selling
      expect(engine.buildTower(slot1, 'mage')).toBe(true);
      expect(events.some((e) => e.type === 'TOWER_BUILT')).toBe(true);
      expect(events.some((e) => e.type === 'TOWER_UPGRADED')).toBe(true);
      expect(events.some((e) => e.type === 'TOWER_SOLD' && e.refund === expectedRefund)).toBe(
        true,
      );
      expect(engine.getSnapshot().gold).toBeLessThan(startGold);
    });
  });

  describe('Flying vs ground targeting & targeting priorities', () => {
    it('prevents artillery mortar and barracks from targeting flying enemies while archer/mage/tesla hit air', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0]; // (165, 125) near path (0,200)-(260,200)
      expect(engine.buildTower(slot.id, 'artillery')).toBe(true);
      const artTower = engine.getRenderState().towers[0];

      // Spawn a flying harpy right in range of slot 1
      const harpy = spawnEnemy(ctx, 'harpy', 'main', 160, 1)!;
      expect(harpy.isFlying).toBe(true);

      // Step 2 seconds: artillery_1 cannot target flying harpy -> no projectiles fired
      engine.step(2.0);
      expect(harpy.hp).toBe(harpy.maxHp);

      // Upgrade artillery to Tesla Coil (artillery_4b) -> CAN hit flying!
      expect(engine.upgradeTower(artTower.instanceId, 'artillery_2')).toBe(true);
      expect(engine.upgradeTower(artTower.instanceId, 'artillery_3')).toBe(true);
      expect(engine.upgradeTower(artTower.instanceId, 'artillery_4b')).toBe(true);

      // Reposition harpy in range
      harpy.pathDistance = 160;
      harpy.x = 160;
      harpy.y = 200;

      engine.step(0.5);
      expect(harpy.hp).toBeLessThan(harpy.maxHp);
    });

    it('respects first, last, strong, and close targeting priorities', () => {
      const makeScenario = (priority: 'first' | 'last' | 'strong' | 'close') => {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
          rng: fixedRng(0.99), // No crits
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const slot = MAPS.map_01.buildSlots[0]; // (165, 125)
        engine.buildTower(slot.id, 'archer');
        const towerId = engine.getRenderState().towers[0].instanceId;
        engine.setTowerPriority(towerId, priority);

        // Enemy A: farthest back (last), low HP
        const lastEnemy = spawnEnemy(ctx, 'goblin', 'main', 80, 1)!;
        // Enemy B: closest to tower (165, 125 -> near x=165, y=200), high HP (strong)
        const closeStrongEnemy = spawnEnemy(ctx, 'orc_knight', 'main', 165, 1)!;
        // Enemy C: farthest forward (first), medium HP
        const firstEnemy = spawnEnemy(ctx, 'goblin', 'main', 230, 1)!;

        const fired: GameEngineEvent[] = [];
        engine.subscribe((e) => {
          if (e.type === 'PROJECTILE_FIRED') fired.push(e);
        });
        engine.step(0.05);
        const firstShot = fired[0];
        expect(firstShot?.type).toBe('PROJECTILE_FIRED');
        return {
          targetId: firstShot.type === 'PROJECTILE_FIRED' ? firstShot.targetId : '',
          lastId: lastEnemy.instanceId,
          closeStrongId: closeStrongEnemy.instanceId,
          firstId: firstEnemy.instanceId,
        };
      };

      const rFirst = makeScenario('first');
      expect(rFirst.targetId).toBe(rFirst.firstId);

      const rLast = makeScenario('last');
      expect(rLast.targetId).toBe(rLast.lastId);

      const rStrong = makeScenario('strong');
      expect(rStrong.targetId).toBe(rStrong.closeStrongId);

      const rClose = makeScenario('close');
      expect(rClose.targetId).toBe(rClose.closeStrongId);
    });
  });

  describe('Armor vs Magic Resistance', () => {
    it('mitigates physical damage on armored orc_knight and magic damage on magic-resistant dark_acolyte', () => {
      const runSingleShot = (towerType: 'archer' | 'mage', enemyId: 'orc_knight' | 'dark_acolyte') => {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const slot = MAPS.map_01.buildSlots[0];
        engine.buildTower(slot.id, towerType);
        const enemy = spawnEnemy(ctx, enemyId, 'main', 160, 1)!;
        const damages: number[] = [];
        engine.subscribe((e) => {
          if (e.type === 'DAMAGE_DEALT') damages.push(e.amount);
        });
        engine.step(0.5);
        return damages[0] ?? 0;
      };

      // Archer (10 physical) vs Orc Knight (55% armor) => ~5 dmg vs Dark Acolyte (0% armor) => 10 dmg
      const arrowVsOrc = runSingleShot('archer', 'orc_knight');
      const arrowVsAcolyte = runSingleShot('archer', 'dark_acolyte');
      expect(arrowVsOrc).toBe(5);
      expect(arrowVsAcolyte).toBe(10);

      // Mage (20 magic) vs Orc Knight (0% MR) => 20 dmg vs Dark Acolyte (65% MR) => 7 dmg
      const boltVsOrc = runSingleShot('mage', 'orc_knight');
      const boltVsAcolyte = runSingleShot('mage', 'dark_acolyte');
      expect(boltVsOrc).toBe(20);
      expect(boltVsAcolyte).toBe(7);
    });
  });

  describe('All 8 Tier-4 Tower Evolutions', () => {
    it('archer_4a (Marksman): high range, armor pierce, and critical strike', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.1), // Guaranteed crit (< 0.25), no execute (>= 0.05)
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'archer');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'archer_2');
      engine.upgradeTower(id, 'archer_3');
      engine.upgradeTower(id, 'archer_4a');

      expect(engine.getRenderState().towers[0].range).toBe(285);

      const orc = spawnEnemy(ctx, 'orc_knight', 'main', 165, 1)!;
      const crits: Array<{ amount: number; isCrit: boolean }> = [];
      engine.subscribe((e) => {
        if (e.type === 'DAMAGE_DEALT') crits.push({ amount: e.amount, isCrit: e.isCrit });
      });

      engine.step(0.4);
      expect(crits.length).toBeGreaterThan(0);
      expect(crits[0].isCrit).toBe(true);
      // Base 58 * 2.2 crit = 127.6; orc armor 0.55 pierced by 35% -> 0.3575 -> ~82 dmg
      expect(crits[0].amount).toBeGreaterThan(75);
      expect(orc.hp).toBeLessThan(orc.maxHp);
    });

    it('archer_4b (Venom Ranger): multi-shot + poison true DOT + slow', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'archer');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'archer_2');
      engine.upgradeTower(id, 'archer_3');
      engine.upgradeTower(id, 'archer_4b');

      const e1 = spawnEnemy(ctx, 'golem', 'main', 150, 1)!;
      const e2 = spawnEnemy(ctx, 'golem', 'main', 180, 1)!;

      let shots = 0;
      engine.subscribe((e) => {
        if (e.type === 'PROJECTILE_FIRED') shots += 1;
      });

      // Single volley fires at BOTH targets (multi-shot)
      engine.step(0.05);
      expect(shots).toBe(2);

      // Step until arrows land and poison ticks
      engine.step(0.35);
      expect(e1.poisonDps).toBe(18);
      expect(e2.poisonDps).toBe(18);
      expect(e1.slowFactor).toBeGreaterThan(0);
    });

    it('barracks_4a (Paladin Keep): high-armor paladins that self-heal in combat', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'barracks');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'barracks_2');
      engine.upgradeTower(id, 'barracks_3');
      engine.upgradeTower(id, 'barracks_4a');

      const paladins = ctx.allies.filter((a) => a.kind === 'paladin');
      expect(paladins.length).toBe(3);
      expect(paladins[0].armor).toBeCloseTo(0.6);

      // Injure paladin and trigger self-heal timer
      paladins[0].hp = 150;
      paladins[0].selfHealTimer = 0.05;
      engine.step(0.1);
      expect(paladins[0].hp).toBeGreaterThan(150);
    });

    it('barracks_4b (Shadow Guild): assassins with dodge, crit, and +4 bonus gold on kill', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.1), // Guarantees both dodge (< 0.45) and crit (< 0.30)
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'barracks');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'barracks_2');
      engine.upgradeTower(id, 'barracks_3');
      engine.upgradeTower(id, 'barracks_4b');

      const assassin = ctx.allies[0];
      expect(assassin.kind).toBe('assassin');
      expect(assassin.dodgeChance).toBeCloseTo(0.45);
      expect(assassin.bonusGoldOnKill).toBe(4);

      // Place a weak goblin right at the rally point so assassin kills it
      const goblin = spawnEnemy(ctx, 'goblin', 'main', 165, 1)!;
      goblin.hp = 10;

      const kills: number[] = [];
      engine.subscribe((e) => {
        if (e.type === 'ENEMY_KILLED') kills.push(e.goldReward);
      });

      engine.step(2.0);
      expect(kills.length).toBe(1);
      // Base goblin gold (6) * goldMultiplier (10) + Shadow Guild bonus (4) = 64
      expect(kills[0]).toBe(ENEMIES.goblin.goldReward * 10 + 4);
      // Assassin took 0 damage because dodge roll (0.1 < 0.45) always succeeded
      expect(assassin.hp).toBe(assassin.maxHp);
    });

    it('mage_4a (Arcane Spire): high single-target magic + periodic teleport-back on 4th shot', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'mage');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'mage_2');
      engine.upgradeTower(id, 'mage_3');
      engine.upgradeTower(id, 'mage_4a');

      // High-HP golem so it survives 4 shots
      const golem = spawnEnemy(ctx, 'golem', 'main', 200, 1)!;
      golem.maxHp = 5000;
      golem.hp = 5000;

      // Pre-set shotsFired to 3 so the very next shot (4th) triggers teleport-back
      ctx.towers[0].shotsFired = 3;
      const distBefore = golem.pathDistance;
      engine.step(0.6);

      // Golem walked forward slightly (~16px) then got teleported back 110px -> net pathDistance much smaller
      expect(golem.pathDistance).toBeLessThan(distBefore - 60);
    });

    it('mage_4b (Frost Sanctum): AOE slow + periodic freeze stun & frost ground zone on 3rd shot', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'mage');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'mage_2');
      engine.upgradeTower(id, 'mage_3');
      engine.upgradeTower(id, 'mage_4b');

      const g1 = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;
      const g2 = spawnEnemy(ctx, 'golem', 'main', 180, 1)!;

      // Pre-set shotsFired to 2 so next shot (3rd) triggers freeze stun + frost zone
      ctx.towers[0].shotsFired = 2;
      engine.step(0.35);

      expect(g1.slowFactor).toBeCloseTo(0.48);
      expect(g2.slowFactor).toBeCloseTo(0.48);
      expect(g1.stunRemaining).toBeGreaterThan(0);
      expect(engine.getRenderState().groundZones.some((z) => z.kind === 'frost')).toBe(true);
    });

    it('artillery_4a (Hellfire Mortar): splash + lingering burn ground zone & burn DOT', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'artillery');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'artillery_2');
      engine.upgradeTower(id, 'artillery_3');
      engine.upgradeTower(id, 'artillery_4a');

      const g1 = spawnEnemy(ctx, 'golem', 'main', 160, 1)!;
      const g2 = spawnEnemy(ctx, 'golem', 'main', 190, 1)!;

      engine.step(0.6);

      expect(g1.hp).toBeLessThan(g1.maxHp);
      expect(g2.hp).toBeLessThan(g2.maxHp);
      expect(g1.burnDps).toBe(24);
      expect(engine.getRenderState().groundZones.some((z) => z.kind === 'burn')).toBe(true);
    });

    it('artillery_4b (Tesla Coil): chains lightning across up to 4 targets including flying', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.99),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'artillery');
      const id = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(id, 'artillery_2');
      engine.upgradeTower(id, 'artillery_3');
      engine.upgradeTower(id, 'artillery_4b');

      const enemies = [
        spawnEnemy(ctx, 'wyvern', 'main', 150, 1)!,
        spawnEnemy(ctx, 'harpy', 'main', 175, 1)!,
        spawnEnemy(ctx, 'orc_knight', 'main', 200, 1)!,
        spawnEnemy(ctx, 'golem', 'main', 225, 1)!,
      ];

      engine.step(0.05);

      const lightningProj = engine
        .getRenderState()
        .projectiles.find((p) => p.kind === 'lightning');
      expect(lightningProj).toBeDefined();
      expect(lightningProj!.chainPoints!.length).toBe(5); // Tower + 4 enemies

      // Every chained enemy (both flying and ground) took magic damage
      for (const e of enemies) {
        expect(e.hp).toBeLessThan(e.maxHp);
      }
    });
  });

  describe('Barracks blocking, rally clamping, and soldier respawn', () => {
    it('clamps rally point to tower range, blocks ground enemies, and respawns fallen soldiers', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        rng: makeRng(42),
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0]; // (165, 125)
      engine.buildTower(slot.id, 'barracks');
      const tower = engine.getRenderState().towers[0];

      // 3 soldiers spawned initially
      expect(engine.getRenderState().allies.length).toBe(3);

      // Request rally far away -> clamped to barracks_1 range (145)
      expect(engine.setBarracksRally(tower.instanceId, { x: 900, y: 600 })).toBe(true);
      const updatedRally = engine.getRenderState().towers[0].rallyPoint!;
      const distFromTower = Math.hypot(updatedRally.x - slot.x, updatedRally.y - slot.y);
      expect(distFromTower).toBeLessThanOrEqual(TOWERS.barracks_1.range + 1);

      // Move rally onto the road directly below slot 1: (165, 200)
      expect(engine.setBarracksRally(tower.instanceId, { x: 165, y: 200 })).toBe(true);
      const golem = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;

      // Step 0.5s -> ground golem is engaged and stopped
      engine.step(0.5);
      expect(golem.engagedById).toBeDefined();
      const engagedPos = golem.pathDistance;
      engine.step(0.5);
      expect(golem.pathDistance).toBeCloseTo(engagedPos, 1);

      // Kill one soldier and verify it respawns after respawnTime (10s)
      const firstSoldier = ctx.allies[0];
      firstSoldier.hp = 1;
      golem.meleeTimer = 0;
      engine.step(1.0);
      expect(ctx.allies.length).toBeLessThan(3);

      // Remove golem so remaining soldiers survive, advance 11s -> respawned back to 3
      golem.dead = true;
      engine.step(11.0);
      expect(engine.getRenderState().allies.length).toBe(3);
    });
  });

  describe('Hero movement, combat, XP leveling, and death/respawn', () => {
    it('moves Sir Roland, blocks enemies, dies in lethal combat, and respawns after timer', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const events: GameEngineEvent[] = [];
      engine.subscribe((e) => events.push(e));

      // Move Sir Roland onto the road
      expect(engine.moveHero({ x: 980, y: 200 })).toBe(true);
      expect(events.some((e) => e.type === 'HERO_MOVED')).toBe(true);

      engine.step(2.0);
      expect(engine.getRenderState().hero.x).toBeCloseTo(980, 0);
      expect(engine.getRenderState().hero.y).toBeCloseTo(200, 0);

      // Spawn a lethal boss right at Sir Roland's road position (~980, 200 -> pathDistance ~1452)
      ctx.hero.hp = 5;
      ctx.hero.skillCooldownRemaining = 12;
      const boss = spawnEnemy(ctx, 'boss_warlord', 'main', 1450, 1)!;
      boss.meleeTimer = 0;

      engine.step(0.5);
      expect(engine.getRenderState().hero.isDead).toBe(true);
      expect(events.some((e) => e.type === 'HERO_DIED')).toBe(true);

      // Remove boss, advance through respawnTime (18s)
      boss.dead = true;
      engine.step(19.0);
      expect(engine.getRenderState().hero.isDead).toBe(false);
      expect(engine.getRenderState().hero.hp).toBe(engine.getRenderState().hero.maxHp);
      expect(events.some((e) => e.type === 'HERO_RESPAWNED')).toBe(true);
    });

    it('lets Lyra attack flying enemies at range and level up from XP', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'lyra',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      // Position Lyra near early road
      ctx.hero.x = 180;
      ctx.hero.y = 200;
      ctx.hero.targetX = 180;
      ctx.hero.targetY = 200;

      // Spawn several flying harpies in Lyra's range
      for (let i = 0; i < 6; i++) {
        const h = spawnEnemy(ctx, 'harpy', 'main', 120 + i * 10, 1)!;
        h.hp = 20;
      }

      engine.step(5.0);
      const heroState = engine.getRenderState().hero;
      expect(heroState.xp).toBeGreaterThan(0);
      expect(heroState.level).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Spells: Reinforcements and Meteor Strike', () => {
    it('casts Reinforcements (2 temporary militia for 15s) and enforces cooldown', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const events: GameEngineEvent[] = [];
      engine.subscribe((e) => events.push(e));

      expect(engine.castSpell('reinforcements', { x: 200, y: 200 })).toBe(true);
      // Cannot cast again while on cooldown
      expect(engine.castSpell('reinforcements', { x: 200, y: 200 })).toBe(false);

      const militia = engine.getRenderState().allies.filter((a) => a.kind === 'militia');
      expect(militia.length).toBe(2);
      expect(engine.getSnapshot().spells.reinforcements.ready).toBe(false);
      expect(events.some((e) => e.type === 'SPELL_CAST' && e.spellId === 'reinforcements')).toBe(
        true,
      );

      // After 15.5s, militia expire cleanly
      engine.step(15.5);
      expect(engine.getRenderState().allies.filter((a) => a.kind === 'militia').length).toBe(0);

      // After remaining 3s (total 18.5s >= 18s), spell is ready again
      engine.step(3.0);
      expect(engine.getSnapshot().spells.reinforcements.ready).toBe(true);
    });

    it('casts Meteor Strike dealing heavy AOE true damage + burn + ground zones', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const golem = spawnEnemy(ctx, 'golem', 'main', 200, 1)!;
      const hpBefore = golem.hp;

      expect(engine.castSpell('meteor_strike', { x: golem.x, y: golem.y })).toBe(true);
      expect(engine.getSnapshot().spells.meteor_strike.cooldownTotal).toBe(
        SPELLS.meteor_strike.cooldown,
      );

      // Advance 1.2s so all 3 staggered meteors impact
      engine.step(1.2);
      expect(golem.hp).toBeLessThan(hpBefore - 150);
      expect(golem.burnDps).toBe(SPELLS.meteor_strike.damage!.burnDps);
      expect(engine.getRenderState().groundZones.some((z) => z.kind === 'burn')).toBe(true);
    });
  });

  describe('Early wave call, speed, pause, and tech tree bonuses', () => {
    it('awards early call bonus gold, reduces spell cooldowns, respects pause and 1x/2x/3x speed', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [
          'hero_spells_t1',
          'hero_spells_t2',
          'hero_spells_t3',
          'archer_t1',
          'mage_t3',
          'barracks_t1',
          'artillery_t3',
        ],
      });

      // Tech tree starting gold bonus (+60)
      expect(engine.getSnapshot().gold).toBe(MAPS.map_01.startingGold + 60);
      // Tech tree spell cooldown bonus (-18%)
      expect(engine.getSnapshot().spells.reinforcements.cooldownTotal).toBeCloseTo(18 * 0.82, 1);

      // Tech tree mage cost discount (-10%)
      const goldBeforeMage = engine.getSnapshot().gold;
      engine.buildTower(MAPS.map_01.buildSlots[0].id, 'mage');
      expect(goldBeforeMage - engine.getSnapshot().gold).toBe(90);

      // Tech tree archer range (+10%)
      engine.buildTower(MAPS.map_01.buildSlots[1].id, 'archer');
      const archer = engine.getRenderState().towers[1];
      expect(archer.range).toBe(Math.round(TOWERS.archer_1.range * 1.1));

      // Tech tree barracks HP (+15%)
      engine.buildTower(MAPS.map_01.buildSlots[2].id, 'barracks');
      expect(engine.getRenderState().allies[0].maxHp).toBe(Math.round(65 * 1.15));

      // Cast spell, then call wave early -> gets early gold bonus & reduces spell CD
      engine.castSpell('reinforcements', { x: 200, y: 200 });
      const cdBeforeCall = engine.getSnapshot().spells.reinforcements.cooldownRemaining;
      const goldBeforeCall = engine.getSnapshot().gold;

      expect(engine.callNextWave()).toBe(true);
      expect(engine.getSnapshot().gold).toBeGreaterThan(goldBeforeCall);
      expect(engine.getSnapshot().spells.reinforcements.cooldownRemaining).toBeLessThan(
        cdBeforeCall,
      );

      // Pause makes step a no-op
      engine.togglePause(true);
      expect(engine.getSnapshot().paused).toBe(true);
      const tPaused = engine.getRenderState().elapsedTime;
      engine.step(5.0);
      expect(engine.getRenderState().elapsedTime).toBe(tPaused);

      // Unpause & verify 3x speed advances 3x simulation time
      engine.togglePause(false);
      engine.setSpeed(3);
      expect(engine.getSpeed()).toBe(3);
      engine.step(1.0);
      expect(engine.getRenderState().elapsedTime).toBeCloseTo(tPaused + 3.0, 1);
    });
  });

  describe('Enemy abilities (Shaman heal, Necromancer summon, Boss stun/haste)', () => {
    it('executes Shaman heal, Necromancer summon, and Boss tower stun', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'archer');

      // Shaman heals injured orc nearby
      const orc = spawnEnemy(ctx, 'orc_knight', 'main', 160, 1)!;
      orc.hp = 50;
      const shaman = spawnEnemy(ctx, 'shaman', 'main', 165, 1)!;
      shaman.abilityTimer = 0.05;

      // Necromancer summons goblins
      const necro = spawnEnemy(ctx, 'necromancer', 'main', 400, 1)!;
      necro.abilityTimer = 0.05;

      // Boss stuns nearest tower
      const boss = spawnEnemy(ctx, 'boss_warlord', 'main', 150, 1)!;
      boss.bossStunTimer = 0.05;

      const countBefore = ctx.enemies.length;
      engine.step(0.15);

      expect(orc.hp).toBeGreaterThan(50);
      expect(ctx.enemies.length).toBeGreaterThan(countBefore);
      expect(engine.getRenderState().towers[0].stunnedUntil).toBeGreaterThan(
        engine.getRenderState().elapsedTime,
      );
    });
  });

  describe('Victory, Defeat, Stars, Endless Scaling & validateSubmittedRun', () => {
    it('triggers Defeat when lives hit 0 and produces a validator-passing run summary', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ended: GameEngineEvent[] = [];
      engine.subscribe((e) => {
        if (e.type === 'BATTLE_ENDED') ended.push(e);
      });

      // Call waves without building defenses until lives reach 0
      engine.callNextWave();
      for (let i = 0; i < 400 && engine.getSnapshot().phase !== 'defeat'; i++) {
        if (engine.getSnapshot().canCallWaveEarly) {
          engine.callNextWave();
        }
        engine.step(1.0);
      }

      expect(engine.getSnapshot().phase).toBe('defeat');
      expect(engine.getSnapshot().lives).toBe(0);
      expect(ended.length).toBe(1);
      if (ended[0].type === 'BATTLE_ENDED') {
        expect(ended[0].victory).toBe(false);
        expect(ended[0].stars).toBe(0);
      }

      const summary = engine.getRunSummary();
      const validation = validateSubmittedRun(summary);
      expect(validation.valid).toBe(true);
      expect(validation.starsAwarded).toBe(0);
    });

    it('clears all 10 waves of map_01 for Victory with 3 stars and passes validateSubmittedRun', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'lyra',
        unlockedTechNodes: [
          'archer_t1',
          'archer_t2',
          'archer_t3',
          'mage_t1',
          'mage_t2',
          'mage_t3',
          'artillery_t1',
          'artillery_t2',
          'artillery_t3',
          'hero_spells_t1',
          'hero_spells_t2',
          'hero_spells_t3',
        ],
        rng: makeRng(777),
      });

      const ended: GameEngineEvent[] = [];
      engine.subscribe((e) => {
        if (e.type === 'BATTLE_ENDED') ended.push(e);
      });

      // Build initial defense on strong mid-map slots
      engine.buildTower('m1_s3', 'archer');
      engine.buildTower('m1_s5', 'mage');
      engine.buildTower('m1_s8', 'barracks');
      engine.moveHero({ x: 560, y: 490 });

      const buildPlan: Array<{ slot: string; type: 'archer' | 'mage' | 'artillery' | 'barracks' }> =
        [
          { slot: 'm1_s2', type: 'artillery' },
          { slot: 'm1_s6', type: 'mage' },
          { slot: 'm1_s4', type: 'archer' },
          { slot: 'm1_s9', type: 'archer' },
          { slot: 'm1_s10', type: 'mage' },
        ];

      // Simulate full campaign with automated upgrade + meteor support
      for (let sec = 0; sec < 700; sec++) {
        const snap = engine.getSnapshot();
        if (snap.phase === 'victory' || snap.phase === 'defeat') break;

        if (snap.phase === 'prep' && snap.nextWaveCountdown <= 8) {
          engine.callNextWave();
        }

        // Build remaining planned towers when affordable
        for (const plan of buildPlan) {
          engine.buildTower(plan.slot, plan.type);
        }

        // Upgrade towers steadily
        for (const t of engine.getRenderState().towers) {
          const def = TOWERS[t.towerId];
          if (def.upgradesTo.length > 0) {
            const pick =
              t.towerId === 'artillery_3'
                ? 'artillery_4b'
                : t.towerId === 'mage_3'
                  ? 'mage_4b'
                  : def.upgradesTo[0];
            engine.upgradeTower(t.instanceId, pick);
          }
        }

        // Cast meteor strike on leading enemy if available
        if (snap.spells.meteor_strike.ready) {
          const enemies = engine.getRenderState().enemies;
          if (enemies.length >= 3) {
            const lead = enemies.reduce((a, b) => (a.pathProgress > b.pathProgress ? a : b));
            engine.castSpell('meteor_strike', { x: lead.x, y: lead.y });
          }
        }

        engine.step(0.5);
      }

      const finalSnap = engine.getSnapshot();
      expect(finalSnap.phase).toBe('victory');
      expect(finalSnap.lives).toBeGreaterThanOrEqual(1);
      expect(ended.length).toBe(1);

      const summary = engine.getRunSummary();
      expect(summary.victory).toBe(true);
      expect(summary.wavesCleared).toBe(MAPS.map_01.waves.length);

      const validation = validateSubmittedRun(summary);
      expect(validation.valid).toBe(true);
      expect(validation.starsAwarded).toBeGreaterThanOrEqual(1);
    });

    it('generates infinite scaled waves in Endless mode with HP scaling and valid run summary', () => {
      const engine = new GameEngine({
        mapId: 'endless',
        heroId: 'lyra',
        unlockedTechNodes: ['hero_spells_t3'],
        rng: makeRng(99),
      });

      const ctx = getCtx(engine);

      // Jump to wave 6 by clearing/advancing to test endless procedural generation & HP scaling
      ctx.wave.currentWave = 5;
      ctx.wave.wavesCleared = 5;
      ctx.elapsedTime = 120;
      ctx.phase = 'prep';
      ctx.wave.prepTimer = 5;
      ctx.wave.prepTotal = 14;

      expect(engine.callNextWave()).toBe(true);
      expect(engine.getSnapshot().currentWave).toBe(6);

      // Step enough to spawn first wave-6 enemies
      engine.step(2.0);
      const enemies = engine.getRenderState().enemies;
      expect(enemies.length).toBeGreaterThan(0);

      const sample = enemies[0];
      const baseHp = ENEMIES[sample.enemyId].maxHp;
      const expectedMult = getEndlessEnemyHpMultiplier(6);
      expect(expectedMult).toBeGreaterThan(1);
      expect(sample.maxHp).toBe(Math.round(baseHp * expectedMult));

      // Verify summary passes validator
      const validation = validateSubmittedRun(engine.getRunSummary());
      expect(validation.valid).toBe(true);
    });
  });

  describe('Package A — Smooth Spline Paths & Combat Juice Events', () => {
    it('compiles map paths with sampleSmoothPath so enemies curve smoothly around road bends', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const compiled = ctx.pathsById.get('main')!;
      const raw = MAPS.map_01.paths[0].waypoints;
      const expectedSmooth = sampleSmoothPath(raw);

      expect(compiled.waypoints.length).toBe(expectedSmooth.length);
      expect(compiled.waypoints.length).toBeGreaterThan(raw.length);
      expect(compiled.waypoints[0]).toEqual(raw[0]);
      expect(compiled.waypoints[compiled.waypoints.length - 1]).toEqual(raw[raw.length - 1]);

      // Walk a goblin around the first corner (260, 200) -> smooth Bezier passes inside the bend (y > 200 before x reaches 260)
      const goblin = spawnEnemy(ctx, 'goblin', 'main', 215, 1)!;
      let curvedInsideCorner = false;
      for (let i = 0; i < 40; i++) {
        engine.step(0.05);
        if (goblin.x > 220 && goblin.x < 260 && goblin.y > 202) {
          curvedInsideCorner = true;
          break;
        }
      }
      expect(curvedInsideCorner).toBe(true);
    });

    it('includes towerId and angle on PROJECTILE_FIRED for both standard towers and Tesla Coil', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const fired: Array<Extract<GameEngineEvent, { type: 'PROJECTILE_FIRED' }>> = [];
      engine.subscribe((e) => {
        if (e.type === 'PROJECTILE_FIRED') fired.push(e);
      });

      // Standard archer shot
      engine.buildTower(MAPS.map_01.buildSlots[0].id, 'archer');
      spawnEnemy(ctx, 'golem', 'main', 165, 1);
      engine.step(0.05);

      const archerShot = fired.find((f) => f.towerId === 'archer_1');
      expect(archerShot).toBeDefined();
      expect(typeof archerShot!.angle).toBe('number');

      // Tesla Coil chain lightning shot
      engine.buildTower(MAPS.map_01.buildSlots[1].id, 'artillery');
      const artId = engine.getRenderState().towers[1].instanceId;
      engine.upgradeTower(artId, 'artillery_2');
      engine.upgradeTower(artId, 'artillery_3');
      engine.upgradeTower(artId, 'artillery_4b');
      engine.step(0.05);

      const teslaShot = fired.find((f) => f.towerId === 'artillery_4b');
      expect(teslaShot).toBeDefined();
      expect(typeof teslaShot!.angle).toBe('number');
    });

    it('emits MELEE_STRIKE for ally, hero, and enemy counter-attacks', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
        remoteConfig: { goldMultiplier: 10 },
        rng: fixedRng(0.1), // Crit for Shadow Guild assassin
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const strikes: Array<Extract<GameEngineEvent, { type: 'MELEE_STRIKE' }>> = [];
      engine.subscribe((e) => {
        if (e.type === 'MELEE_STRIKE') strikes.push(e);
      });

      // 1. Barracks Shadow Guild ally melee strike + enemy counter-attack
      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'barracks');
      const barId = engine.getRenderState().towers[0].instanceId;
      engine.upgradeTower(barId, 'barracks_2');
      engine.upgradeTower(barId, 'barracks_3');
      engine.upgradeTower(barId, 'barracks_4b');
      engine.setBarracksRally(barId, { x: 165, y: 200 });

      const golem = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;
      golem.meleeTimer = 0;

      // 2. Sir Roland melee strike + Boss counter-attack (put skill on cooldown so basic melee fires)
      ctx.hero.x = 500;
      ctx.hero.y = 490;
      ctx.hero.targetX = 500;
      ctx.hero.targetY = 490;
      ctx.hero.skillCooldownRemaining = 12;

      const boss = spawnEnemy(ctx, 'boss_warlord', 'main', 680, 1)!;
      boss.meleeTimer = 0;
      // Place hero right at boss's sampled smoothed road position
      ctx.hero.x = boss.x;
      ctx.hero.y = boss.y;
      ctx.hero.targetX = boss.x;
      ctx.hero.targetY = boss.y;

      engine.step(0.6);

      const allyStrike = strikes.find((s) => s.attackerKind === 'ally');
      expect(allyStrike).toBeDefined();
      expect(allyStrike!.isCrit).toBe(true);

      const heroStrike = strikes.find((s) => s.attackerKind === 'hero');
      expect(heroStrike).toBeDefined();
      expect(heroStrike!.attackerId).toBe('hero:sir_roland');

      const enemyStrike = strikes.find((s) => s.attackerKind === 'enemy');
      expect(enemyStrike).toBeDefined();

      const bossStrike = strikes.find((s) => s.attackerKind === 'enemy' && s.isBoss === true);
      expect(bossStrike).toBeDefined();
    });

    it('emits HERO_SKILL_USED for both Sir Roland (Bastion Slam) and Lyra (Starfall Volley)', () => {
      // Sir Roland
      const rolandEngine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const rCtx = getCtx(rolandEngine);
      rCtx.phase = 'wave_active';

      const rolandSkills: Array<Extract<GameEngineEvent, { type: 'HERO_SKILL_USED' }>> = [];
      rolandEngine.subscribe((e) => {
        if (e.type === 'HERO_SKILL_USED') rolandSkills.push(e);
      });

      const rEnemy = spawnEnemy(rCtx, 'orc_knight', 'main', 160, 1)!;
      rCtx.hero.x = rEnemy.x;
      rCtx.hero.y = rEnemy.y;
      rCtx.hero.targetX = rEnemy.x;
      rCtx.hero.targetY = rEnemy.y;

      rolandEngine.castHeroUltimate();
      expect(rolandSkills.length).toBe(1);
      expect(rolandSkills[0].heroId).toBe('sir_roland');
      expect(rolandSkills[0].skillName).toBe(HEROES.sir_roland.skill.name);
      expect(rolandSkills[0].radius).toBe(HEROES.sir_roland.skill.radius);

      // Lyra
      const lyraEngine = new GameEngine({
        mapId: 'map_01',
        heroId: 'lyra',
        unlockedTechNodes: [],
      });
      const lCtx = getCtx(lyraEngine);
      lCtx.phase = 'wave_active';

      const lyraSkills: Array<Extract<GameEngineEvent, { type: 'HERO_SKILL_USED' }>> = [];
      lyraEngine.subscribe((e) => {
        if (e.type === 'HERO_SKILL_USED') lyraSkills.push(e);
      });

      const lEnemy = spawnEnemy(lCtx, 'harpy', 'main', 160, 1)!;
      lCtx.hero.x = lEnemy.x + 80;
      lCtx.hero.y = lEnemy.y;
      lCtx.hero.targetX = lEnemy.x + 80;
      lCtx.hero.targetY = lEnemy.y;

      lyraEngine.castHeroUltimate({ x: lEnemy.x, y: lEnemy.y });
      expect(lyraSkills.length).toBe(1);
      expect(lyraSkills[0].heroId).toBe('lyra');
      expect(lyraSkills[0].skillName).toBe(HEROES.lyra.skill.name);
      expect(lyraSkills[0].radius).toBe(HEROES.lyra.skill.radius);
    });

    it('emits BOSS_ABILITY for war_cry, tower_stun, and summon', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const bossEvents: Array<Extract<GameEngineEvent, { type: 'BOSS_ABILITY' }>> = [];
      engine.subscribe((e) => {
        if (e.type === 'BOSS_ABILITY') bossEvents.push(e);
      });

      const slot = MAPS.map_01.buildSlots[0];
      engine.buildTower(slot.id, 'archer');
      const towerId = engine.getRenderState().towers[0].instanceId;

      const boss = spawnEnemy(ctx, 'boss_warlord', 'main', 150, 1)!;
      boss.abilityTimer = 0.05;
      boss.bossStunTimer = 0.05;
      boss.bossSummonTimer = 0.05;

      engine.step(0.15);

      const warCry = bossEvents.find((e) => e.ability === 'war_cry');
      const towerStun = bossEvents.find((e) => e.ability === 'tower_stun');
      const summon = bossEvents.find((e) => e.ability === 'summon');

      expect(warCry).toBeDefined();
      expect(warCry!.enemyInstanceId).toBe(boss.instanceId);
      expect(towerStun).toBeDefined();
      expect(towerStun!.targetTowerId).toBe(towerId);
      expect(summon).toBeDefined();
    });
  });

  describe('Packages B + C — Ignis, Active Ultimates, Synergies, Landmarks & Modes', () => {
    it('supports Hero #3 Ignis firing splashing burning fireballs and casting Phoenix Nova', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'ignis',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const events: GameEngineEvent[] = [];
      engine.subscribe((e) => events.push(e));

      // Place Ignis near road
      ctx.hero.x = 180;
      ctx.hero.y = 140;
      ctx.hero.targetX = 180;
      ctx.hero.targetY = 140;

      const e1 = spawnEnemy(ctx, 'orc_knight', 'main', 175, 1)!;
      const e2 = spawnEnemy(ctx, 'harpy', 'main', 195, 1)!;

      // Basic fireball fires and splashes + burns both ground and flying
      engine.step(0.05);
      expect(
        engine.getRenderState().projectiles.some((p) => p.kind === 'fireball'),
      ).toBe(true);

      engine.step(0.35);
      expect(e1.hp).toBeLessThan(e1.maxHp);
      expect(e2.hp).toBeLessThan(e2.maxHp);
      expect(e1.burnDps).toBe(10);

      // Snapshot ultimate metadata
      const snapBefore = engine.getSnapshot();
      expect(snapBefore.hero.ultimateReady).toBe(true);
      expect(snapBefore.hero.skillName).toBe('Phoenix Nova');
      expect(snapBefore.hero.skillTargeting).toBe('ground');

      // Cast Phoenix Nova at target position
      const hpBeforeUlt = e1.hp;
      expect(engine.castHeroUltimate({ x: e1.x, y: e1.y })).toBe(true);
      expect(engine.castHeroUltimate({ x: e1.x, y: e1.y })).toBe(false); // On cooldown
      expect(e1.hp).toBeLessThan(hpBeforeUlt - 60);
      expect(e1.burnDps).toBe(24);
      expect(engine.getRenderState().groundZones.some((z) => z.kind === 'burn' && z.radius === 135)).toBe(true);
      expect(
        events.some((e) => e.type === 'HERO_SKILL_USED' && e.heroId === 'ignis' && e.skillName === 'Phoenix Nova'),
      ).toBe(true);

      // Verify ultimate cooldown acceleration on basic attack hit (+1.2s) and kill (+2.5s)
      const cdAfterCast = engine.getSnapshot().hero.ultimateCooldownRemaining;
      const weak = spawnEnemy(ctx, 'goblin', 'main', 180, 1)!;
      weak.hp = 5;
      ctx.hero.attackTimer = 0;
      engine.step(0.5);
      const cdAfterKill = engine.getSnapshot().hero.ultimateCooldownRemaining;
      // Elapsed 0.5s + hit acceleration 1.2s + kill acceleration 2.5s => at least 3.5s reduced!
      expect(cdAfterCast - cdAfterKill).toBeGreaterThanOrEqual(3.5);
    });

    it('triggers Sir Roland Bastion Slam stun + knockback + self-heal via castHeroUltimate', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      const golem = spawnEnemy(ctx, 'golem', 'main', 200, 1)!;
      ctx.hero.x = golem.x;
      ctx.hero.y = golem.y;
      ctx.hero.targetX = golem.x;
      ctx.hero.targetY = golem.y;
      ctx.hero.hp = 150;

      const distBefore = golem.pathDistance;
      expect(engine.castHeroUltimate()).toBe(true);
      expect(golem.stunRemaining).toBeCloseTo(2.5, 1);
      expect(golem.pathDistance).toBeCloseTo(distBefore - 40, 1);
      expect(ctx.hero.hp).toBeGreaterThan(150);
    });

    it('triggers all 4 Elemental Synergies (shatter, superconduct, inferno, holy_rally)', () => {
      // 1. SHATTER: Slowed enemy hit by Artillery -> +45% dmg & 75px glacial AOE burst
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'artillery');
        const g1 = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;
        const g2 = spawnEnemy(ctx, 'golem', 'main', 215, 1)!; // Within 75px shatter AOE
        g1.slowFactor = 0.4;
        g1.slowRemaining = 3.0;

        engine.step(0.6);
        expect(synergies).toContain('shatter');
        expect(engine.getSnapshot().synergyCounts.shatter).toBeGreaterThanOrEqual(1);
        expect(g2.hp).toBeLessThan(g2.maxHp);
      }

      // 2. SUPERCONDUCT: Poisoned enemy hit by Tesla Coil -> 40% Armor & MR shred for 4s
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'artillery');
        const artId = engine.getRenderState().towers[0].instanceId;
        engine.upgradeTower(artId, 'artillery_2');
        engine.upgradeTower(artId, 'artillery_3');
        engine.upgradeTower(artId, 'artillery_4b');

        const golem = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;
        golem.poisonDps = 18;
        golem.poisonRemaining = 4.0;

        engine.step(0.05);
        expect(synergies).toContain('superconduct');
        expect(golem.shredAmount).toBeCloseTo(0.4);
        expect(golem.shredRemaining).toBeGreaterThan(3.5);
      }

      // 3. INFERNO: Burning enemy hit by Arcane Spire / Ignis -> True AoE detonation + burn spread
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'mage');
        const mageId = engine.getRenderState().towers[0].instanceId;
        engine.upgradeTower(mageId, 'mage_2');
        engine.upgradeTower(mageId, 'mage_3');
        engine.upgradeTower(mageId, 'mage_4a');

        const g1 = spawnEnemy(ctx, 'golem', 'main', 165, 1)!;
        const g2 = spawnEnemy(ctx, 'golem', 'main', 210, 1)!; // Leading target (within 70px of g1)
        g2.burnDps = 24;
        g2.burnRemaining = 4.0;

        engine.step(0.35);
        expect(synergies).toContain('inferno');
        expect(engine.getSnapshot().synergyCounts.inferno).toBeGreaterThanOrEqual(1);
        expect(g1.hp).toBeLessThan(g1.maxHp);
        expect(g1.burnDps).toBeGreaterThan(0);
      }

      // 4. HOLY RALLY: Paladin Keep within 180px of Sir Roland or Mage tower -> +25% armor & 2x regen
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
          remoteConfig: { goldMultiplier: 10 },
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'barracks');
        const barId = engine.getRenderState().towers[0].instanceId;
        engine.upgradeTower(barId, 'barracks_2');
        engine.upgradeTower(barId, 'barracks_3');
        engine.upgradeTower(barId, 'barracks_4a');

        // Move Sir Roland right next to the Paladins
        const paladin = ctx.allies[0];
        ctx.hero.x = paladin.x;
        ctx.hero.y = paladin.y;
        ctx.hero.targetX = paladin.x;
        ctx.hero.targetY = paladin.y;
        paladin.hp = 150;
        paladin.selfHealTimer = 0.05;

        engine.step(0.1);
        expect(paladin.holyRallyBuffed).toBe(true);
        expect(synergies).toContain('holy_rally');
        // 2x self-heal = +64 HP (150 -> 214)
        expect(paladin.hp).toBeGreaterThanOrEqual(214);
      }
    });

    it('activates all 5 interactive map landmarks with their distinct tactical effects', () => {
      // Map 01: Scout Windmill (+18% tower range within 260px)
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
          remoteConfig: { goldMultiplier: 5 },
        });
        // m1_s5 (565, 380) is ~157px from scout_windmill (485, 245)
        engine.buildTower('m1_s5', 'archer');
        const baseRange = engine.getRenderState().towers[0].range;
        expect(engine.getSnapshot().landmark?.kind).toBe('scout_windmill');
        expect(engine.activateLandmark()).toBe(true);
        expect(engine.getRenderState().towers[0].range).toBe(Math.round(baseRange * 1.18));
        expect(engine.getAchievementStats().landmarkActivations).toBe(1);
      }

      // Map 02: Bog Snare (60% slow for 6s to ground enemies near targetPos)
      {
        const engine = new GameEngine({
          mapId: 'map_02',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const lm = MAPS.map_02.landmark!;
        const e = spawnEnemy(ctx, 'orc_knight', MAPS.map_02.paths[0].id, 0, 1)!;
        e.x = lm.targetPos.x;
        e.y = lm.targetPos.y;
        expect(engine.activateLandmark()).toBe(true);
        expect(e.slowFactor).toBeCloseTo(0.6);
        expect(e.slowRemaining).toBeCloseTo(6.0);
      }

      // Map 03: Glacial Avalanche (90 true dmg + 2.2s freeze + 60px pushback)
      {
        const engine = new GameEngine({
          mapId: 'map_03',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const lm = MAPS.map_03.landmark!;
        const e = spawnEnemy(ctx, 'golem', MAPS.map_03.paths[0].id, 200, 1)!;
        e.x = lm.targetPos.x;
        e.y = lm.targetPos.y;
        const hpBefore = e.hp;
        expect(engine.activateLandmark()).toBe(true);
        expect(e.hp).toBe(hpBefore - 90);
        expect(e.stunRemaining).toBeCloseTo(2.2);
        expect(e.pathDistance).toBeCloseTo(140, 1);
      }

      // Map 04: Magma Geyser (manual + 18s auto-eruption with 110 magic dmg + burn + burn zone)
      {
        const engine = new GameEngine({
          mapId: 'map_04',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const lm = MAPS.map_04.landmark!;
        const activated: string[] = [];
        engine.subscribe((ev) => {
          if (ev.type === 'LANDMARK_ACTIVATED') activated.push(ev.kind);
        });

        // Fast-forward autoTimer to trigger automatic eruption
        ctx.landmark!.autoTimer = 0.05;
        const e = spawnEnemy(ctx, 'golem', MAPS.map_04.paths[0].id, 100, 1)!;
        e.x = lm.targetPos.x;
        e.y = lm.targetPos.y;
        const hpBefore = e.hp;
        // Freeze movement so enemy stays at targetPos during tick
        e.stunRemaining = 1.0;

        engine.step(0.1);
        expect(activated).toContain('magma_geyser');
        expect(e.hp).toBeLessThan(hpBefore);
        expect(e.burnDps).toBe(22);
        expect(engine.getRenderState().groundZones.some((z) => z.kind === 'burn')).toBe(true);
      }

      // Map 05: Royal Ballista (380 dmg with 0.7 armor pierce along central lane)
      {
        const engine = new GameEngine({
          mapId: 'map_05',
          heroId: 'sir_roland',
          unlockedTechNodes: [],
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const lm = MAPS.map_05.landmark!;
        const e = spawnEnemy(ctx, 'golem', MAPS.map_05.paths[0].id, 100, 1)!;
        e.x = lm.targetPos.x - 100;
        e.y = lm.targetPos.y;
        const hpBefore = e.hp;

        expect(engine.activateLandmark()).toBe(true);
        // Golem armor 0.65 pierced by 70% => effective 0.195 => ~306 dmg
        expect(hpBefore - e.hp).toBeGreaterThan(280);
      }
    });

    it('enforces Heroic (6 waves, 1 life) and Iron (1 mega-wave, 1 life, 2 allowed towers) modes', () => {
      // Heroic mode
      const heroic = new GameEngine({
        mapId: 'map_01',
        mode: 'heroic',
        heroId: 'lyra',
        unlockedTechNodes: [],
      });
      const hSnap = heroic.getSnapshot();
      expect(hSnap.mode).toBe('heroic');
      expect(hSnap.lives).toBe(1);
      expect(hSnap.maxLives).toBe(1);
      expect(hSnap.totalWaves).toBe(6);
      expect(hSnap.gold).toBe(Math.round(MAPS.map_01.startingGold * 1.45));
      expect(validateSubmittedRun(heroic.getRunSummary()).valid).toBe(true);

      // Iron mode
      const iron = new GameEngine({
        mapId: 'map_01',
        mode: 'iron',
        heroId: 'lyra',
        unlockedTechNodes: [],
      });
      const iSnap = iron.getSnapshot();
      expect(iSnap.mode).toBe('iron');
      expect(iSnap.lives).toBe(1);
      expect(iSnap.totalWaves).toBe(1);
      expect(iSnap.gold).toBe(Math.round(MAPS.map_01.startingGold * 2.15));
      expect(iSnap.allowedTowers.length).toBe(2);

      // Allowed tower builds, disallowed tower is rejected
      const allowed = iSnap.allowedTowers[0];
      const disallowed = (['archer', 'barracks', 'mage', 'artillery'] as const).find(
        (t) => !iSnap.allowedTowers.includes(t),
      )!;
      expect(iron.buildTower(MAPS.map_01.buildSlots[0].id, disallowed)).toBe(false);
      expect(iron.buildTower(MAPS.map_01.buildSlots[0].id, allowed)).toBe(true);
      expect(validateSubmittedRun(iron.getRunSummary()).valid).toBe(true);
    });

    it('tracks Kill Streaks, activeBoss, nextWavePreview, NEW_ENEMY_ENCOUNTERED, and AchievementStats', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'ignis',
        unlockedTechNodes: [],
        knownEnemies: ['goblin'], // Goblin already known -> should NOT emit NEW_ENEMY_ENCOUNTERED
      });
      const ctx = getCtx(engine);

      // Next wave preview summarizes Wave 1 (8 goblins)
      const preview = engine.getSnapshot().nextWavePreview;
      expect(preview).toEqual([{ enemyId: 'goblin', count: 8 }]);

      const streakEvents: Array<Extract<GameEngineEvent, { type: 'KILL_STREAK' }>> = [];
      const encountered: string[] = [];
      engine.subscribe((e) => {
        if (e.type === 'KILL_STREAK') streakEvents.push(e);
        if (e.type === 'NEW_ENEMY_ENCOUNTERED') encountered.push(e.enemyId);
      });

      ctx.phase = 'wave_active';

      // Spawn boss -> activeBoss populated + NEW_ENEMY_ENCOUNTERED fires once for boss_warlord
      const boss = spawnEnemy(ctx, 'boss_warlord', 'main', 200, 1)!;
      expect(engine.getSnapshot().activeBoss).toEqual({
        enemyId: 'boss_warlord',
        name: ENEMIES.boss_warlord.name,
        hp: boss.maxHp,
        maxHp: boss.maxHp,
      });
      expect(encountered).toEqual(['boss_warlord']);

      // Spawn 9 weak goblins + weak boss and wipe all 10 with Phoenix Nova -> 10x KILL_STREAK!
      boss.hp = 10;
      for (let i = 0; i < 9; i++) {
        const g = spawnEnemy(ctx, 'goblin', 'main', 190 + i * 2, 1)!;
        g.hp = 10;
      }
      // Goblin was in knownEnemies so encountered still only has boss_warlord
      expect(encountered).toEqual(['boss_warlord']);

      const goldBefore = engine.getSnapshot().gold;
      expect(engine.castHeroUltimate({ x: boss.x, y: boss.y })).toBe(true);
      expect(streakEvents.length).toBe(1);
      expect(streakEvents[0].count).toBe(10);
      expect(streakEvents[0].bonusGold).toBe(10);
      expect(engine.getSnapshot().gold).toBeGreaterThan(goldBefore + 10);
      expect(engine.getSnapshot().killStreak).toBe(10);

      const stats = engine.getAchievementStats();
      expect(stats.maxKillStreak).toBe(10);
      expect(stats.bossKilled).toBe(true);
      expect(stats.discoveredEnemies).toEqual(['boss_warlord']);

      // After 3.6s without kills, killStreak resets to 0 (maxKillStreak stays 10)
      engine.step(3.6);
      expect(engine.getSnapshot().killStreak).toBe(0);
      expect(engine.getSnapshot().activeBoss).toBeNull();
      expect(engine.getAchievementStats().maxKillStreak).toBe(10);
    });
  });

  describe('8 Tower Archetypes, 4-Tower Loadout & 10 Signature Regional Enemies', () => {
    it('enforces custom 4-tower loadout (builds selected frost/tesla/alchemist/sun, blocks unselected archer)', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'lyra',
        unlockedTechNodes: [],
        selectedTowers: ['frost', 'tesla', 'alchemist', 'sun'],
        remoteConfig: { goldMultiplier: 10 },
      });

      const snap = engine.getSnapshot();
      expect(snap.selectedTowers).toEqual(['frost', 'tesla', 'alchemist', 'sun']);
      expect(snap.allowedTowers).toEqual(['frost', 'tesla', 'alchemist', 'sun']);

      // Unselected tower archer is blocked
      expect(engine.buildTower(MAPS.map_01.buildSlots[0].id, 'archer')).toBe(false);
      expect(engine.buildTower(MAPS.map_01.buildSlots[0].id, 'mage')).toBe(false);

      // Selected 4 new archetypes build cleanly
      expect(engine.buildTower(MAPS.map_01.buildSlots[0].id, 'frost')).toBe(true);
      expect(engine.buildTower(MAPS.map_01.buildSlots[1].id, 'tesla')).toBe(true);
      expect(engine.buildTower(MAPS.map_01.buildSlots[2].id, 'alchemist')).toBe(true);
      expect(engine.buildTower(MAPS.map_01.buildSlots[3].id, 'sun')).toBe(true);
      expect(engine.getRenderState().towers.map((t) => t.towerId)).toEqual([
        'frost_1',
        'tesla_1',
        'alchemist_1',
        'sun_1',
      ]);
    });

    it('executes Frost slow/shatter, Tesla chain/superconduct, Alchemist poison splash, and Sun true damage + gold tithe', () => {
      // 1. Frost Spire slows + Rime Lancer (frost_4b) triggers Shatter
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          selectedTowers: ['frost', 'tesla', 'alchemist', 'sun'],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'frost');
        const frostId = engine.getRenderState().towers[0].instanceId;
        engine.upgradeTower(frostId, 'frost_2');
        engine.upgradeTower(frostId, 'frost_3');
        engine.upgradeTower(frostId, 'frost_4b');

        const e1 = spawnEnemy(ctx, 'frost_yeti', 'main', 165, 1)!;
        e1.slowFactor = 0.3;
        e1.slowRemaining = 3.0;
        engine.step(0.35);
        expect(e1.hp).toBeLessThan(e1.maxHp);
        expect(synergies).toContain('shatter');
      }

      // 2. Storm Conduit (tesla_1..4a) chains lightning & triggers Superconduct on poisoned/chilled targets
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          selectedTowers: ['frost', 'tesla', 'alchemist', 'sun'],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';
        const synergies: string[] = [];
        engine.subscribe((e) => {
          if (e.type === 'SYNERGY_TRIGGERED') synergies.push(e.synergy);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'tesla');
        const e1 = spawnEnemy(ctx, 'void_drake', 'main', 165, 1)!;
        const e2 = spawnEnemy(ctx, 'ice_banshee', 'main', 195, 1)!;
        e1.slowFactor = 0.3;
        e1.slowRemaining = 3.0;

        engine.step(0.05);
        expect(e1.hp).toBeLessThan(e1.maxHp);
        expect(e2.hp).toBeLessThan(e2.maxHp);
        expect(e1.shredAmount).toBeCloseTo(0.4);
        expect(synergies).toContain('superconduct');
      }

      // 3. Plague Alchemist (alchemist_1 -> alchemist_4b) fires acid_flask splash + poison + wildfire burn
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          selectedTowers: ['frost', 'tesla', 'alchemist', 'sun'],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'alchemist');
        const e1 = spawnEnemy(ctx, 'ember_brute', 'main', 160, 1)!;
        const e2 = spawnEnemy(ctx, 'ember_brute', 'main', 180, 1)!;

        engine.step(0.05);
        expect(engine.getRenderState().projectiles.some((p) => p.kind === 'acid_flask')).toBe(true);
        engine.step(0.45);
        expect(e1.poisonDps).toBe(8);
        expect(e2.poisonDps).toBe(8);
      }

      // 4. Sun Sanctum (sun_1 -> sun_4b) deals True Damage bypassing ember_brute's 58% armor & 42% MR, triggers Inferno, and sun_4b awards +4g on kill
      {
        const engine = new GameEngine({
          mapId: 'map_01',
          heroId: 'lyra',
          unlockedTechNodes: [],
          selectedTowers: ['frost', 'tesla', 'alchemist', 'sun'],
          remoteConfig: { goldMultiplier: 10 },
          rng: fixedRng(0.99),
        });
        const ctx = getCtx(engine);
        ctx.phase = 'wave_active';

        const damages: Array<{ amount: number; damageType: string }> = [];
        const synergies: string[] = [];
        const killGolds: number[] = [];
        engine.subscribe((ev) => {
          if (ev.type === 'DAMAGE_DEALT') damages.push({ amount: ev.amount, damageType: ev.damageType });
          if (ev.type === 'SYNERGY_TRIGGERED') synergies.push(ev.synergy);
          if (ev.type === 'ENEMY_KILLED') killGolds.push(ev.goldReward);
        });

        engine.buildTower(MAPS.map_01.buildSlots[0].id, 'sun');
        const sunId = engine.getRenderState().towers[0].instanceId;

        const brute = spawnEnemy(ctx, 'ember_brute', 'main', 165, 1)!;
        brute.burnDps = 20;
        brute.burnRemaining = 3.0;

        engine.step(0.05);
        expect(engine.getRenderState().projectiles.some((p) => p.kind === 'sun_beam')).toBe(true);
        engine.step(0.25);

        // sun_1 deals exact 15 true damage bypassing 58% armor & 42% MR, plus triggers Inferno!
        expect(damages.some((d) => d.damageType === 'true' && d.amount === TOWERS.sun_1.damage)).toBe(true);
        expect(synergies).toContain('inferno');

        // Upgrade to sun_4b (Templar Belltower) and verify +4g tithe on kill
        engine.upgradeTower(sunId, 'sun_2');
        engine.upgradeTower(sunId, 'sun_3');
        engine.upgradeTower(sunId, 'sun_4b');
        brute.dead = true;
        const weak = spawnEnemy(ctx, 'goblin_sapper', 'main', 165, 1)!;
        weak.hp = 10;
        engine.step(0.5);
        expect(killGolds[killGolds.length - 1]).toBe(ENEMIES.goblin_sapper.goldReward * 10 + 4);
      }
    });

    it('simulates new regional enemy traits & abilities (forest_troll heal, obsidian_knight war_cry, ice_banshee flying/unblockable, void_drake)', () => {
      const engine = new GameEngine({
        mapId: 'map_01',
        heroId: 'sir_roland',
        unlockedTechNodes: [],
      });
      const ctx = getCtx(engine);
      ctx.phase = 'wave_active';

      // forest_troll heals injured ally
      const sapper = spawnEnemy(ctx, 'goblin_sapper', 'main', 155, 1)!;
      sapper.hp = 20;
      const troll = spawnEnemy(ctx, 'forest_troll', 'main', 160, 1)!;
      troll.abilityTimer = 0.05;

      // obsidian_knight triggers war_cry_haste
      const knight = spawnEnemy(ctx, 'obsidian_knight', 'main', 320, 1)!;
      knight.abilityTimer = 0.05;

      // ice_banshee is flying & unblockable, void_drake is flying with 3 livesCost
      const banshee = spawnEnemy(ctx, 'ice_banshee', 'main', 420, 1)!;
      const drake = spawnEnemy(ctx, 'void_drake', 'main', 460, 1)!;
      expect(banshee.isFlying).toBe(true);
      expect(banshee.isUnblockable).toBe(true);
      expect(drake.isFlying).toBe(true);
      expect(drake.livesCost).toBe(3);

      engine.step(0.15);
      expect(sapper.hp).toBeGreaterThan(20);
      expect(knight.hasteMultiplier).toBeGreaterThan(1);
    });
  });
});
