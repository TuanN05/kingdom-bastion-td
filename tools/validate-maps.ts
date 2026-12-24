import {
  ENEMIES,
  HUD_BOTTOM_SAFE_MARGIN,
  HUD_TOP_SAFE_MARGIN,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_LIST,
  MAPS,
  REGIONS,
  generateEndlessWave,
  getModeWaves,
  getSmoothPathMetadata,
  pointToPolylineDistance,
  type MapDefinition,
  type Vec2,
} from '../packages/shared/src/index.js';

const MIN_SLOT_SPACING = 72;
const MIN_LANDMARK_SLOT_CLEARANCE = 52;
const MIN_ROAD_CLEARANCE = 65;
const MIN_SMOOTH_ROAD_CLEARANCE = 65;
const MAX_ROAD_DISTANCE = 170;
const MIN_BUILD_SLOTS = 8;
const MAX_BUILD_SLOTS = 12;

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function minDistanceToRawPaths(p: Vec2, map: MapDefinition): number {
  let minDist = Infinity;
  for (const path of map.paths) {
    const d = pointToPolylineDistance(p, path.waypoints);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function minDistanceToSmoothedPaths(p: Vec2, smoothedPaths: ReadonlyArray<ReadonlyArray<Vec2>>): number {
  let minDist = Infinity;
  for (const poly of smoothedPaths) {
    const d = pointToPolylineDistance(p, poly);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function validateMap(map: MapDefinition): {
  errors: string[];
  minRawRoadDist: number;
  minSmoothRoadDist: number;
  maxRoadDist: number;
  maxSmoothTurnDeg: number;
} {
  const errors: string[] = [];
  const safeMinY = HUD_TOP_SAFE_MARGIN;
  const safeMaxY = LOGICAL_HEIGHT - HUD_BOTTOM_SAFE_MARGIN;

  if (map.width !== LOGICAL_WIDTH || map.height !== LOGICAL_HEIGHT) {
    errors.push(`Map ${map.id} must be ${LOGICAL_WIDTH}x${LOGICAL_HEIGHT}, got ${map.width}x${map.height}`);
  }

  const region = REGIONS[map.regionId];
  if (!region) {
    errors.push(`Map ${map.id} references unknown regionId "${map.regionId}"`);
  } else if (!region.mapIds.includes(map.id)) {
    errors.push(`Map ${map.id} is not listed in REGIONS["${map.regionId}"].mapIds`);
  }
  if (map.unlockAfter !== null && !MAPS[map.unlockAfter]) {
    errors.push(`Map ${map.id} references unknown unlockAfter "${map.unlockAfter}"`);
  }
  if (map.regionPos.x < 5 || map.regionPos.x > 95 || map.regionPos.y < 10 || map.regionPos.y > 90) {
    errors.push(`Map ${map.id} regionPos (${map.regionPos.x}, ${map.regionPos.y}) out of expected 0..100 pin bounds`);
  }

  // Validate paths & build smoothed metadata
  if (map.paths.length === 0) {
    errors.push(`Map ${map.id} has no paths`);
  }
  const pathIds = new Set<string>();
  const smoothedPaths: Vec2[][] = [];
  let maxSmoothTurnDeg = 0;

  for (const path of map.paths) {
    if (pathIds.has(path.id)) {
      errors.push(`Map ${map.id} has duplicate pathId "${path.id}"`);
    }
    pathIds.add(path.id);

    if (path.waypoints.length < 2) {
      errors.push(`Map ${map.id} path "${path.id}" has fewer than 2 waypoints`);
    }

    for (let i = 0; i < path.waypoints.length; i++) {
      const wp = path.waypoints[i];
      if (wp.x < 0 || wp.x > LOGICAL_WIDTH || wp.y < safeMinY || wp.y > safeMaxY) {
        errors.push(
          `Map ${map.id} path "${path.id}" waypoint[${i}] (${wp.x}, ${wp.y}) out of safe HUD bounds [0..${LOGICAL_WIDTH}] x [${safeMinY}..${safeMaxY}]`,
        );
      }
      if (i > 0 && dist(path.waypoints[i - 1], wp) < 1) {
        errors.push(`Map ${map.id} path "${path.id}" has zero-length segment at waypoint[${i}]`);
      }
    }

    const meta = getSmoothPathMetadata(path.waypoints);
    smoothedPaths.push(meta.points);
    if (meta.maxTurnAngleDeg > maxSmoothTurnDeg) {
      maxSmoothTurnDeg = meta.maxTurnAngleDeg;
    }

    // Verify all smoothed points remain inside safe HUD bounds too
    for (let i = 0; i < meta.points.length; i++) {
      const sp = meta.points[i];
      if (sp.x < -0.01 || sp.x > LOGICAL_WIDTH + 0.01 || sp.y < safeMinY - 0.01 || sp.y > safeMaxY + 0.01) {
        errors.push(
          `Map ${map.id} smoothed path "${path.id}" point[${i}] (${sp.x.toFixed(1)}, ${sp.y.toFixed(1)}) out of safe HUD bounds`,
        );
        break;
      }
    }
  }

  // Validate heroSpawn
  if (
    map.heroSpawn.x < 24 ||
    map.heroSpawn.x > LOGICAL_WIDTH - 24 ||
    map.heroSpawn.y < safeMinY ||
    map.heroSpawn.y > safeMaxY
  ) {
    errors.push(`Map ${map.id} heroSpawn (${map.heroSpawn.x}, ${map.heroSpawn.y}) out of safe bounds`);
  }

  // Validate build slots
  if (map.buildSlots.length < MIN_BUILD_SLOTS || map.buildSlots.length > MAX_BUILD_SLOTS) {
    errors.push(
      `Map ${map.id} must have ${MIN_BUILD_SLOTS}-${MAX_BUILD_SLOTS} build slots, got ${map.buildSlots.length}`,
    );
  }

  const slotIds = new Set<string>();
  let minRawRoadDist = Infinity;
  let minSmoothRoadDist = Infinity;
  let maxRoadDist = 0;

  for (let i = 0; i < map.buildSlots.length; i++) {
    const slot = map.buildSlots[i];
    if (slotIds.has(slot.id)) {
      errors.push(`Map ${map.id} has duplicate buildSlot id "${slot.id}"`);
    }
    slotIds.add(slot.id);

    if (slot.x < 40 || slot.x > LOGICAL_WIDTH - 40 || slot.y < safeMinY || slot.y > safeMaxY) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) out of safe bounds [40..${LOGICAL_WIDTH - 40}] x [${safeMinY}..${safeMaxY}]`,
      );
    }

    const rawRoadDist = minDistanceToRawPaths(slot, map);
    const smoothRoadDist = minDistanceToSmoothedPaths(slot, smoothedPaths);
    minRawRoadDist = Math.min(minRawRoadDist, rawRoadDist);
    minSmoothRoadDist = Math.min(minSmoothRoadDist, smoothRoadDist);
    maxRoadDist = Math.max(maxRoadDist, rawRoadDist);

    if (rawRoadDist < MIN_ROAD_CLEARANCE) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) collides with raw road (dist=${rawRoadDist.toFixed(1)}px < ${MIN_ROAD_CLEARANCE}px)`,
      );
    }
    if (smoothRoadDist < MIN_SMOOTH_ROAD_CLEARANCE) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) collides with smoothed road (dist=${smoothRoadDist.toFixed(1)}px < ${MIN_SMOOTH_ROAD_CLEARANCE}px)`,
      );
    }
    if (rawRoadDist > MAX_ROAD_DISTANCE) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) is too far from any road (dist=${rawRoadDist.toFixed(1)}px > ${MAX_ROAD_DISTANCE}px)`,
      );
    }

    for (let j = i + 1; j < map.buildSlots.length; j++) {
      const other = map.buildSlots[j];
      const slotDist = dist(slot, other);
      if (slotDist < MIN_SLOT_SPACING) {
        errors.push(
          `Map ${map.id} slots "${slot.id}" and "${other.id}" overlap (dist=${slotDist.toFixed(1)}px < ${MIN_SLOT_SPACING}px)`,
        );
      }
    }
  }

  // Validate optional interactive map landmark
  if (map.landmark) {
    const lm = map.landmark;
    if (lm.x < 40 || lm.x > LOGICAL_WIDTH - 40 || lm.y < safeMinY || lm.y > safeMaxY) {
      errors.push(
        `Map ${map.id} landmark "${lm.id}" (${lm.x}, ${lm.y}) out of safe HUD bounds`,
      );
    }
    if (
      lm.targetPos.x < 0 ||
      lm.targetPos.x > LOGICAL_WIDTH ||
      lm.targetPos.y < safeMinY ||
      lm.targetPos.y > safeMaxY
    ) {
      errors.push(
        `Map ${map.id} landmark "${lm.id}" targetPos (${lm.targetPos.x}, ${lm.targetPos.y}) out of safe HUD bounds`,
      );
    }
    if (lm.radius <= 0 || lm.cooldown <= 0 || lm.duration <= 0 || lm.cost < 0) {
      errors.push(`Map ${map.id} landmark "${lm.id}" has invalid radius/cooldown/duration/cost`);
    }
    for (const slot of map.buildSlots) {
      const lmDist = dist({ x: lm.x, y: lm.y }, slot);
      if (lmDist < MIN_LANDMARK_SLOT_CLEARANCE) {
        errors.push(
          `Map ${map.id} landmark "${lm.id}" overlaps build slot "${slot.id}" (dist=${lmDist.toFixed(1)}px < ${MIN_LANDMARK_SLOT_CLEARANCE}px)`,
        );
      }
    }
  }

  // Validate Heroic & Iron challenge mode generation for campaign maps
  if (!map.isEndless) {
    const heroic = getModeWaves(map, 'heroic');
    if (heroic.waves.length !== 6 || heroic.startingLives !== 1) {
      errors.push(`Map ${map.id} Heroic mode failed sanity check (waves=${heroic.waves.length}, lives=${heroic.startingLives})`);
    }
    const iron = getModeWaves(map, 'iron');
    if (iron.waves.length !== 1 || iron.startingLives !== 1 || iron.allowedTowers.length < 1) {
      errors.push(`Map ${map.id} Iron mode failed sanity check (waves=${iron.waves.length}, lives=${iron.startingLives})`);
    }
  }

  // Validate waves
  if (map.waves.length === 0) {
    errors.push(`Map ${map.id} has no waves`);
  }

  map.waves.forEach((wave, idx) => {
    if (wave.waveNumber !== idx + 1) {
      errors.push(`Map ${map.id} wave[${idx}] has non-sequential waveNumber ${wave.waveNumber}`);
    }
    if (wave.groups.length === 0) {
      errors.push(`Map ${map.id} wave ${wave.waveNumber} has no groups`);
    }
    for (const group of wave.groups) {
      if (!ENEMIES[group.enemyId]) {
        errors.push(`Map ${map.id} wave ${wave.waveNumber} references unknown enemyId "${group.enemyId}"`);
      }
      if (!pathIds.has(group.pathId)) {
        errors.push(`Map ${map.id} wave ${wave.waveNumber} references unknown pathId "${group.pathId}"`);
      }
      if (group.count <= 0) {
        errors.push(`Map ${map.id} wave ${wave.waveNumber} has non-positive enemy count`);
      }
      if (group.interval <= 0) {
        errors.push(`Map ${map.id} wave ${wave.waveNumber} has non-positive interval`);
      }
      if (group.delay < 0) {
        errors.push(`Map ${map.id} wave ${wave.waveNumber} has negative delay`);
      }
    }
  });

  if (map.isEndless) {
    for (let w = 1; w <= 25; w++) {
      const genWave = generateEndlessWave(w);
      if (genWave.waveNumber !== w || genWave.groups.length === 0) {
        errors.push(`Endless generator failed at wave ${w}`);
      }
      for (const group of genWave.groups) {
        if (!ENEMIES[group.enemyId]) {
          errors.push(`Endless wave ${w} references unknown enemyId "${group.enemyId}"`);
        }
        if (!pathIds.has(group.pathId)) {
          errors.push(`Endless wave ${w} references unknown pathId "${group.pathId}"`);
        }
      }
    }
  }

  return {
    errors,
    minRawRoadDist,
    minSmoothRoadDist,
    maxRoadDist,
    maxSmoothTurnDeg,
  };
}

function main(): void {
  let totalErrors = 0;

  for (const map of MAP_LIST) {
    const res = validateMap(map);
    const minSlotDist = Math.min(
      ...map.buildSlots.flatMap((s, i) =>
        map.buildSlots.slice(i + 1).map((o) => dist(s, o)),
      ),
    );

    if (res.errors.length === 0) {
      console.log(
        `[PASS] ${map.id.padEnd(9)} (${map.stageCode.padEnd(3)}) | ${map.name.padEnd(23)} | paths=${map.paths.length} | slots=${String(map.buildSlots.length).padStart(2)} | waves=${String(map.waves.length).padStart(2)}${map.isEndless ? '+' : ' '} | slotSpacing>=${minSlotDist.toFixed(0)}px | rawDist>=${res.minRawRoadDist.toFixed(0)}px | smoothDist>=${res.minSmoothRoadDist.toFixed(0)}px | maxTurn=${res.maxSmoothTurnDeg.toFixed(1)}deg`,
      );
    } else {
      console.error(`[FAIL] ${map.id} (${map.name}):`);
      for (const e of res.errors) {
        console.error(`  - ${e}`);
      }
      totalErrors += res.errors.length;
    }
  }

  if (totalErrors > 0) {
    console.error(`\nMap validation failed with ${totalErrors} error(s).`);
    process.exit(1);
  }
  console.log(`\nAll ${MAP_LIST.length} maps validated successfully (raw & smoothed paths).`);
}

main();
