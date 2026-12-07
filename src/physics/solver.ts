import { TUNING } from '../tuning.ts';
import { distPointToSegmentSq } from './ribbon.ts';
import type {
  ContactEvent,
  CrystalLantern,
  Hazard,
  PortalState,
  ResonanceShard,
  RibbonSegment,
  StepResult,
  TravelerState,
} from './types.ts';

const R_SUM = TUNING.TRAVELER_RADIUS + TUNING.RIBBON_RADIUS; // 20.5u
const R_SUM_SQ = R_SUM * R_SUM;

export interface SweptHit {
  hit: boolean;
  t: number; // [0, 1]
  nx: number;
  ny: number;
  cx: number;
  cy: number;
  penetration: number;
}

function solveQuadMinT(a: number, b: number, c: number): number | null {
  if (Math.abs(a) < 1e-10) {
    if (Math.abs(b) < 1e-10) return null;
    const t = -c / b;
    return t >= 0 && t <= 1 ? t : null;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + sqrtD) / (2 * a);
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

/**
 * Exact continuous swept circle (p0 -> p1) vs. static capsule (A-B, radius R).
 * Guarantees zero tunneling at any velocity.
 */
export function sweepCircleCapsule(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number = R_SUM,
): SweptHit | null {
  const rSq = radius * radius;
  // 1. Check initial overlap at t = 0
  const init = distPointToSegmentSq(p0x, p0y, ax, ay, bx, by);
  if (init.distSq < rSq) {
    const dist = Math.sqrt(init.distSq);
    let nx: number;
    let ny: number;
    if (dist > 1e-7) {
      nx = (p0x - init.cx) / dist;
      ny = (p0y - init.cy) / dist;
    } else {
      // Degenerate exact center overlap: orient normal perpendicular to segment, upward bias
      const sx = bx - ax;
      const sy = by - ay;
      const sLen = Math.hypot(sx, sy) || 1;
      nx = -sy / sLen;
      ny = sx / sLen;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
    }
    return {
      hit: true,
      t: 0,
      nx,
      ny,
      cx: init.cx,
      cy: init.cy,
      penetration: radius - dist,
    };
  }

  const vx = p1x - p0x;
  const vy = p1y - p0y;
  const vLenSq = vx * vx + vy * vy;
  if (vLenSq < 1e-12) return null;

  // Fast AABB rejection
  const minX = Math.min(p0x, p1x) - radius;
  const maxX = Math.max(p0x, p1x) + radius;
  const minY = Math.min(p0y, p1y) - radius;
  const maxY = Math.max(p0y, p1y) + radius;
  if (
    Math.max(ax, bx) < minX ||
    Math.min(ax, bx) > maxX ||
    Math.max(ay, by) < minY ||
    Math.min(ay, by) > maxY
  ) {
    return null;
  }

  let bestT = Infinity;

  // 2. Infinite cylinder around line AB, clipped to u in [0, 1]
  const sx = bx - ax;
  const sy = by - ay;
  const sLenSq = sx * sx + sy * sy;
  if (sLenSq > 1e-9) {
    const invSLen = 1 / Math.sqrt(sLenSq);
    // Unit normal to segment AB
    const unx = -sy * invSLen;
    const uny = sx * invSLen;
    const d0 = (p0x - ax) * unx + (p0y - ay) * uny;
    const dv = vx * unx + vy * uny;
    // Solve (d0 + t*dv)^2 = radius^2
    if (Math.abs(dv) > 1e-10) {
      for (const sign of [-1, 1]) {
        const t = (sign * radius - d0) / dv;
        if (t >= 0 && t <= 1 && t < bestT) {
          const hitX = p0x + vx * t;
          const hitY = p0y + vy * t;
          const u = ((hitX - ax) * sx + (hitY - ay) * sy) / sLenSq;
          if (u >= 0 && u <= 1) {
            // Ensure approaching
            const curD = d0 + dv * t;
            if (curD * dv < 0) {
              bestT = t;
            }
          }
        }
      }
    }
  }

  // 3. Endpoint circles A and B
  for (const [ex, ey] of [
    [ax, ay],
    [bx, by],
  ] as const) {
    const ox = p0x - ex;
    const oy = p0y - ey;
    const a = vLenSq;
    const b = 2 * (ox * vx + oy * vy);
    const c = ox * ox + oy * oy - rSq;
    if (b < 0) {
      const t = solveQuadMinT(a, b, c);
      if (t !== null && t < bestT) {
        bestT = t;
      }
    }
  }

  if (!Number.isFinite(bestT)) return null;

  const hitX = p0x + vx * bestT;
  const hitY = p0y + vy * bestT;
  const closest = distPointToSegmentSq(hitX, hitY, ax, ay, bx, by);
  const dist = Math.sqrt(closest.distSq) || 1;
  const nx = (hitX - closest.cx) / dist;
  const ny = (hitY - closest.cy) / dist;
  return {
    hit: true,
    t: bestT,
    nx,
    ny,
    cx: closest.cx,
    cy: closest.cy,
    penetration: Math.max(0, radius - dist),
  };
}

function pointInLocalBox(
  lx: number,
  ly: number,
  r: number,
  bx: number,
  by: number,
  halfW: number,
  halfH: number,
): boolean {
  const dx = lx - bx;
  const dy = ly - by;
  const clampedX = Math.max(-halfW, Math.min(halfW, dx));
  const clampedY = Math.max(-halfH, Math.min(halfH, dy));
  const ox = dx - clampedX;
  const oy = dy - clampedY;
  return ox * ox + oy * oy < r * r;
}

/** Check circle vs oriented box (used for Monoliths, Crystal Crosses, L-Shards & Twin Petals). */
export function circleIntersectsOBB(
  cx: number,
  cy: number,
  r: number,
  bx: number,
  by: number,
  halfW: number,
  halfH: number,
  angle: number,
): boolean {
  const dx = cx - bx;
  const dy = cy - by;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return pointInLocalBox(lx, ly, r, 0, 0, halfW, halfH);
}

/**
 * Exact shape collision for all 5 HazardKind variants (with 2u visual rim forgiveness).
 * - monolith: OBB (width x height)
 * - l_shard: 2 perpendicular OBBs (left vertical stem + bottom foot, arm = width * 0.44)
 * - orb: circular projectile (collider radius = width * 0.46)
 * - crystal_cross: 2 perpendicular rotating OBB arms (width length x height thickness)
 * - twin_petal: symmetric double-blade diagonal prism (2 angled OBBs at +-30 deg)
 */
export function circleIntersectsHazard(
  cx: number,
  cy: number,
  r: number,
  h: Hazard,
): boolean {
  // Slight forgiveness (2u) so visual rim never feels unfairly wider than hitbox
  const effR = Math.max(4, r - TUNING.HAZARD_HITBOX_FORGIVENESS_U);

  switch (h.kind) {
    case 'monolith':
      return circleIntersectsOBB(
        cx,
        cy,
        effR,
        h.x,
        h.y,
        h.width * 0.5,
        h.height * 0.5,
        h.angle,
      );

    case 'orb':
    case 'comet': {
      const orbR = h.width * TUNING.ORB_RADIUS_RATIO;
      const dx = cx - h.x;
      const dy = cy - h.y;
      const sumR = effR + orbR;
      return dx * dx + dy * dy < sumR * sumR;
    }

    case 'pulse_ring': {
      const ringR = h.liveRadius ?? h.width * 0.5;
      const dx = cx - h.x;
      const dy = cy - h.y;
      const sumR = effR + ringR;
      return dx * dx + dy * dy < sumR * sumR;
    }

    case 'stalactite': {
      const topDir = h.anchorTop === false ? -1 : 1; // +1 hangs down from y, -1 rises up from y
      const baseH = h.height * 0.54;
      const tipH = h.height * 0.46;
      const baseCenterY = h.y + topDir * (baseH * 0.5);
      const tipCenterY = h.y + topDir * (baseH + tipH * 0.5);
      return (
        pointInLocalBox(cx, cy, effR, h.x, baseCenterY, h.width * 0.5, baseH * 0.5) ||
        pointInLocalBox(
          cx,
          cy,
          effR,
          h.x,
          tipCenterY,
          h.width * 0.5 * TUNING.STALACTITE_TIP_WIDTH_RATIO,
          tipH * 0.5,
        )
      );
    }

    case 'pendulum': {
      const dir = h.anchorTop === false ? -1 : 1;
      const bx = h.x + Math.sin(h.angle) * h.height;
      const by = h.y + dir * Math.cos(h.angle) * h.height;
      const bobR = h.width * 0.5;
      const dx = cx - bx;
      const dy = cy - by;
      const sumR = effR + bobR;
      if (dx * dx + dy * dy < sumR * sumR) return true;
      const rodDistSq = distPointToSegmentSq(cx, cy, h.x, h.y, bx, by).distSq;
      const rodR = effR + TUNING.PENDULUM_ROD_HALF_WIDTH_U;
      return rodDistSq < rodR * rodR;
    }

    case 'l_shard': {
      const arm = h.width * TUNING.L_SHARD_ARM_RATIO;
      const halfW = h.width * 0.5;
      const halfH = h.height * 0.5;
      const dx = cx - h.x;
      const dy = cy - h.y;
      const cos = Math.cos(-h.angle);
      const sin = Math.sin(-h.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      return (
        pointInLocalBox(lx, ly, effR, -halfW + arm * 0.5, 0, arm * 0.5, halfH) ||
        pointInLocalBox(lx, ly, effR, 0, halfH - arm * 0.5, halfW, arm * 0.5)
      );
    }

    case 'crystal_cross':
      return (
        circleIntersectsOBB(
          cx,
          cy,
          effR,
          h.x,
          h.y,
          h.width * 0.5,
          h.height * 0.5,
          h.angle,
        ) ||
        circleIntersectsOBB(
          cx,
          cy,
          effR,
          h.x,
          h.y,
          h.height * 0.5,
          h.width * 0.5,
          h.angle,
        )
      );

    case 'twin_petal': {
      const spread = TUNING.TWIN_PETAL_HALF_ANGLE_RAD;
      return (
        circleIntersectsOBB(
          cx,
          cy,
          effR,
          h.x,
          h.y,
          h.width * 0.5,
          h.height * 0.5,
          h.angle + spread,
        ) ||
        circleIntersectsOBB(
          cx,
          cy,
          effR,
          h.x,
          h.y,
          h.width * 0.5,
          h.height * 0.5,
          h.angle - spread,
        )
      );
    }
  }
}

export interface StepOptions {
  /** Maintain cruising BASE_VX during gameplay (disable in pure drop/rest physics unit tests) */
  cruiseControl?: boolean;
  /** Apply launch speed ramp from simTimeS = 0 */
  useLaunchRamp?: boolean;
  /** Enforce floor death boundary (open-sky allows soaring up to -1200u) */
  checkBoundaries?: boolean;
  /** Current simulation time in seconds */
  simTimeS?: number;
  /** Optional Crystal Lanterns placed in sky pockets for companion rescue (D017) */
  lanterns?: readonly CrystalLantern[];
}

/**
 * Single fixed physics substep (dt = 1/120s) implementing C1 invariants:
 * - Raw capsule segments only, ignoring ghost segments
 * - Swept circle-vs-capsule CCD + single deepest blended-normal contact resolution
 * - Restitution (0.24) only when impact normal speed > 60 u/s; resting contact below 60 u/s
 * - Velocity clamp |v| <= 1400 u/s
 * - Cosmetic spin omega = v_t / r
 */
export function stepPhysics(
  traveler: TravelerState,
  segments: readonly RibbonSegment[],
  hazards: readonly Hazard[],
  shards: readonly ResonanceShard[],
  portal: PortalState | null,
  dt: number = TUNING.FIXED_DT,
  opts: StepOptions = {},
): StepResult {
  const cruiseControl = opts.cruiseControl ?? true;
  const useLaunchRamp = opts.useLaunchRamp ?? true;
  const checkBoundaries = opts.checkBoundaries ?? true;
  const simTimeS = opts.simTimeS ?? 0;

  traveler.prevX = traveler.x;
  traveler.prevY = traveler.y;
  traveler.prevAngle = traveler.angle;

  // 1. Update hazards (stationary clusters + slow in-place spinners; D022 removes homing projectiles)
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (h.launchTriggerX !== undefined && !h.launched) {
      if (traveler.x >= h.launchTriggerX) {
        h.launched = true;
      } else {
        continue;
      }
    }
    h.x += h.vx * dt;
    if (h.oscAmp > 0) {
      h.y = h.baseY + Math.sin(simTimeS * h.oscFreq + h.oscPhase) * h.oscAmp;
    } else {
      h.y += h.vy * dt;
    }
    if (h.kind === 'pendulum') {
      h.angle = (h.baseAngle ?? 0) + Math.sin(simTimeS * h.oscFreq + h.oscPhase) * (h.swingAmp ?? 0);
    } else {
      h.angle += h.angularSpeed * dt;
    }
    if (h.kind === 'pulse_ring') {
      const baseR = h.width * 0.5;
      h.liveRadius = baseR * (1 + (h.pulseAmp ?? 0) * Math.sin(simTimeS * h.oscFreq + h.oscPhase));
    }
  }

  // 2. Apply gravity, open-sky progressive return pull, portal pull, and cruise ramp regulation
  traveler.vy += TUNING.GRAVITY * dt;

  if (traveler.y < 0) {
    const above = -traveler.y;
    const u = Math.max(0, Math.min(1, above / Math.abs(TUNING.OPEN_SKY_MAX_Y)));
    traveler.vy += TUNING.OPEN_SKY_RETURN_GRAVITY * u * u * dt;
    if (traveler.vy < 0) {
      traveler.vy *= Math.exp(-TUNING.OPEN_SKY_UPWARD_DAMP * u * dt);
    }
  }

  if (cruiseControl) {
    // D022 True Momentum Physics: let drawn slopes govern speed organically while preventing soft-lock at vx = 0
    if (useLaunchRamp && TUNING.LAUNCH_RAMP_DURATION_S > 0 && simTimeS < TUNING.LAUNCH_RAMP_DURATION_S) {
      const rampT = Math.max(0, Math.min(1, simTimeS / TUNING.LAUNCH_RAMP_DURATION_S));
      const ease = rampT * rampT * (3 - 2 * rampT);
      const rampTarget =
        TUNING.LAUNCH_START_VX + (TUNING.BASE_VX - TUNING.LAUNCH_START_VX) * ease;
      if (traveler.vx < rampTarget) {
        traveler.vx += (rampTarget - traveler.vx) * 2.4 * dt;
      }
    } else if (traveler.vx < TUNING.SOFT_MIN_VX) {
      // Soft minimum forward-recovery nudge (stronger after steep-wall rebound so vx = 0 never soft-locks)
      const mult = traveler.vx < 0 ? 1.8 : 1.0;
      traveler.vx += TUNING.VX_RECOVERY_ACCEL * mult * dt;
    } else if (traveler.vx > TUNING.BASE_VX) {
      traveler.vx += (TUNING.BASE_VX - traveler.vx) * TUNING.VX_SURGE_DECAY_STIFFNESS * dt;
    } else {
      const glideRate = traveler.grounded ? 0.35 : TUNING.VX_CRUISE_STIFFNESS;
      traveler.vx += (TUNING.BASE_VX - traveler.vx) * glideRate * dt;
    }
    if (traveler.vx < TUNING.MIN_VX) traveler.vx = TUNING.MIN_VX;
    else if (traveler.vx > TUNING.MAX_VX) traveler.vx = TUNING.MAX_VX;
  }

  // Velocity clamp |v| <= MAX_SPEED (1400 u/s)
  const spdSq = traveler.vx * traveler.vx + traveler.vy * traveler.vy;
  if (spdSq > TUNING.MAX_SPEED * TUNING.MAX_SPEED) {
    const inv = TUNING.MAX_SPEED / Math.sqrt(spdSq);
    traveler.vx *= inv;
    traveler.vy *= inv;
  }

  const p0x = traveler.x;
  const p0y = traveler.y;
  const p1x = p0x + traveler.vx * dt;
  const p1y = p0y + traveler.vy * dt;

  // 3. Swept circle-vs-capsule contact detection (non-ghost segments only)
  let earliestT = Infinity;
  let primaryHit: { hit: SweptHit; seg: RibbonSegment } | null = null;
  const t0Overlaps: { hit: SweptHit; seg: RibbonSegment }[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.ghost) continue;
    const hit = sweepCircleCapsule(
      p0x,
      p0y,
      p1x,
      p1y,
      seg.ax,
      seg.ay,
      seg.bx,
      seg.by,
      R_SUM,
    );
    if (!hit) continue;
    if (hit.t === 0) {
      t0Overlaps.push({ hit, seg });
    }
    if (
      hit.t < earliestT ||
      (hit.t === earliestT &&
        primaryHit &&
        hit.penetration > primaryHit.hit.penetration)
    ) {
      earliestT = hit.t;
      primaryHit = { hit, seg };
    }
  }

  let contactEvent: ContactEvent | null = null;
  traveler.grounded = false;

  if (primaryHit) {
    const impactStrokeId = primaryHit.seg.strokeId;

    // Move to earliest contact time
    let nx = primaryHit.hit.nx;
    let ny = primaryHit.hit.ny;
    let cx = primaryHit.hit.cx;
    let cy = primaryHit.hit.cy;

    if (earliestT === 0 && t0Overlaps.length > 0) {
      // Single deepest contact + blended normals across adjacent contacts on the same stroke
      let deepest = t0Overlaps[0];
      for (let i = 1; i < t0Overlaps.length; i++) {
        if (t0Overlaps[i].hit.penetration > deepest.hit.penetration) {
          deepest = t0Overlaps[i];
        }
      }
      let sumNx = 0;
      let sumNy = 0;
      for (let i = 0; i < t0Overlaps.length; i++) {
        const ov = t0Overlaps[i];
        if (ov.seg.strokeId === deepest.seg.strokeId) {
          const w = Math.max(0.05, ov.hit.penetration);
          sumNx += ov.hit.nx * w;
          sumNy += ov.hit.ny * w;
          ov.seg.touched = true;
        }
      }
      const nLen = Math.hypot(sumNx, sumNy);
      if (nLen > 1e-6) {
        nx = sumNx / nLen;
        ny = sumNy / nLen;
      } else {
        nx = deepest.hit.nx;
        ny = deepest.hit.ny;
      }
      cx = deepest.hit.cx;
      cy = deepest.hit.cy;
      // Depenetrate smoothly along blended normal
      traveler.x = p0x + nx * deepest.hit.penetration;
      traveler.y = p0y + ny * deepest.hit.penetration;
    } else {
      // Advance to swept TOI (minus tiny epsilon so we stay on the approach side)
      const safeT = Math.max(0, earliestT - 1e-4);
      traveler.x = p0x + (p1x - p0x) * safeT;
      traveler.y = p0y + (p1y - p0y) * safeT;
      primaryHit.seg.touched = true;

      // Blend normals of any nearby segments on the same stroke at the contact point
      let sumNx = nx;
      let sumNy = ny;
      let count = 1;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.ghost || seg.id === primaryHit.seg.id || seg.strokeId !== impactStrokeId) {
          continue;
        }
        const d = distPointToSegmentSq(
          traveler.x,
          traveler.y,
          seg.ax,
          seg.ay,
          seg.bx,
          seg.by,
        );
        if (d.distSq < (R_SUM + 2) * (R_SUM + 2)) {
          const dist = Math.sqrt(d.distSq) || 1;
          sumNx += (traveler.x - d.cx) / dist;
          sumNy += (traveler.y - d.cy) / dist;
          seg.touched = true;
          count++;
        }
      }
      if (count > 1) {
        const len = Math.hypot(sumNx, sumNy);
        if (len > 1e-6) {
          nx = sumNx / len;
          ny = sumNy / len;
        }
      }
    }

    // Resolve velocity impulse (C1.3 + D022 True Momentum Physics)
    const vn = traveler.vx * nx + traveler.vy * ny;
    let bounced = false;
    let impactSpeed = 0;
    const boostReady = simTimeS - traveler.lastContactTimeS >= 0.14;
    if (vn < 0) {
      impactSpeed = -vn;
      const e =
        impactSpeed > TUNING.RESTITUTION_SPEED_THRESHOLD
          ? TUNING.RIBBON_RESTITUTION
          : 0;
      bounced = e > 0;
      const preVx = traveler.vx;
      traveler.vx -= (1 + e) * vn * nx;
      traveler.vy -= (1 + e) * vn * ny;

      // D022: Smooth rolling surf curves preserve tangential flow; jagged bumps & vertical walls scrub or rebound genuinely
      if (cruiseControl) {
        if (ny < -0.45 && nx >= -0.60) {
          const minKeepFrac = nx >= -0.45 ? 0.88 : 0.78;
          if (preVx > 0 && traveler.vx < preVx * minKeepFrac) {
            traveler.vx = preVx * minKeepFrac;
          }
        } else if (preVx > 160 && bounced && nx < -0.60 && nx > -0.80) {
          const scrub = Math.max(0.45, 1 + (nx + 0.35) * 0.65);
          traveler.vx = Math.min(traveler.vx, preVx * scrub);
        }
        // Steep vertical walls (nx <= -0.80) retain raw physical rebound (may briefly go negative)
      }

      // Throw-and-Catch launch: 140ms cooldown prevents multi-substep rocket stacking
      if (ny < -0.35 && boostReady) {
        const segWhip = primaryHit.seg.whipVy ?? 0;
        let rTx = -ny;
        let rTy = nx;
        if (rTx < 0) {
          rTx = -rTx;
          rTy = -rTy;
        }
        if (bounced) {
          const whipBoost =
            segWhip < -20
              ? Math.min(TUNING.RIBBON_WHIP_TRANSFER_MAX, -segWhip * TUNING.RIBBON_WHIP_TRANSFER_K)
              : 0;
          // Intentional uphill ski-jump carve (> 27 deg) launches skyward; gentle glides bounce cleanly by e
          const rampBoost =
            rTy < -0.45
              ? Math.min(TUNING.RIBBON_RAMP_LAUNCH_MAX, (-rTy - 0.45) * 340)
              : 0;
          const totalLift = whipBoost + rampBoost;
          if (totalLift > 0) {
            traveler.vx += Math.max(0, nx) * totalLift * 0.25;
            traveler.vy += ny * totalLift;
          }
        } else {
          // Smooth rolling/scooping contact: upward snake flick throws cleanly; steep uphill curve (> 27 deg) launches
          if (segWhip < -35) {
            const whipBoost = Math.min(
              TUNING.RIBBON_WHIP_TRANSFER_MAX,
              (-segWhip - 35) * TUNING.RIBBON_WHIP_TRANSFER_K,
            );
            traveler.vx += Math.max(0, nx) * whipBoost * 0.25;
            traveler.vy += ny * whipBoost;
          }
          if (rTy < -0.45 && traveler.vx > 240 && traveler.vy > -370) {
            const rampKick = Math.min(150, (-rTy - 0.45) * 320);
            traveler.vy += ny * rampKick;
          }
        }
      }
    }

    // Tangential forward assist along slope (C1.6 + D022 rolling-wave momentum surge)
    // Forward tangent vector pointing generally in +X direction
    let tx = -ny;
    let ty = nx;
    if (tx < 0) {
      tx = -tx;
      ty = -ty;
    }
    const sinTheta = ty; // downhill positive (+Y is down in canvas)
    const slopeGain = sinTheta > 0.05 ? TUNING.FORWARD_ASSIST_K * 1.55 : TUNING.FORWARD_ASSIST_K * 0.72;
    let assistAccel = Math.max(
      -TUNING.FORWARD_ASSIST_CAP,
      Math.min(
        TUNING.FORWARD_ASSIST_CAP,
        slopeGain * TUNING.GRAVITY * sinTheta,
      ),
    );
    if (cruiseControl && assistAccel < 0 && traveler.vx <= TUNING.SOFT_MIN_VX) {
      assistAccel = 0;
    }
    // Cancel downward gravity normal-projection lock on climbable uphill curves when recovering below SOFT_MIN_VX
    if (cruiseControl && traveler.vx < TUNING.SOFT_MIN_VX && ny < -0.40 && nx > -0.80) {
      const recoveryBoost = Math.max(0, TUNING.SOFT_MIN_VX - traveler.vx) * 2.8 + TUNING.VX_RECOVERY_ACCEL;
      assistAccel = Math.max(assistAccel, recoveryBoost);
    }
    traveler.vx += tx * assistAccel * dt;
    traveler.vy += ty * assistAccel * dt;
    if (traveler.vx > TUNING.MAX_VX) traveler.vx = TUNING.MAX_VX;

    // Advance remaining fraction of substep along resolved velocity
    const remT = 1 - earliestT;
    if (remT > 1e-4) {
      traveler.x += traveler.vx * dt * remT;
      traveler.y += traveler.vy * dt * remT;
    }

    // Post-move safety depenetration pass so resting ball stays flush on the surface
    let maxPostPen = 0;
    let postNx = 0;
    let postNy = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.ghost) continue;
      const d = distPointToSegmentSq(
        traveler.x,
        traveler.y,
        seg.ax,
        seg.ay,
        seg.bx,
        seg.by,
      );
      if (d.distSq < R_SUM_SQ) {
        const dist = Math.sqrt(d.distSq);
        const pen = R_SUM - dist;
        if (pen > maxPostPen && dist > 1e-7) {
          maxPostPen = pen;
          postNx = (traveler.x - d.cx) / dist;
          postNy = (traveler.y - d.cy) / dist;
        }
      }
    }
    if (maxPostPen > 0) {
      traveler.x += postNx * maxPostPen;
      traveler.y += postNy * maxPostPen;
      const pvn = traveler.vx * postNx + traveler.vy * postNy;
      if (pvn < 0) {
        traveler.vx -= pvn * postNx;
        traveler.vy -= pvn * postNy;
      }
    }

    // Re-clamp velocity after impulse
    const postSpdSq = traveler.vx * traveler.vx + traveler.vy * traveler.vy;
    if (postSpdSq > TUNING.MAX_SPEED * TUNING.MAX_SPEED) {
      const inv = TUNING.MAX_SPEED / Math.sqrt(postSpdSq);
      traveler.vx *= inv;
      traveler.vy *= inv;
    }

    // Cosmetic spin & elastic squash
    const vt = traveler.vx * tx + traveler.vy * ty;
    traveler.omega = vt / TUNING.TRAVELER_RADIUS;
    traveler.grounded = true;
    traveler.lastContactTimeS = simTimeS;

    if (bounced) {
      const ratio = Math.min(1, impactSpeed / 520);
      traveler.squash = Math.max(traveler.squash, TUNING.SQUASH_MAX * ratio);
      traveler.squashNormalAngle = Math.atan2(ny, nx);
    }

    contactEvent = {
      normalSpeed: impactSpeed,
      nx,
      ny,
      x: cx,
      y: cy,
      strokeId: impactStrokeId,
      bounced,
    };
  } else {
    // Free flight
    traveler.x = p1x;
    traveler.y = p1y;
    // Slight angular inertia decay in air
    traveler.omega *= Math.pow(0.92, dt * 60);
  }

  // Open-sky stratosphere soft altitude cap (-1200u): prevent escaping bounds without lethal ceiling death
  if (traveler.y < TUNING.OPEN_SKY_MAX_Y) {
    traveler.y = TUNING.OPEN_SKY_MAX_Y;
    if (traveler.vy < 0) traveler.vy = 0;
  }

  // Advance cosmetic rotation & squash spring recovery (120ms damped decay)
  traveler.angle += traveler.omega * dt;
  if (traveler.squash > 1e-4) {
    const decay = Math.exp(-dt / (TUNING.SQUASH_RECOVERY_MS / 1000 / 3));
    traveler.squash *= decay;
    if (traveler.squash < 1e-4) traveler.squash = 0;
  }

  // 4. Collect Resonance Shards with 54u Magnetic Halo Radius (D017)
  const collectedShards: ResonanceShard[] = [];
  const magnetR = TUNING.SHARD_MAGNET_RADIUS_U;
  const magnetRSq = magnetR * magnetR;
  for (let i = 0; i < shards.length; i++) {
    const s = shards[i];
    if (s.collected) continue;
    const dx = traveler.x - s.x;
    const dy = traveler.y - s.y;
    if (dx * dx + dy * dy <= magnetRSq) {
      s.collected = true;
      collectedShards.push(s);
    }
  }

  // 4b. Rescue optional Crystal Lanterns -> Firefly Wisps (D017)
  const rescuedLanterns: CrystalLantern[] = [];
  const lanterns = opts.lanterns;
  if (lanterns && lanterns.length > 0) {
    const lanternR = TUNING.LANTERN_PICKUP_RADIUS_U;
    const lanternRSq = lanternR * lanternR;
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      if (l.rescued) continue;
      const dx = traveler.x - l.x;
      const dy = traveler.y - l.y;
      if (dx * dx + dy * dy <= lanternRSq) {
        l.rescued = true;
        rescuedLanterns.push(l);
      }
    }
  }

  // 5. Unmissable Full-Height Dimensional Light Curtain Entry (D017: 0% portal-miss at any Y)
  let enteredPortal = false;
  if (portal && !portal.entered && traveler.x >= portal.x) {
    portal.entered = true;
    enteredPortal = true;
  }

  // 6. Hazard & boundary checks (skipped once Light Curtain is crossed)
  let hitHazard: Hazard | null = null;
  let boundaryDeath: 'ceiling' | 'floor' | null = null;

  if (!enteredPortal) {
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      const maxSpan =
        h.kind === 'pulse_ring'
          ? h.width * (1 + (h.pulseAmp ?? 0))
          : Math.max(h.width, h.height);
      const reach = maxSpan + TUNING.TRAVELER_RADIUS + 48;
      if (Math.abs(h.x - traveler.x) > reach) {
        continue;
      }
      if (circleIntersectsHazard(traveler.x, traveler.y, TUNING.TRAVELER_RADIUS, h)) {
        hitHazard = h;
        break;
      }
    }

    if (!hitHazard && checkBoundaries) {
      // Open-sky D016/D017 removes ceiling death; only falling below floor is lethal
      if (traveler.y > TUNING.PLAYFIELD_FLOOR_Y) {
        boundaryDeath = 'floor';
      }
    }
  }

  return {
    contact: contactEvent,
    hitHazard,
    collectedShards,
    rescuedLanterns,
    enteredPortal,
    boundaryDeath,
  };
}
