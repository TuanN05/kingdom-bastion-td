import {
  ENEMIES,
  HUD_BOTTOM_SAFE_MARGIN,
  HUD_TOP_SAFE_MARGIN,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_LIST,
  generateEndlessWave,
  type MapDefinition,
  type Vec2,
} from '../packages/shared/src/index.js';

const MIN_SLOT_SPACING = 72;
const MIN_ROAD_CLEARANCE = 44;
const MAX_ROAD_DISTANCE = 170;
const MIN_BUILD_SLOTS = 8;
const MAX_BUILD_SLOTS = 12;

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function minDistanceToPaths(p: Vec2, map: MapDefinition): number {
  let minDist = Infinity;
  for (const path of map.paths) {
    for (let i = 0; i < path.waypoints.length - 1; i++) {
      const d = pointToSegmentDistance(p, path.waypoints[i], path.waypoints[i + 1]);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

export function validateMap(map: MapDefinition): string[] {
  const errors: string[] = [];
  const safeMinY = HUD_TOP_SAFE_MARGIN;
  const safeMaxY = LOGICAL_HEIGHT - HUD_BOTTOM_SAFE_MARGIN;

  if (map.width !== LOGICAL_WIDTH || map.height !== LOGICAL_HEIGHT) {
    errors.push(`Map ${map.id} must be ${LOGICAL_WIDTH}x${LOGICAL_HEIGHT}, got ${map.width}x${map.height}`);
  }

  // Validate paths
  if (map.paths.length === 0) {
    errors.push(`Map ${map.id} has no paths`);
  }
  const pathIds = new Set<string>();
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

    const roadDist = minDistanceToPaths(slot, map);
    if (roadDist < MIN_ROAD_CLEARANCE) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) collides with road (dist=${roadDist.toFixed(1)}px < ${MIN_ROAD_CLEARANCE}px)`,
      );
    }
    if (roadDist > MAX_ROAD_DISTANCE) {
      errors.push(
        `Map ${map.id} slot "${slot.id}" (${slot.x}, ${slot.y}) is too far from any road (dist=${roadDist.toFixed(1)}px > ${MAX_ROAD_DISTANCE}px)`,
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

  return errors;
}

function main(): void {
  let totalErrors = 0;

  for (const map of MAP_LIST) {
    const errs = validateMap(map);
    const minSlotDist = Math.min(
      ...map.buildSlots.flatMap((s, i) =>
        map.buildSlots.slice(i + 1).map((o) => dist(s, o)),
      ),
    );
    const roadDists = map.buildSlots.map((s) => minDistanceToPaths(s, map));
    const minRoad = Math.min(...roadDists);
    const maxRoad = Math.max(...roadDists);

    if (errs.length === 0) {
      console.log(
        `[PASS] ${map.id.padEnd(8)} | ${map.name.padEnd(17)} | paths=${map.paths.length} | slots=${String(map.buildSlots.length).padStart(2)} | waves=${String(map.waves.length).padStart(2)}${map.isEndless ? '+' : ' '} | slotSpacing>=${minSlotDist.toFixed(0)}px | roadDist=${minRoad.toFixed(0)}..${maxRoad.toFixed(0)}px`,
      );
    } else {
      console.error(`[FAIL] ${map.id} (${map.name}):`);
      for (const e of errs) {
        console.error(`  - ${e}`);
      }
      totalErrors += errs.length;
    }
  }

  if (totalErrors > 0) {
    console.error(`\nMap validation failed with ${totalErrors} error(s).`);
    process.exit(1);
  }
  console.log(`\nAll ${MAP_LIST.length} maps validated successfully.`);
}

main();
