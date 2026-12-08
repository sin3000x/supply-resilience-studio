import type { Coordinates } from '../types'

export interface MercatorRing {
  points: Coordinates[]
  minMx: number
  maxMx: number
  minMy: number
  maxMy: number
}

// Screen y increases downward, so the left normal of [dx, dy] is [dy, -dx].
export function offsetPolyline(points: Coordinates[], px: number): Coordinates[] {
  const outgoing: Coordinates[] = [];
  let next: Coordinates = [0, 0];
  for (let i = points.length - 1; i >= 0; i--) {
    if (i + 1 < points.length) {
      const dx = points[i + 1][0] - points[i][0];
      const dy = points[i + 1][1] - points[i][1];
      const length = Math.hypot(dx, dy);
      if (length) next = [dy / length, -dx / length];
    }
    outgoing[i] = next;
  }

  let incoming: Coordinates = [0, 0];
  return points.map(([x, y], i) => {
    if (i > 0 && (x !== points[i - 1][0] || y !== points[i - 1][1])) {
      incoming = outgoing[i - 1];
    }
    const [nx, ny] = outgoing[i];
    const sumX = incoming[0] + nx;
    const sumY = incoming[1] + ny;
    const length = Math.hypot(sumX, sumY);
    return length
      ? [x + px * sumX / length, y + px * sumY / length]
      : [x + px * nx, y + px * ny];
  });
}

export function ringsLabelPoint(rings: MercatorRing[]) {
  let largestArea = -Infinity;
  let label: Coordinates | null = null;
  for (const { minMx, maxMx, minMy, maxMy } of rings) {
    const area = (maxMx - minMx) * (maxMy - minMy);
    if (area > largestArea) {
      largestArea = area;
      label = [(minMx + maxMx) / 2, (minMy + maxMy) / 2];
    }
  }
  return label;
}

const EPSILON = 1e-12;

function inRing(x: number, y: number, ring: MercatorRing) {
  if (x < ring.minMx || x > ring.maxMx || y < ring.minMy || y > ring.maxMy) return false;
  let inside = false;
  const vertices = ring.points;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [ax, ay] = vertices[j];
    const [bx, by] = vertices[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) {
      inside = !inside;
    }
  }
  return inside;
}

function ringIntersections(ax: number, ay: number, dx: number, dy: number, ring: MercatorRing) {
  const cuts = [];
  const vertices = ring.points;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [x, y] = vertices[j];
    const ex = vertices[i][0] - x;
    const ey = vertices[i][1] - y;
    const cross = dx * ey - dy * ex;
    if (Math.abs(cross) < EPSILON) continue;
    const t = ((x - ax) * ey - (y - ay) * ex) / cross;
    const u = ((x - ax) * dy - (y - ay) * dx) / cross;
    if (t > 0 && t < 1 && u >= -EPSILON && u <= 1 + EPSILON) cuts.push(t);
  }
  return cuts;
}

export function segmentsInsideRings(points: Coordinates[], rings: MercatorRing[]) {
  const result: Coordinates[][] = [];
  let current: Coordinates[] | null = null;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    if (!dx && !dy) continue;

    const candidates: { ring: MercatorRing; shift: number }[] = [];
    const cuts = [0, 1];
    for (const ring of rings) {
      if (Math.max(ay, by) < ring.minMy || Math.min(ay, by) > ring.maxMy) continue;
      for (const shift of [-1, 0, 1]) {
        if (Math.max(ax, bx) + shift < ring.minMx || Math.min(ax, bx) + shift > ring.maxMx) continue;
        candidates.push({ ring, shift });
        cuts.push(...ringIntersections(ax + shift, ay, dx, dy, ring));
      }
    }

    const inside = (t: number) => candidates.some(({ ring, shift }) =>
      inRing(ax + dx * t + shift, ay + dy * t, ring));
    const intervals: Coordinates[] = [];
    cuts.sort((a, b) => a - b);
    // Edge cuts expose even a complete crossing between two outside samples.
    for (let j = 1; j < cuts.length; j++) {
      const start = cuts[j - 1];
      const end = cuts[j];
      if (end - start <= EPSILON || !inside((start + end) / 2)) continue;
      if (intervals.length && start - intervals[intervals.length - 1][1] <= EPSILON) intervals[intervals.length - 1][1] = end;
      else intervals.push([start, end]);
    }

    if (intervals.length === 1 && inside(0) !== inside(1)) {
      const startsInside = inside(0);
      const boundaryIndex = startsInside ? 1 : 0;
      const boundary = intervals[0][boundaryIndex];
      const left = [...cuts].reverse().find((t) => t < boundary - EPSILON);
      const right = cuts.find((t) => t > boundary + EPSILON);
      if (left !== undefined && right !== undefined) {
        let lo = (left + boundary) / 2;
        let hi = (right + boundary) / 2;
        for (let step = 0; step < 8; step++) {
          const mid = (lo + hi) / 2;
          if (inside(mid) === startsInside) lo = mid;
          else hi = mid;
        }
        // Choose the inside bound so the highlight never extends beyond the edge.
        intervals[0][boundaryIndex] = startsInside ? lo : hi;
      }
    }

    const pointAt = (t: number): Coordinates => t === 0 ? points[i - 1] : t === 1 ? points[i] : [ax + t * dx, ay + t * dy];
    for (const [start, end] of intervals) {
      if (!current || start > 0) {
        current = [pointAt(start)];
        result.push(current);
      }
      current.push(pointAt(end));
      if (end < 1) current = null;
    }
    if (!intervals.length) current = null;
  }
  return result;
}
