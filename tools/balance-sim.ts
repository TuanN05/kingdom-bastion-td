import {
  CAMPAIGN_MAPS,
  ENEMIES,
  TOWER_LIST,
  getTowerTotalInvestedCost,
} from '../packages/shared/src/index.js';

function analyzeTowers(): void {
  console.log('=== TOWER EFFICIENCY SUMMARY ===');
  console.log(
    'ID'.padEnd(15) +
      'Name'.padEnd(20) +
      'TotalCost'.padStart(10) +
      'BaseDPS'.padStart(10) +
      'DPS/100g'.padStart(10) +
      'Range'.padStart(8) +
      'Air'.padStart(6),
  );

  for (const t of TOWER_LIST) {
    const totalCost = getTowerTotalInvestedCost(t.id);
    const dps = t.garrison
      ? (t.garrison.unitCount * t.garrison.unitDamage) / t.garrison.unitAttackCooldown
      : t.damage * t.attackRate;
    const eff = totalCost > 0 ? (dps / totalCost) * 100 : 0;

    console.log(
      t.id.padEnd(15) +
        t.name.padEnd(20) +
        String(totalCost).padStart(10) +
        dps.toFixed(1).padStart(10) +
        eff.toFixed(1).padStart(10) +
        String(t.range).padStart(8) +
        (t.canHitAir ? 'YES' : 'no').padStart(6),
    );
  }
}

function analyzeCampaignEconomy(): void {
  console.log('\n=== CAMPAIGN MAP ECONOMY & THREAT CURVE ===');
  for (const map of CAMPAIGN_MAPS) {
    let totalHp = 0;
    let totalGold = map.startingGold;
    let totalEnemies = 0;

    for (const wave of map.waves) {
      totalGold += Math.round(wave.earlyCallBonus * 0.5);
      for (const group of wave.groups) {
        const enemy = ENEMIES[group.enemyId];
        totalEnemies += group.count;
        totalHp += enemy.maxHp * group.count;
        totalGold += enemy.goldReward * group.count;
      }
    }

    const tier4Equivalents = (totalGold / 650).toFixed(1);
    console.log(
      `${map.id.padEnd(8)} ${map.name.padEnd(17)} | waves=${String(map.waves.length).padStart(2)} | enemies=${String(totalEnemies).padStart(3)} | totalHP=${String(totalHp).padStart(6)} | estGold=${String(totalGold).padStart(5)} (~${tier4Equivalents}x T4 towers)`,
    );
  }
}

analyzeTowers();
analyzeCampaignEconomy();
