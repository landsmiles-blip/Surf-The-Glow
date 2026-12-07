import { TUNING } from '../tuning.ts';
import type { ActiveStroke, RibbonSegment, TravelerState, Vec2 } from './types.ts';

export function distPointToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { distSq: number; cx: number; cy: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  let t = 0;
  if (lenSq > 1e-9) {
    t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return { distSq: dx * dx + dy * dy, cx, cy, t };
}

/** Minimum squared distance between two 2D line segments (for swept spawn-guard checks). */
export function distSegmentToSegmentSq(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const d1 = distPointToSegmentSq(p0x, p0y, ax, ay, bx, by).distSq;
  const d2 = distPointToSegmentSq(p1x, p1y, ax, ay, bx, by).distSq;
  const d3 = distPointToSegmentSq(ax, ay, p0x, p0y, p1x, p1y).distSq;
  const d4 = distPointToSegmentSq(bx, by, p0x, p0y, p1x, p1y).distSq;
  let minD = Math.min(d1, d2, d3, d4);
  // Check proper intersection
  const rX = p1x - p0x;
  const rY = p1y - p0y;
  const sX = bx - ax;
  const sY = by - ay;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) > 1e-9) {
    const qpx = ax - p0x;
    const qpy = ay - p0y;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      minD = 0;
    }
  }
  return minD;
}

export class RibbonStore {
  segments: RibbonSegment[] = [];
  strokes: Map<number, ActiveStroke> = new Map();
  private nextSegId = 1;
  private nextStrokeId = 1;
  private activeStrokeId: number | null = null;
  private lastCommittedPoint: Vec2 | null = null;

  reset(): void {
    this.segments = [];
    this.strokes.clear();
    this.activeStrokeId = null;
    this.lastCommittedPoint = null;
  }

  beginStroke(worldPt: Vec2, padPt: Vec2, nowMs: number): number {
    const id = this.nextStrokeId++;
    const committed: Vec2 = { x: worldPt.x, y: worldPt.y };
    const stroke: ActiveStroke = {
      id,
      points: [committed],
      arcLength: 0,
      active: true,
      startedAtMs: nowMs,
      padPts: [{ x: padPt.x, y: padPt.y }],
      worldPts: [committed],
      touchedByTraveler: false,
    };
    this.strokes.set(id, stroke);
    this.activeStrokeId = id;
    this.lastCommittedPoint = committed;
    return id;
  }

  isStrokeActive(): boolean {
    if (this.activeStrokeId === null) return false;
    const stroke = this.strokes.get(this.activeStrokeId);
    return Boolean(stroke && stroke.active);
  }

  /** Fraction of snake arc currently filled (0..1) for subtle cursor feedback. */
  getActiveStrokeRemaining(): number {
    if (this.activeStrokeId === null) return 0;
    const stroke = this.strokes.get(this.activeStrokeId);
    if (!stroke || !stroke.active) return 0;
    return Math.max(0.15, 1 - stroke.arcLength / TUNING.RIBBON_SNAKE_MAX_ARC_U);
  }

  /**
   * Append a pointer sample with D012 Sliding-Window Snake Retraction:
   * - Commits immutable capsule segments whenever distance >= MIN_SEGMENT_DIST.
   * - Never mutates any committed vertex (100% C1 / H2′ compliant).
   * - When the active stroke's live arc exceeds RIBBON_SNAKE_MAX_ARC_U, smoothly
   *   reels in (culls) the oldest segment(s) from THAT stroke's tail so the ribbon
   *   glides like a nimble white snake while fresh presses start independent catch strokes.
   */
  addPoint(
    worldPt: Vec2,
    padPt: Vec2,
    traveler: TravelerState,
    drawVy = 0,
  ): RibbonSegment[] {
    if (this.activeStrokeId === null || this.lastCommittedPoint === null) {
      return [];
    }
    const stroke = this.strokes.get(this.activeStrokeId);
    if (!stroke || !stroke.active) return [];

    const dx = worldPt.x - this.lastCommittedPoint.x;
    const dy = worldPt.y - this.lastCommittedPoint.y;
    const dist = Math.hypot(dx, dy);
    if (dist < TUNING.MIN_SEGMENT_DIST) return [];

    // Cap per-segment length so Catmull-Rom, ghost clearing, and snake tail-retraction stay silky
    const maxChunk = 14;
    const steps = Math.max(1, Math.ceil(dist / maxChunk));
    const chunkLen = dist / steps;
    const clampedWhipVy = Math.max(-680, Math.min(0, drawVy));
    const added: RibbonSegment[] = [];
    const clearThreshold =
      TUNING.TRAVELER_RADIUS + TUNING.RIBBON_RADIUS + TUNING.SPAWN_CLEAR_MARGIN;
    const clearThresholdSq = clearThreshold * clearThreshold;

    let prev = this.lastCommittedPoint;
    for (let i = 1; i <= steps; i++) {
      const frac = i / steps;
      const next: Vec2 = {
        x: this.lastCommittedPoint.x + dx * frac,
        y: this.lastCommittedPoint.y + dy * frac,
      };
      const nextTx = traveler.x + traveler.vx * TUNING.FIXED_DT;
      const nextTy = traveler.y + traveler.vy * TUNING.FIXED_DT;
      const dSq = Math.min(
        distSegmentToSegmentSq(
          traveler.prevX,
          traveler.prevY,
          traveler.x,
          traveler.y,
          prev.x,
          prev.y,
          next.x,
          next.y,
        ),
        distSegmentToSegmentSq(
          traveler.x,
          traveler.y,
          nextTx,
          nextTy,
          prev.x,
          prev.y,
          next.x,
          next.y,
        ),
      );
      const isGhost = dSq < clearThresholdSq;
      const seg: RibbonSegment = {
        id: this.nextSegId++,
        strokeId: stroke.id,
        ax: prev.x,
        ay: prev.y,
        bx: next.x,
        by: next.y,
        len: chunkLen,
        whipVy: clampedWhipVy,
        age: 0,
        ghost: isGhost,
        touched: false,
      };
      this.segments.push(seg);
      stroke.points.push(next);
      stroke.arcLength += chunkLen;
      added.push(seg);
      prev = next;
    }

    // Sliding-window snake retraction: reel in oldest tail segments of THIS active stroke without yanking segments under the tire
    if (stroke.arcLength > TUNING.RIBBON_SNAKE_MAX_ARC_U) {
      const underTireDistSq = (clearThreshold + 12) * (clearThreshold + 12);
      const hardCapArc = TUNING.RIBBON_SNAKE_MAX_ARC_U * 1.25;
      let writeIdx = 0;
      for (let i = 0; i < this.segments.length; i++) {
        const seg = this.segments[i];
        if (seg.strokeId === stroke.id && stroke.arcLength > TUNING.RIBBON_SNAKE_MAX_ARC_U) {
          const underTire =
            stroke.arcLength <= hardCapArc &&
            distPointToSegmentSq(traveler.x, traveler.y, seg.ax, seg.ay, seg.bx, seg.by).distSq <= underTireDistSq;
          if (!underTire) {
            const sLen = seg.len ?? Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
            stroke.arcLength = Math.max(0, stroke.arcLength - sLen);
            continue;
          }
        }
        this.segments[writeIdx++] = seg;
      }
      this.segments.length = writeIdx;
    }

    stroke.padPts.push({ x: padPt.x, y: padPt.y });
    stroke.worldPts.push({ x: prev.x, y: prev.y });
    this.lastCommittedPoint = prev;
    return added;
  }

  endStroke(): ActiveStroke | null {
    if (this.activeStrokeId === null) return null;
    const stroke = this.strokes.get(this.activeStrokeId) ?? null;
    if (stroke) stroke.active = false;
    this.activeStrokeId = null;
    this.lastCommittedPoint = null;
    return stroke;
  }

  /**
   * Advance segment ages, cull expired segments (> RIBBON_MAX_AGE),
   * and un-ghost segments once the traveler fully clears them.
   */
  update(dt: number, traveler: TravelerState): void {
    const clearDist =
      TUNING.TRAVELER_RADIUS + TUNING.RIBBON_RADIUS + TUNING.SPAWN_CLEAR_MARGIN;
    const clearDistSq = clearDist * clearDist;

    let writeIdx = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      seg.age += dt;
      if (seg.age >= TUNING.RIBBON_MAX_AGE) {
        const st = this.strokes.get(seg.strokeId);
        if (st) {
          const sLen = seg.len ?? Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
          st.arcLength = Math.max(0, st.arcLength - sLen);
        }
        continue;
      }
      if (seg.ghost) {
        const dSq = distPointToSegmentSq(
          traveler.x,
          traveler.y,
          seg.ax,
          seg.ay,
          seg.bx,
          seg.by,
        ).distSq;
        if (dSq > clearDistSq) {
          seg.ghost = false;
        }
      }
      this.segments[writeIdx++] = seg;
    }
    this.segments.length = writeIdx;
  }

  markStrokeTouched(strokeId: number): void {
    const s = this.strokes.get(strokeId);
    if (s) s.touchedByTraveler = true;
  }
}
