import type { Vec2 } from '../types/map.js';

export const DEFAULT_PATH_CORNER_RADIUS = 42;
export const DEFAULT_PATH_CORNER_CLAMP_RATIO = 0.42;
export const DEFAULT_PATH_SEGMENTS_PER_CORNER = 8;

export interface SmoothPathMetadata {
  /** Sampled polyline points along the smoothed curve */
  points: Vec2[];
  /** Total arc length in logical pixels */
  totalLength: number;
  /** Length of each consecutive segment i -> i+1 */
  segmentLengths: number[];
  /** Cumulative distance at each sampled point (length === points.length, starts at 0) */
  cumulativeLengths: number[];
  /** Maximum interior turning angle (in degrees) across consecutive segments */
  maxTurnAngleDeg: number;
}

/**
 * Generates an organically curved path from raw polyline waypoints using
 * **clamped quadratic Bezier corner-rounding** at every interior waypoint.
 *
 * Exact cross-language formula (replicated by `tools/build-painted-maps.py`):
 * For each interior waypoint `P = waypoints[i]` (`0 < i < n - 1`), with
 * `P_prev = waypoints[i - 1]` and `P_next = waypoints[i + 1]`:
 *   1. `dPrev = P_prev - P`, `lenPrev = hypot(dPrev.x, dPrev.y)`
 *   2. `dNext = P_next - P`, `lenNext = hypot(dNext.x, dNext.y)`
 *   3. `r = min(cornerRadius, 0.42 * min(lenPrev, lenNext))`
 *      (default `cornerRadius = 42`, clamp ratio `0.42`, `segmentsPerCorner = 8`)
 *   4. Entry point `A = P + (dPrev / lenPrev) * r`
 *      Exit  point `B = P + (dNext / lenNext) * r`
 *   5. Quadratic Bezier samples for `k = 0..segmentsPerCorner`, `t = k / segmentsPerCorner`:
 *      `Q(t) = (1 - t)^2 * A + 2 * (1 - t) * t * P + t^2 * B`
 *
 * Guarantees:
 * - Exact start (`waypoints[0]`) and end (`waypoints[n - 1]`) preservation.
 * - Zero overshoot outside the convex hull of adjacent segments (safe around build slots).
 * - Smooth C1-continuous transitions between straight segments and rounded bends.
 */
export function sampleSmoothPath(
  waypoints: ReadonlyArray<Vec2>,
  cornerRadius = DEFAULT_PATH_CORNER_RADIUS,
  segmentsPerCorner = DEFAULT_PATH_SEGMENTS_PER_CORNER,
): Vec2[] {
  if (waypoints.length === 0) return [];
  if (waypoints.length <= 2 || cornerRadius <= 0 || segmentsPerCorner <= 0) {
    return waypoints.map((wp) => ({ x: wp.x, y: wp.y }));
  }

  const steps = Math.max(1, Math.floor(segmentsPerCorner));
  const result: Vec2[] = [{ x: waypoints[0].x, y: waypoints[0].y }];

  const pushIfDistinct = (pt: Vec2): void => {
    const last = result[result.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) > 1e-4) {
      result.push(pt);
    }
  };

  for (let i = 1; i < waypoints.length - 1; i++) {
    const prev = waypoints[i - 1];
    const curr = waypoints[i];
    const next = waypoints[i + 1];

    const dxPrev = prev.x - curr.x;
    const dyPrev = prev.y - curr.y;
    const lenPrev = Math.hypot(dxPrev, dyPrev);

    const dxNext = next.x - curr.x;
    const dyNext = next.y - curr.y;
    const lenNext = Math.hypot(dxNext, dyNext);

    if (lenPrev < 1e-6 || lenNext < 1e-6) {
      pushIfDistinct({ x: curr.x, y: curr.y });
      continue;
    }

    const uxPrev = dxPrev / lenPrev;
    const uyPrev = dyPrev / lenPrev;
    const uxNext = dxNext / lenNext;
    const uyNext = dyNext / lenNext;

    // If segments are nearly collinear (180 deg straight line), skip rounding
    const cross = Math.abs(uxPrev * uyNext - uyPrev * uxNext);
    const dot = uxPrev * uxNext + uyPrev * uyNext;
    if (cross < 1e-4 && dot < 0) {
      pushIfDistinct({ x: curr.x, y: curr.y });
      continue;
    }

    const r = Math.min(cornerRadius, DEFAULT_PATH_CORNER_CLAMP_RATIO * Math.min(lenPrev, lenNext));
    const ax = curr.x + uxPrev * r;
    const ay = curr.y + uyPrev * r;
    const bx = curr.x + uxNext * r;
    const by = curr.y + uyNext * r;

    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const omt = 1 - t;
      const x = omt * omt * ax + 2 * omt * t * curr.x + t * t * bx;
      const y = omt * omt * ay + 2 * omt * t * curr.y + t * t * by;
      pushIfDistinct({ x, y });
    }
  }

  const end = waypoints[waypoints.length - 1];
  const last = result[result.length - 1];
  if (Math.hypot(end.x - last.x, end.y - last.y) > 1e-4) {
    result.push({ x: end.x, y: end.y });
  } else {
    result[result.length - 1] = { x: end.x, y: end.y };
  }

  return result;
}

/**
 * Computes smoothed path samples together with arc-length metadata and max turning angle.
 */
export function getSmoothPathMetadata(
  waypoints: ReadonlyArray<Vec2>,
  cornerRadius = DEFAULT_PATH_CORNER_RADIUS,
  segmentsPerCorner = DEFAULT_PATH_SEGMENTS_PER_CORNER,
): SmoothPathMetadata {
  const points = sampleSmoothPath(waypoints, cornerRadius, segmentsPerCorner);
  const segmentLengths: number[] = [];
  const cumulativeLengths: number[] = points.length > 0 ? [0] : [];

  let totalLength = 0;
  for (let i = 1; i < points.length; i++) {
    const segLen = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segmentLengths.push(segLen);
    totalLength += segLen;
    cumulativeLengths.push(totalLength);
  }

  let maxTurnAngleDeg = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const ax = points[i].x - points[i - 1].x;
    const ay = points[i].y - points[i - 1].y;
    const bx = points[i + 1].x - points[i].x;
    const by = points[i + 1].y - points[i].y;
    const lenA = Math.hypot(ax, ay);
    const lenB = Math.hypot(bx, by);
    if (lenA < 1e-6 || lenB < 1e-6) continue;
    const cosTheta = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (lenA * lenB)));
    const angleDeg = (Math.acos(cosTheta) * 180) / Math.PI;
    if (angleDeg > maxTurnAngleDeg) {
      maxTurnAngleDeg = angleDeg;
    }
  }

  return {
    points,
    totalLength,
    segmentLengths,
    cumulativeLengths,
    maxTurnAngleDeg,
  };
}

/**
 * Computes minimum Euclidean distance from a point to any segment of a polyline.
 */
export function pointToPolylineDistance(point: Vec2, polyline: ReadonlyArray<Vec2>): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) {
    return Math.hypot(point.x - polyline[0].x, point.y - polyline[0].y);
  }

  let minDist = Infinity;
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let d: number;
    if (lenSq === 0) {
      d = Math.hypot(point.x - a.x, point.y - a.y);
    } else {
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq));
      d = Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
    }
    if (d < minDist) minDist = d;
  }
  return minDist;
}
