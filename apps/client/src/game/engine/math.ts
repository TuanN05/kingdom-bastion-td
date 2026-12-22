import { sampleSmoothPath } from '@kingdom-bastion/shared';
import type { PathDefinition, Vec2 } from '@kingdom-bastion/shared';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export interface CompiledPath {
  id: string;
  waypoints: Vec2[];
  segmentLengths: number[];
  cumulativeLengths: number[];
  totalLength: number;
}

export function compilePath(path: PathDefinition): CompiledPath {
  const waypoints = sampleSmoothPath(path.waypoints);
  const segmentLengths: number[] = [];
  const cumulativeLengths: number[] = [0];
  let total = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const segLen = distance(
      waypoints[i].x,
      waypoints[i].y,
      waypoints[i + 1].x,
      waypoints[i + 1].y,
    );
    segmentLengths.push(segLen);
    total += segLen;
    cumulativeLengths.push(total);
  }

  return {
    id: path.id,
    waypoints,
    segmentLengths,
    cumulativeLengths,
    totalLength: Math.max(1, total),
  };
}

export function samplePathAtDistance(
  path: CompiledPath,
  dist: number,
): { x: number; y: number; dirX: number; dirY: number; progress: number } {
  const clampedDist = clamp(dist, 0, path.totalLength);
  const wps = path.waypoints;
  if (wps.length === 0) {
    return { x: 0, y: 0, dirX: 1, dirY: 0, progress: 0 };
  }
  if (wps.length === 1) {
    return { x: wps[0].x, y: wps[0].y, dirX: 1, dirY: 0, progress: 1 };
  }

  for (let i = 0; i < path.segmentLengths.length; i++) {
    const segStart = path.cumulativeLengths[i];
    const segEnd = path.cumulativeLengths[i + 1];
    if (clampedDist <= segEnd || i === path.segmentLengths.length - 1) {
      const segLen = path.segmentLengths[i];
      const t = segLen > 0 ? clamp((clampedDist - segStart) / segLen, 0, 1) : 1;
      const a = wps[i];
      const b = wps[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const invLen = segLen > 0 ? 1 / segLen : 0;
      return {
        x: a.x + dx * t,
        y: a.y + dy * t,
        dirX: dx * invLen,
        dirY: dy * invLen,
        progress: clamp(clampedDist / path.totalLength, 0, 1),
      };
    }
  }

  const last = wps[wps.length - 1];
  return { x: last.x, y: last.y, dirX: 1, dirY: 0, progress: 1 };
}

export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): Vec2 {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-6) {
    return { x: ax, y: ay };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
  return { x: ax + abx * t, y: ay + aby * t };
}

export function closestPointOnPaths(
  px: number,
  py: number,
  paths: readonly CompiledPath[],
): Vec2 {
  let bestPoint: Vec2 = { x: px, y: py };
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const path of paths) {
    for (let i = 0; i < path.waypoints.length - 1; i++) {
      const a = path.waypoints[i];
      const b = path.waypoints[i + 1];
      const candidate = closestPointOnSegment(px, py, a.x, a.y, b.x, b.y);
      const dSq = distanceSq(px, py, candidate.x, candidate.y);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPoint = candidate;
      }
    }
  }

  return bestPoint;
}
