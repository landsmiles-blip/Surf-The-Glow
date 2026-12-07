/**
 * H2′ — Seeded Deterministic 10^5-Trial Physics Fuzz Harness (Source 07 / C1, C5).
 *
 * Covers:
 *  - Class A (55,000 trials): Ball speed up to 1400 u/s at angles -80°..+80° vs non-ghost segments
 *  - Class B (15,000 trials): Ribbon head flicks up to 10,000 u/s sweeping across traveler
 *  - Class C (15,000 trials): Segments spawned directly overlapping traveler + clear-to-solid transition
 *  - Class D ( 5,000 trials): Segment expiration (age >= 2.4s) under resting ball
 *  - Class E ( 5,000 trials): Multi-Hz (60/90/120/144 Hz + 16–70ms spikes) resting/rolling jitter RMS
 *  - Class F ( 5,000 trials): Open-Sky stratosphere (-1200u) high-velocity upward launches (D017)
 *
 * Falsified if:
 *  - Any ball crosses a non-ghost segment without contact
 *  - Any spawn overlap produces |Δv| > 50 u/s
 *  - Resting vertical jitter > 0.5 u RMS
 *  - Any Class F launch triggers a ceiling death, escapes y < -1200u, or fails smooth return within 3.5s
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RibbonStore } from '../src/physics/ribbon.ts';
import { stepPhysics } from '../src/physics/solver.ts';
import type { RibbonSegment, TravelerState } from '../src/physics/types.ts';
import { TUNING } from '../src/tuning.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTraveler(x: number, y: number, vx: number, vy: number): TravelerState {
  return {
    x,
    y,
    vx,
    vy,
    prevX: x,
    prevY: y,
    angle: 0,
    prevAngle: 0,
    omega: 0,
    squash: 0,
    squashNormalAngle: 0,
    grounded: false,
    lastContactTimeS: -10,
  };
}

function signedSideOfLine(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
}

const SEED = 20261128;
const rand = mulberry32(SEED);
const R_SUM = TUNING.TRAVELER_RADIUS + TUNING.RIBBON_RADIUS; // 22u
const tStart = performance.now();

let totalTrials = 0;
let tunnelingFailures = 0;
let spawnOverlapDeltaVFailures = 0;
let maxSpawnDeltaV = 0;
let ghostUnfreezeFailures = 0;
let fadeAnomalyFailures = 0;
let maxSpeedViolations = 0;
let worstRestingRms = 0;
let ceilingDeathFailures = 0;
let softCapViolationFailures = 0;
let softReturnFailures = 0;

// ---------------------------------------------------------------------------
// Class A: 55,000 high-speed swept impact trials (up to 1400 u/s, -80°..+80°)
// ---------------------------------------------------------------------------
const CLASS_A_TRIALS = 55_000;
for (let i = 0; i < CLASS_A_TRIALS; i++) {
  totalTrials++;
  const segAngle = ((rand() * 160 - 80) * Math.PI) / 180;
  const segLen = 60 + rand() * 80;
  const cx = 500;
  const cy = 500;
  const hx = Math.cos(segAngle) * segLen * 0.5;
  const hy = Math.sin(segAngle) * segLen * 0.5;
  const ax = cx - hx;
  const ay = cy - hy;
  const bx = cx + hx;
  const by = cy + hy;

  // Unit normal pointing to one side of the segment
  const nx = -Math.sin(segAngle);
  const ny = Math.cos(segAngle);
  const sideSign = rand() < 0.5 ? 1 : -1;
  const speed = 250 + rand() * (TUNING.MAX_SPEED - 250);
  // Approach offset so ball starts just clear of capsule and travels squarely across it
  const startOffset = R_SUM + 1 + rand() * 8;
  const along = (rand() - 0.5) * segLen * 0.4;
  const sx = cx + Math.cos(segAngle) * along + nx * sideSign * startOffset;
  const sy = cy + Math.sin(segAngle) * along + ny * sideSign * startOffset;

  // Aim velocity roughly opposite normal (angled within +-35° so it definitely intersects)
  const devAngle = ((rand() * 70 - 35) * Math.PI) / 180;
  const dirX = -nx * sideSign * Math.cos(devAngle) - -ny * sideSign * Math.sin(devAngle);
  const dirY = -ny * sideSign * Math.cos(devAngle) + -nx * sideSign * Math.sin(devAngle);

  const traveler = makeTraveler(sx, sy, dirX * speed, dirY * speed);
  const seg: RibbonSegment = {
    id: 1,
    strokeId: 1,
    ax,
    ay,
    bx,
    by,
    age: 0,
    ghost: false,
    touched: false,
  };

  const sideBefore = signedSideOfLine(traveler.x, traveler.y, ax, ay, bx, by);
  let everContacted = false;

  // Step 4 substeps at 1/120s
  for (let s = 0; s < 4; s++) {
    const res = stepPhysics(traveler, [seg], [], [], null, TUNING.FIXED_DT, {
      cruiseControl: false,
      checkBoundaries: false,
      simTimeS: s * TUNING.FIXED_DT,
    });
    if (res.contact) everContacted = true;
    const spd = Math.hypot(traveler.vx, traveler.vy);
    if (spd > TUNING.MAX_SPEED + 1e-3 || !Number.isFinite(spd)) {
      maxSpeedViolations++;
    }
  }

  const sideAfter = signedSideOfLine(traveler.x, traveler.y, ax, ay, bx, by);
  if (sideBefore * sideAfter < 0 && !everContacted) {
    tunnelingFailures++;
  }
}

// ---------------------------------------------------------------------------
// Class B: 15,000 fast ribbon head flicks up to 10,000 u/s sweeping through ball
// ---------------------------------------------------------------------------
const CLASS_B_TRIALS = 15_000;
for (let i = 0; i < CLASS_B_TRIALS; i++) {
  totalTrials++;
  const store = new RibbonStore();
  const traveler = makeTraveler(400, 500, 240, (rand() - 0.5) * 300);
  const headSpeed = 2000 + rand() * 8000; // up to 10,000 u/s
  const flickDist = headSpeed * (1 / 60); // 1 frame of pointer motion (~33..167u)
  const theta = rand() * Math.PI * 2;
  const pStart = {
    x: traveler.x - Math.cos(theta) * flickDist * 0.5,
    y: traveler.y - Math.sin(theta) * flickDist * 0.5,
  };
  const pEnd = {
    x: traveler.x + Math.cos(theta) * flickDist * 0.5,
    y: traveler.y + Math.sin(theta) * flickDist * 0.5,
  };

  store.beginStroke(pStart, pStart, 0);
  store.addPoint(pEnd, pEnd, traveler);

  // Measure delta-v strictly from collision (baseline = gravity * dt)
  const vxBefore = traveler.vx;
  const vyBefore = traveler.vy + TUNING.GRAVITY * TUNING.FIXED_DT;
  stepPhysics(traveler, store.segments, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: false,
    checkBoundaries: false,
    simTimeS: TUNING.FIXED_DT,
  });
  const dv = Math.hypot(traveler.vx - vxBefore, traveler.vy - vyBefore);
  if (dv > maxSpawnDeltaV) maxSpawnDeltaV = dv;
  if (dv > 50) spawnOverlapDeltaVFailures++;
}

// ---------------------------------------------------------------------------
// Class C: 15,000 direct spawn overlaps + clear-to-solid verification
// ---------------------------------------------------------------------------
const CLASS_C_TRIALS = 15_000;
for (let i = 0; i < CLASS_C_TRIALS; i++) {
  totalTrials++;
  const store = new RibbonStore();
  const traveler = makeTraveler(500, 500, 240, -180);
  const offset = (rand() - 0.5) * R_SUM * 1.4;
  const p1 = { x: traveler.x - 20, y: traveler.y + offset };
  const p2 = { x: traveler.x + 20, y: traveler.y + offset };

  store.beginStroke(p1, p1, 0);
  const added = store.addPoint(p2, p2, traveler);

  const vxBefore = traveler.vx;
  const vyBefore = traveler.vy + TUNING.GRAVITY * TUNING.FIXED_DT;
  stepPhysics(traveler, store.segments, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: false,
    checkBoundaries: false,
    simTimeS: TUNING.FIXED_DT,
  });
  const dv = Math.hypot(traveler.vx - vxBefore, traveler.vy - vyBefore);
  if (dv > maxSpawnDeltaV) maxSpawnDeltaV = dv;
  if (dv > 50) spawnOverlapDeltaVFailures++;

  // Move traveler well clear and confirm ghost unfreezes to solid
  traveler.x += 120;
  traveler.y -= 120;
  store.update(TUNING.FIXED_DT, traveler);
  if (added.some((s) => s.ghost)) {
    ghostUnfreezeFailures++;
  }
}

// ---------------------------------------------------------------------------
// Class D: 5,000 fade-out under resting ball trials
// ---------------------------------------------------------------------------
const CLASS_D_TRIALS = 5_000;
for (let i = 0; i < CLASS_D_TRIALS; i++) {
  totalTrials++;
  const store = new RibbonStore();
  const yFloor = 500;
  const traveler = makeTraveler(300, yFloor - R_SUM - 0.5, 0, 0);
  store.beginStroke({ x: 200, y: yFloor }, { x: 200, y: yFloor }, 0);
  store.addPoint({ x: 400, y: yFloor }, { x: 400, y: yFloor }, traveler);

  // Fast-forward segment age near maxAge
  for (const s of store.segments) s.age = TUNING.RIBBON_MAX_AGE - 0.04;

  for (let step = 0; step < 12; step++) {
    store.update(TUNING.FIXED_DT, traveler);
    stepPhysics(traveler, store.segments, [], [], null, TUNING.FIXED_DT, {
      cruiseControl: false,
      checkBoundaries: false,
      simTimeS: step * TUNING.FIXED_DT,
    });
  }

  // Segments must have expired and ball must now be falling cleanly downward
  if (store.segments.length !== 0 || traveler.vy <= 0 || !Number.isFinite(traveler.y)) {
    fadeAnomalyFailures++;
  }
}

// ---------------------------------------------------------------------------
// Class E: 5,000 multi-Hz (60/90/120/144 Hz + 16–70ms spikes) resting jitter RMS
// ---------------------------------------------------------------------------
const CLASS_E_TRIALS = 5_000;
const refreshRates = [60, 90, 120, 144];
for (let i = 0; i < CLASS_E_TRIALS; i++) {
  totalTrials++;
  const hz = refreshRates[i % refreshRates.length];
  const baseFrameDt = 1 / hz;

  // Multi-segment horizontal chain (10u spacing, testing vertex-normal smoothing)
  const segs: RibbonSegment[] = [];
  const yFloor = 600;
  for (let k = 0; k < 40; k++) {
    segs.push({
      id: k + 1,
      strokeId: 1,
      ax: 100 + k * TUNING.MIN_SEGMENT_DIST,
      ay: yFloor,
      bx: 100 + (k + 1) * TUNING.MIN_SEGMENT_DIST,
      by: yFloor,
      age: 0,
      ghost: false,
      touched: false,
    });
  }

  // Ball rolling gently along flat chain (tests ghost-vertex hops + resting stability)
  const traveler = makeTraveler(160, yFloor - R_SUM, 180, 0);
  let acc = 0;
  let simTime = 0;
  const renderedYs: number[] = [];

  for (let frame = 0; frame < 30; frame++) {
    // Inject random 16–70ms spike on 15% of frames
    const rawDt = rand() < 0.15 ? 0.016 + rand() * 0.054 : baseFrameDt;
    const clampedDt = Math.min(TUNING.MAX_FRAME_DT, rawDt);
    acc += clampedDt;
    while (acc >= TUNING.FIXED_DT) {
      stepPhysics(traveler, segs, [], [], null, TUNING.FIXED_DT, {
        cruiseControl: false,
        checkBoundaries: false,
        simTimeS: simTime,
      });
      simTime += TUNING.FIXED_DT;
      acc -= TUNING.FIXED_DT;
    }
    const alpha = acc / TUNING.FIXED_DT;
    const interpY = traveler.prevY + alpha * (traveler.y - traveler.prevY);
    if (frame >= 5) renderedYs.push(interpY);
  }

  const meanY = renderedYs.reduce((a, b) => a + b, 0) / renderedYs.length;
  const variance =
    renderedYs.reduce((sum, y) => sum + (y - meanY) * (y - meanY), 0) / renderedYs.length;
  const rms = Math.sqrt(variance);
  if (rms > worstRestingRms) worstRestingRms = rms;
}

// ---------------------------------------------------------------------------
// Class F: 5,000 Open-Sky Stratosphere (-1200u) High-Velocity Stress Trials (D017)
// ---------------------------------------------------------------------------
const CLASS_F_TRIALS = 5_000;
for (let i = 0; i < CLASS_F_TRIALS; i++) {
  totalTrials++;
  const startY = -420 + rand() * 460; // [-420u, +40u]
  const startVy = -100 - rand() * 1300; // [-1400, -100] u/s
  const traveler = makeTraveler(200, startY, TUNING.BASE_VX, startVy);
  let returnedBelowZero = false;

  for (let s = 0; s < 420; s++) {
    const res = stepPhysics(traveler, [], [], [], null, TUNING.FIXED_DT, {
      cruiseControl: true,
      useLaunchRamp: false,
      checkBoundaries: true,
      simTimeS: s * TUNING.FIXED_DT,
    });
    if (res.boundaryDeath === 'ceiling') ceilingDeathFailures++;
    if (traveler.y < TUNING.OPEN_SKY_MAX_Y - 1e-6 || !Number.isFinite(traveler.y)) {
      softCapViolationFailures++;
    }
    const spd = Math.hypot(traveler.vx, traveler.vy);
    if (spd > TUNING.MAX_SPEED + 1e-3 || !Number.isFinite(spd)) {
      maxSpeedViolations++;
    }
    if (traveler.y >= 0 && traveler.vy > 0) {
      returnedBelowZero = true;
      break;
    }
  }
  if (!returnedBelowZero && traveler.y < 0) softReturnFailures++;
}

// ---------------------------------------------------------------------------
// Class G: D023 True Climb (<=80 deg), Half-Pipe Roll-Back (>=82 deg), Smooth vs Jagged & 960u Snake
// ---------------------------------------------------------------------------
const buildPolylineSegs = (pts: Array<{ x: number; y: number }>, strokeId = 99): RibbonSegment[] => {
  const segs: RibbonSegment[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    segs.push({
      id: i + 1,
      strokeId,
      ax: pts[i].x,
      ay: pts[i].y,
      bx: pts[i + 1].x,
      by: pts[i + 1].y,
      len: Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y),
      age: 0,
      ghost: false,
      touched: false,
    });
  }
  return segs;
};

// G1: Smooth climb up to ~78 deg
const climbPts: Array<{ x: number; y: number }> = [
  { x: 60, y: 700 },
  { x: 130, y: 700 },
  { x: 200, y: 700 },
];
const climbR = 260;
for (let deg = 4; deg <= 78; deg += 4) {
  const rad = (deg * Math.PI) / 180;
  climbPts.push({ x: 200 + climbR * Math.sin(rad), y: 700 - climbR * (1 - Math.cos(rad)) });
}
const climbSegs = buildPolylineSegs(climbPts, 101);
const climbTrav = makeTraveler(110, 700 - R_SUM, 460, 0);
let climbMinY = climbTrav.y;
let climbMinVy = 0;
let climbMinVx = climbTrav.vx;
for (let s = 0; s < 180; s++) {
  stepPhysics(climbTrav, climbSegs, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: true,
    useLaunchRamp: false,
    checkBoundaries: false,
    simTimeS: s * TUNING.FIXED_DT,
  });
  if (climbTrav.y < climbMinY) climbMinY = climbTrav.y;
  if (climbTrav.vy < climbMinVy) climbMinVy = climbTrav.vy;
  if (climbTrav.vx < climbMinVx) climbMinVx = climbTrav.vx;
}
const climbRiseU = Math.round(700 - R_SUM - climbMinY);
const climb80DegOk = climbRiseU >= 180 && climbMinVy < -100 && climbMinVx >= 0;

// G2: Half-pipe >=82 deg near-vertical wall rebound & momentum-preserving roll-back
const pipePts: Array<{ x: number; y: number }> = [];
const pipeR = 220;
for (let deg = -68; deg <= 86; deg += 4) {
  const rad = (deg * Math.PI) / 180;
  pipePts.push({ x: 400 + pipeR * Math.sin(rad), y: 700 - pipeR * (1 - Math.cos(rad)) });
}
// Tall ~88 deg near-vertical half-pipe wall extension at the right end
const lastPipe = pipePts[pipePts.length - 1];
pipePts.push(
  { x: lastPipe.x + 4, y: lastPipe.y - 120 },
  { x: lastPipe.x + 8, y: lastPipe.y - 240 },
);
const pipeSegs = buildPolylineSegs(pipePts, 102);
const pipeTrav = makeTraveler(360, 700 - R_SUM, 520, 0);
let pipeMinVx = pipeTrav.vx;
let sawNegative = false;
let pipeMaxVxAfterRollback = -999;
for (let s = 0; s < 540; s++) {
  stepPhysics(pipeTrav, pipeSegs, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: true,
    useLaunchRamp: false,
    checkBoundaries: false,
    simTimeS: s * TUNING.FIXED_DT,
  });
  if (pipeTrav.vx < pipeMinVx) pipeMinVx = pipeTrav.vx;
  if (pipeTrav.vx < -100) sawNegative = true;
  if (sawNegative && pipeTrav.vx > pipeMaxVxAfterRollback) {
    pipeMaxVxAfterRollback = pipeTrav.vx;
  }
}
const halfPipeRollbackOk = sawNegative && pipeMinVx < -120 && pipeMaxVxAfterRollback > 180;

// G3: Smoothness acceleration vs jagged line scrub
const smoothPts: Array<{ x: number; y: number }> = [];
const jaggedPts: Array<{ x: number; y: number }> = [];
for (let i = 0; i <= 90; i++) {
  const x = 100 + i * 20;
  // Gentle concave parabolic surf curve (~0 deg flat gliding smoothly into an ~8 deg rise)
  const lift = i <= 15 ? 0 : Math.pow((i - 15) / 75, 1.6) * 75;
  smoothPts.push({ x, y: 500 - lift });
  jaggedPts.push({ x, y: 500 + (i % 2 === 0 ? -4.5 : 4.5) });
}
const smoothSegs = buildPolylineSegs(smoothPts, 103);
const jaggedSegs = buildPolylineSegs(jaggedPts, 104);
const smoothTrav = makeTraveler(120, 500 - R_SUM, 460, 0);
const jaggedTrav = makeTraveler(120, 495.5 - R_SUM, 460, 0);
let smoothPeakVx = smoothTrav.vx;
for (let s = 0; s < 240; s++) {
  stepPhysics(smoothTrav, smoothSegs, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: true,
    useLaunchRamp: false,
    checkBoundaries: false,
    simTimeS: s * TUNING.FIXED_DT,
  });
  if (smoothTrav.vx > smoothPeakVx) smoothPeakVx = smoothTrav.vx;
  stepPhysics(jaggedTrav, jaggedSegs, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: true,
    useLaunchRamp: false,
    checkBoundaries: false,
    simTimeS: s * TUNING.FIXED_DT,
  });
}
const downhillSegs = buildPolylineSegs(
  Array.from({ length: 85 }, (_, i) => ({ x: 100 + i * 25, y: 300 + i * 8.5 })),
  105,
);
const downTrav = makeTraveler(125, 300 + 8.5 - R_SUM - 2, 480, 160);
let downhillPeakVx = downTrav.vx;
for (let s = 0; s < 240; s++) {
  stepPhysics(downTrav, downhillSegs, [], [], null, TUNING.FIXED_DT, {
    cruiseControl: true,
    useLaunchRamp: false,
    checkBoundaries: false,
    simTimeS: s * TUNING.FIXED_DT,
  });
  if (downTrav.vx > downhillPeakVx) downhillPeakVx = downTrav.vx;
}
const smoothVsJaggedOk =
  smoothPeakVx >= 640 &&
  downhillPeakVx >= 750 &&
  smoothPeakVx - jaggedTrav.vx >= 150;

// G4: Long sweeping 960u / 2.8s snake ribbon
const longStore = new RibbonStore();
const farTrav = makeTraveler(50, 420, 460, 0);
longStore.beginStroke({ x: 100, y: 500 }, { x: 100, y: 500 }, 0);
for (let x = 140; x <= 980; x += 40) {
  longStore.addPoint({ x, y: 500 - Math.sin((x - 100) * 0.004) * 90 }, { x, y: 500 }, farTrav);
}
const longStroke = Array.from(longStore.strokes.values())[0];
const arcBeforeFade = longStroke ? longStroke.arcLength : 0;
longStore.update(2.2, farTrav);
const segsAt22s = longStore.segments.length;
longStore.update(0.7, farTrav);
const segsAt29s = longStore.segments.length;
const longSnakeRibbonOk =
  arcBeforeFade >= 850 && segsAt22s > 0 && segsAt29s === 0;

const d023Passed = climb80DegOk && halfPipeRollbackOk && smoothVsJaggedOk && longSnakeRibbonOk;

const elapsedMs = Math.round(performance.now() - tStart);
const passed =
  totalTrials === 100_000 &&
  tunnelingFailures === 0 &&
  spawnOverlapDeltaVFailures === 0 &&
  ghostUnfreezeFailures === 0 &&
  fadeAnomalyFailures === 0 &&
  maxSpeedViolations === 0 &&
  worstRestingRms <= 0.5 &&
  ceilingDeathFailures === 0 &&
  softCapViolationFailures === 0 &&
  softReturnFailures === 0 &&
  d023Passed;

const report = {
  gate: "H2'",
  seed: SEED,
  totalTrials,
  breakdown: {
    classA_highSpeedSwept: CLASS_A_TRIALS,
    classB_fastHeadFlicks: CLASS_B_TRIALS,
    classC_spawnOverlaps: CLASS_C_TRIALS,
    classD_fadeUnderResting: CLASS_D_TRIALS,
    classE_multiHzJitter: CLASS_E_TRIALS,
    classF_openSkySoftCeiling: CLASS_F_TRIALS,
  },
  metrics: {
    tunnelingFailures,
    spawnOverlapDeltaVFailures,
    maxSpawnDeltaV: Number(maxSpawnDeltaV.toFixed(4)),
    ghostUnfreezeFailures,
    fadeAnomalyFailures,
    maxSpeedViolations,
    worstRestingRms: Number(worstRestingRms.toFixed(6)),
    ceilingDeathFailures,
    softCapViolationFailures,
    softReturnFailures,
    elapsedMs,
  },
  d023Checks: {
    climb80DegOk,
    climbRiseU,
    climbMinVy: Number(climbMinVy.toFixed(1)),
    halfPipeRollbackOk,
    pipeMinVx: Number(pipeMinVx.toFixed(1)),
    pipeMaxVxAfterRollback: Number(pipeMaxVxAfterRollback.toFixed(1)),
    smoothVsJaggedOk,
    smoothPeakVx: Number(smoothPeakVx.toFixed(1)),
    downhillPeakVx: Number(downhillPeakVx.toFixed(1)),
    jaggedFinalVx: Number(jaggedTrav.vx.toFixed(1)),
    longSnakeRibbonOk,
    arcBeforeFade: Number(arcBeforeFade.toFixed(1)),
    segsAt22s,
    segsAt29s,
    d023Passed,
  },
  thresholds: {
    tunnelingFailures: 0,
    maxSpawnDeltaV: '<= 50 u/s',
    worstRestingRms: '<= 0.5 u RMS',
  },
  passed,
};

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../test-results');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'h2-results.json'), JSON.stringify(report, null, 2));

console.log(JSON.stringify(report, null, 2));
if (!passed) {
  console.error("H2' FAILED");
  process.exit(1);
}
console.log("H2' PASSED (100,000 seeded trials)");
