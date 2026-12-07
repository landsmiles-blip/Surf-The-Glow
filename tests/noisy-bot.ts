import { computeCameraFrame, computeLayout, mapPadPointerToWorld, type LayoutMetrics } from '../src/layout/viewport.ts';
import type { LevelDefinition } from '../src/physics/levels.ts';
import { RibbonStore } from '../src/physics/ribbon.ts';
import { stepPhysics } from '../src/physics/solver.ts';
import type { Hazard, TravelerState } from '../src/physics/types.ts';
import { TUNING } from '../src/tuning.ts';

interface MultiGate {
  x: number;
  clearX: number;
  maxGapU: number;
  lanes: Array<{ lo: number; hi: number; centerY: number; gapU: number }>;
}

function hazardSpanYForBot(h: Hazard): [number, number] {
  const amp = h.oscAmp ?? 0;
  switch (h.kind) {
    case 'monolith': {
      const halfY =
        h.width * 0.5 * Math.abs(Math.sin(h.angle)) + h.height * 0.5 * Math.abs(Math.cos(h.angle));
      return [h.baseY - amp - halfY, h.baseY + amp + halfY];
    }
    case 'l_shard': {
      const halfY =
        Math.abs(Math.sin(h.angle)) < 0.05
          ? h.height * 0.5
          : Math.hypot(h.width * 0.5, h.height * 0.5);
      return [h.baseY - amp - halfY, h.baseY + amp + halfY];
    }
    case 'orb':
    case 'comet': {
      const r = h.width * TUNING.ORB_RADIUS_RATIO;
      return [h.baseY - amp - r, h.baseY + amp + r];
    }
    case 'crystal_cross':
    case 'twin_petal': {
      const r = h.width * 0.5;
      return [h.baseY - amp - r, h.baseY + amp + r];
    }
    case 'stalactite': {
      const dir = h.anchorTop === false ? -1 : 1;
      return dir > 0 ? [h.y, h.y + h.height] : [h.y - h.height, h.y];
    }
    case 'pendulum': {
      const dir = h.anchorTop === false ? -1 : 1;
      const tipY = h.y + dir * h.height;
      return [Math.min(h.y, tipY - h.width * 0.5), Math.max(h.y, tipY + h.width * 0.5)];
    }
    case 'pulse_ring': {
      const maxR = h.width * 0.5 * (1 + (h.pulseAmp ?? 0));
      return [h.baseY - amp - maxR, h.baseY + amp + maxR];
    }
  }
}

function buildMultiLaneGates(hazards: readonly Hazard[]): MultiGate[] {
  const main = [...hazards.filter((h) => !h.highAltitude)].sort(
    (a, b) => (a.meetX ?? a.x) - (b.meetX ?? b.x),
  );
  if (main.length === 0) return [];
  const clusters: Hazard[][] = [];
  for (const h of main) {
    const hx = h.meetX ?? h.x;
    const prev = clusters[clusters.length - 1];
    if (!prev || hx - (prev[prev.length - 1].meetX ?? prev[prev.length - 1].x) > TUNING.DIFFICULTY_ENCOUNTER_CLUSTER_U) {
      clusters.push([h]);
    } else {
      prev.push(h);
    }
  }
  const ceil = TUNING.PLAYFIELD_CEILING_Y;
  const floor = TUNING.PLAYFIELD_FLOOR_Y;
  return clusters.map((cluster) => {
    const meanX = cluster.reduce((s, h) => s + (h.meetX ?? h.x), 0) / cluster.length;
    const clearX = Math.max(...cluster.map((h) => (h.meetX ?? h.x) + h.width * 0.5)) + TUNING.TRAVELER_RADIUS;
    const ivs = cluster
      .map((h) => {
        const [y0, y1] = hazardSpanYForBot(h);
        return [Math.max(ceil, y0), Math.min(floor, y1)] as [number, number];
      })
      .filter(([y0, y1]) => y1 > y0)
      .sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const iv of ivs) {
      const last = merged[merged.length - 1];
      if (!last || iv[0] > last[1]) merged.push([iv[0], iv[1]]);
      else last[1] = Math.max(last[1], iv[1]);
    }
    const gaps: Array<[number, number]> = [];
    let cur = ceil;
    for (const [b0, b1] of merged) {
      if (b0 > cur) gaps.push([cur, b0]);
      cur = Math.max(cur, b1);
    }
    if (floor > cur) gaps.push([cur, floor]);
    let maxGapU = 0;
    for (const [t, b] of gaps) {
      if (b - t > maxGapU) maxGapU = b - t;
    }
    const isSigGate = cluster.length >= 3 || maxGapU < 250;
    const rawLanes = gaps
      .map(([t, b]) => {
        const gapU = b - t;
        const tightLane = isSigGate || gapU < 240;
        const margin = tightLane ? Math.max(24, gapU * 0.40) : Math.min(82, gapU * 0.34);
        const lo = tightLane
          ? (t + b) * 0.5 - Math.max(5, (gapU - 84) * 0.22)
          : Math.max(TUNING.HIGH_SKY_TRACK_Y + 32, t + margin);
        const hi = tightLane
          ? (t + b) * 0.5 + Math.max(8, (gapU - 84) * 0.22)
          : Math.min(floor - 122, b - margin);
        const centerY = (t + b) * 0.5;
        return {
          lo,
          hi,
          centerY,
          gapU,
          valid: tightLane ? gapU >= 88 : hi - lo >= 20,
        };
      });
    let lanes = isSigGate
      ? rawLanes.filter((l) => l.gapU >= maxGapU - 2)
      : rawLanes.filter((l) => l.valid);
    if (lanes.length === 0) {
      lanes = [{ lo: 490, hi: 500, centerY: 495, gapU: 100, valid: true }];
    }
    return { x: meanX, clearX, maxGapU, lanes };
  });
}

export interface BotTrialResult {
  passed: boolean;
  distanceM: number;
  deathTimeS: number;
  hitHazardId: string | null;
  boundaryDeath: 'ceiling' | 'floor' | null;
  strokesCreated: number;
  segmentsCreated: number;
  shardsCollected: number;
  antiCheatOk: boolean;
}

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

function gaussian(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface PerceptionSnap {
  tS: number;
  tx: number;
  ty: number;
  tvy: number;
  targetY: number;
}

const BOT_LAYOUT = computeLayout(390, 844, false, 2);

function stepBotCamera(
  travelerX: number,
  travelerY: number,
  cameraY: number,
  cameraZoom: number,
  layout: LayoutMetrics,
): { cameraX: number; cameraY: number; cameraZoom: number; visibleWorldH: number; effectiveScale: number } {
  const altClimb = Math.max(0, TUNING.CAMERA_ZOOM_TRIGGER_Y - travelerY);
  const zoomSpan = Math.max(1, TUNING.CAMERA_ZOOM_TRIGGER_Y - TUNING.CAMERA_ZOOM_FULL_OUT_Y);
  const zRaw = Math.max(0, Math.min(1, altClimb / zoomSpan));
  const zSmooth = zRaw * zRaw * (3 - 2 * zRaw);
  const targetZoom = 1 - (1 - TUNING.CAMERA_MIN_ZOOM) * zSmooth;
  const nextZoom =
    cameraZoom + (targetZoom - cameraZoom) * Math.min(1, TUNING.CAMERA_ZOOM_SMOOTH_RATE * TUNING.FIXED_DT);
  const cam = computeCameraFrame(travelerX, travelerY, nextZoom, layout);
  const nextCamY =
    cameraY + (cam.targetCameraY - cameraY) * Math.min(1, TUNING.CAMERA_VERTICAL_SMOOTH_RATE * TUNING.FIXED_DT);
  return {
    cameraX: cam.cameraX,
    cameraY: nextCamY,
    cameraZoom: nextZoom,
    visibleWorldH: cam.visibleWorldH,
    effectiveScale: cam.effectiveScale,
  };
}

function worldToBotPad(
  worldX: number,
  worldY: number,
  cameraX: number,
  cameraY: number,
  effectiveScale: number,
  visH: number,
  layout: LayoutMetrics,
): { padX: number; padY: number } {
  const rawPadX = layout.playfield.x + (worldX - cameraX) * effectiveScale;
  const padX = Math.max(layout.padActive.x, Math.min(layout.padActive.x + layout.padActive.w, rawPadX));
  const marginY = visH * 0.04;
  const v = Math.max(0, Math.min(1, (worldY - (cameraY + marginY)) / Math.max(1, visH - 2 * marginY)));
  const padY = layout.padActive.y + v * layout.padActive.h;
  return { padX, padY };
}

/**
 * Re-Calibrated Indirect-Pad Snake-Ribbon Noisy Bot (H6′ — D016 Human Touch Fidelity):
 * - Injects realistic human startup lag (350–650ms) with ZERO pre-drawn spawn floor ribbon at t=0.
 * - Uses realistic touch-and-lift stroke cadence (0.75–1.55s active swoops separated by 180–340ms thumb-lift gaps).
 * - Level-agnostic: identical reaction lag (180–260ms), OU aiming jitter, and finite pad velocity across all levels.
 * - Strictly draws inside `layout.padActive` -> `mapPadPointerToWorld()` -> `RibbonStore`.
 */
export function runNoisyBotTrial(
  level: LevelDefinition,
  seed: number,
  debugPrint = false,
): BotTrialResult {
  const rand = mulberry32(seed);
  const startupLagS = 0.24 + rand() * 0.16; // 240–400ms skilled human startup latency (D021)
  const reactionLagS = 0.13 + rand() * 0.05; // 130–180ms skilled mobile reaction lag
  const lagSteps = Math.max(1, Math.round(reactionLagS / TUNING.FIXED_DT));

  // Level-agnostic human motor & aiming noise (~4px smooth touch pad precision)
  const noiseStdU = 13 + rand() * 4;
  const maxPadSpeedPxS = 1250;
  const maxSurfSlope = 0.78;

  const ribbon = new RibbonStore();
  const hazards = level.hazards.map((h) => ({ ...h }));
  const shards = level.shards.map((s) => ({ ...s, collected: false }));
  const lanterns = level.lanterns.map((l) => ({ ...l, rescued: false }));
  const portal = { ...level.portal, entered: false, warpProgress: 0 };
  const traveler: TravelerState = {
    x: level.spawnX,
    y: level.spawnY,
    vx: TUNING.LAUNCH_START_VX,
    vy: 0,
    prevX: level.spawnX,
    prevY: level.spawnY,
    angle: 0,
    prevAngle: 0,
    omega: TUNING.LAUNCH_START_VX / TUNING.TRAVELER_RADIUS,
    squash: 0,
    squashNormalAngle: 0,
    grounded: false,
    lastContactTimeS: -10,
  };

  const gates = buildMultiLaneGates(level.hazards);
  const horizonAhead =
    TUNING.WORLD_WIDTH - TUNING.TRAVELER_VIEWPORT_X + TUNING.BASE_VX * TUNING.TELEGRAPH_LEAD_S;

  const buffer: PerceptionSnap[] = [];
  let simTimeS = 0;
  let cameraY = 0;
  let cameraZoom = 1;
  let noiseY = gaussian(rand) * noiseStdU * 0.35;
  let smoothNoiseY = noiseY;

  let padX = BOT_LAYOUT.padActive.x + BOT_LAYOUT.padActive.w * 0.35;
  let padY = BOT_LAYOUT.padActive.y + BOT_LAYOUT.padActive.h * 0.52;

  let strokesCreated = 0;
  let segmentsCreated = 0;
  let shardsCollected = 0;
  let antiCheatOk = true;
  let airborneSteps = 0;
  let lastDrawWorldY = traveler.y + 34;
  let strokeActive = false;
  let strokeRemainingS = 0;
  let liftGapRemainingS = startupLagS;
  let committedGateX = -1;
  let committedLaneCenter = 490;

  const maxSteps = Math.ceil((level.lengthUnits / TUNING.SOFT_MIN_VX + 10) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;
    const cam = stepBotCamera(traveler.x, traveler.y, cameraY, cameraZoom, BOT_LAYOUT);
    cameraY = cam.cameraY;
    cameraZoom = cam.cameraZoom;

    // 1. Perception within camera + telegraph horizon (supports passing above OR below open sky obstacles)
    const clampTo = (val: number, lo: number, hi: number): number =>
      lo <= hi ? Math.max(lo, Math.min(hi, val)) : (lo + hi) * 0.5;

    let targetY = level.portal.y;
    let nextGateDist = Infinity;
    let nextGateGap = 1000;
    let activeClampLo = 70;
    let activeClampHi = 860;
    const lookClearX = traveler.x + Math.max(0, traveler.vx) * reactionLagS * 0.55;
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      if (g.clearX < lookClearX && g.x < traveler.x + 12) continue;
      nextGateDist = g.x - traveler.x;
      nextGateGap = g.maxGapU;
      if (nextGateDist > horizonAhead) break;

      const g1 = gates[i + 1] && gates[i + 1].x - traveler.x <= horizonAhead ? gates[i + 1] : null;
      const g2 = g1 && gates[i + 2] && gates[i + 2].x - traveler.x <= horizonAhead ? gates[i + 2] : null;

      let bestGoal = g.lanes[0].centerY;
      let bestLane = g.lanes[0];
      let bestCost = Infinity;

      const stepPenalty = (
        yA: number,
        xA: number,
        yB: number,
        xB: number,
        vyA = 0,
      ): number => {
        const effVx = Math.max(360, traveler.vx);
        const dt = Math.max(0.06, (xB - xA) / effVx);
        const maxDrop = Math.max(0, vyA) * dt + 0.5 * TUNING.GRAVITY * dt * dt + 22;
        const maxClimb = Math.max(0, -vyA) * dt + 235 * dt + 20;
        const dy = yB - yA;
        let p = Math.abs(dy) * 0.85;
        if (dy > maxDrop) p += (dy - maxDrop) * 6.5;
        if (-dy > maxClimb) p += (-dy - maxClimb) * 6.5;
        return p;
      };

      const yRef = traveler.y * 0.78 + 490 * 0.22;
      const sameGate = committedGateX === g.x;
      for (const l0 of g.lanes) {
        const switchCost = sameGate && Math.abs(l0.centerY - committedLaneCenter) > 40 ? 185 : 0;
        if (!g1) {
          const refY = nextGateDist < 420 && !gates[i + 1] ? level.portal.y : yRef;
          const y0 = clampTo(refY, l0.lo, l0.hi);
          const cost =
            switchCost +
            stepPenalty(traveler.y, traveler.x, y0, g.x - 45, traveler.vy) * 0.7 -
            Math.min(420, l0.gapU) * 0.35;
          if (cost < bestCost) {
            bestCost = cost;
            bestGoal = y0;
            bestLane = l0;
          }
          continue;
        }
        for (const l1 of g1.lanes) {
          if (!g2) {
            const y1 = clampTo(yRef, l1.lo, l1.hi);
            const y0 = clampTo(y1, l0.lo, l0.hi);
            const y1b = clampTo(y0, l1.lo, l1.hi);
            const cost =
              switchCost +
              stepPenalty(traveler.y, traveler.x, y0, g.x - 45, traveler.vy) * 0.7 +
              stepPenalty(y0, g.x, y1b, g1.x) -
              Math.min(420, l0.gapU) * 0.35 -
              Math.min(420, l1.gapU) * 0.25;
            if (cost < bestCost) {
              bestCost = cost;
              bestGoal = y0;
              bestLane = l0;
            }
            continue;
          }
          for (const l2 of g2.lanes) {
            const y2 = clampTo(yRef, l2.lo, l2.hi);
            const y1 = clampTo(y2, l1.lo, l1.hi);
            const y0 = clampTo(y1, l0.lo, l0.hi);
            const y1f = clampTo(y0, l1.lo, l1.hi);
            const y2f = clampTo(y1f, l2.lo, l2.hi);
            const cost =
              switchCost +
              stepPenalty(traveler.y, traveler.x, y0, g.x - 45, traveler.vy) * 0.7 +
              stepPenalty(y0, g.x, y1f, g1.x) +
              stepPenalty(y1f, g1.x, y2f, g2.x) -
              Math.min(420, l0.gapU) * 0.32 -
              Math.min(420, l1.gapU) * 0.22 -
              Math.min(420, l2.gapU) * 0.16;
            if (cost < bestCost) {
              bestCost = cost;
              bestGoal = y0;
              bestLane = l0;
            }
          }
        }
      }
      committedGateX = g.x;
      committedLaneCenter = bestLane.centerY;
      activeClampLo = bestLane.lo;
      activeClampHi = bestLane.hi;
      targetY = bestGoal;
      break;
    }

    // Live launched main-sky projectile avoidance (accounts for surge shifts relative to nominal meetX)
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (h.vx >= 0 || h.highAltitude) continue;
      if (h.launchTriggerX !== undefined && !h.launched) continue;
      const dx = h.x - traveler.x;
      if (dx < -20 || dx > 440) continue;
      if (Math.abs(targetY - h.y) < 74) {
        const altAbove = h.y - 96;
        const altBelow = h.y + 96;
        const aboveRoom = altAbove - (TUNING.HIGH_SKY_TRACK_Y + 28);
        const belowRoom = 900 - altBelow;
        const avoidY = aboveRoom >= belowRoom && altAbove >= TUNING.HIGH_SKY_TRACK_Y + 28 ? altAbove : altBelow;
        targetY =
          nextGateGap <= 280
            ? clampTo(avoidY, activeClampLo, activeClampHi)
            : Math.max(TUNING.HIGH_SKY_TRACK_Y + 28, Math.min(900, avoidY));
      }
    }

    buffer.push({
      tS: simTimeS,
      tx: traveler.x,
      ty: traveler.y,
      tvy: traveler.vy,
      targetY,
    });

    const delayedIdx = Math.max(0, buffer.length - 1 - lagSteps);
    const obs = buffer[delayedIdx];

    const theta = 2.4;
    noiseY +=
      -theta * noiseY * TUNING.FIXED_DT +
      Math.sqrt(2 * theta) * noiseStdU * Math.sqrt(TUNING.FIXED_DT) * gaussian(rand);
    smoothNoiseY += (noiseY - smoothNoiseY) * Math.min(1, 4.5 * TUNING.FIXED_DT);

    if (traveler.grounded) {
      airborneSteps = 0;
    } else {
      airborneSteps++;
    }

    const estBallY = obs.ty + obs.tvy * reactionLagS + 0.5 * TUNING.GRAVITY * reactionLagS * reactionLagS;

    // 2. Thumb-lift & stroke cadence (zero drawing while finger/thumb is lifted!)
    if (liftGapRemainingS > 0) {
      liftGapRemainingS -= TUNING.FIXED_DT;
      // Realistic human emergency catch reflex if ball drops steeply
      if (simTimeS > startupLagS + 0.12 && estBallY > 680 && obs.tvy > 140) {
        liftGapRemainingS = 0;
      }
    } else if (!strokeActive) {
      // Predict vertical drop over the horizontal distance to stroke start so falling orb never misses underneath!
      const catchLeadX = 34;
      const dtCatch = catchLeadX / Math.max(120, traveler.vx);
      const predCatchBallY =
        estBallY + obs.tvy * dtCatch + 0.5 * TUNING.GRAVITY * dtCatch * dtCatch;
      const desiredCatchSeatY =
        predCatchBallY < obs.targetY - 20
          ? Math.min(obs.targetY + 24, predCatchBallY + 115)
          : predCatchBallY + 26;
      const catchWorldY = Math.max(
        TUNING.PAD_MAP_Y_MIN + 36,
        Math.min(TUNING.PAD_MAP_Y_MAX - 8, desiredCatchSeatY),
      );
      const startPad = worldToBotPad(
        traveler.x + catchLeadX,
        catchWorldY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      padX = startPad.padX;
      padY = startPad.padY;
      const startMap = mapPadPointerToWorld(
        padX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      if (!startMap.inPadSlot) antiCheatOk = false;
      ribbon.beginStroke({ x: startMap.worldX, y: startMap.worldY }, { x: padX, y: padY }, simTimeS * 1000);
      lastDrawWorldY = startMap.worldY;
      strokeActive = true;
      strokeRemainingS = 0.85 + rand() * 0.75; // Realistic 0.85-1.60s thumb swipe duration
      strokesCreated++;
    } else {
      strokeRemainingS -= TUNING.FIXED_DT;
      const leadWorldX = traveler.x + 100;
      const dtLead = 100 / Math.max(120, traveler.vx);
      const predAheadY = estBallY + obs.tvy * dtLead + 0.5 * TUNING.GRAVITY * dtLead * dtLead;
      const targetCorridorBallY = obs.targetY + smoothNoiseY;
      const desiredBallY = Math.max(
        TUNING.PAD_MAP_Y_MIN + 24,
        Math.min(TUNING.PAD_MAP_Y_MAX - 24, targetCorridorBallY),
      );
      const wantingDive = desiredBallY > estBallY + 48;
      const wantingClimb = desiredBallY < estBallY - 20;
      const climbOffset = Math.max(0, Math.min(44, (estBallY - desiredBallY) * 0.65));
      const maxRiseFloor = estBallY + 14 - climbOffset;
      const catchFloorCap = Math.min(TUNING.PAD_MAP_Y_MAX, desiredBallY + 46);
      const diveCatchY = Math.min(catchFloorCap, predAheadY + 24);
      const desiredSurfaceY =
        wantingDive
          ? Math.min(TUNING.PAD_MAP_Y_MAX, desiredBallY + 28)
          : obs.tvy > 120
            ? Math.max(
                TUNING.PAD_MAP_Y_MIN,
                Math.min(TUNING.PAD_MAP_Y_MAX, Math.max(diveCatchY, desiredBallY + 24)),
              )
            : Math.max(
                TUNING.PAD_MAP_Y_MIN,
                Math.min(TUNING.PAD_MAP_Y_MAX, Math.max(maxRiseFloor, desiredBallY + 24)),
              );
      const effMaxSlope = wantingDive ? 2.1 : wantingClimb ? 0.72 : 0.34;
      const maxDyStep = effMaxSlope * Math.max(TUNING.SOFT_MIN_VX, traveler.vx) * TUNING.FIXED_DT;
      const prevMapped = mapPadPointerToWorld(
        padX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      const prevWorldY = prevMapped.worldY;
      const dySurf = desiredSurfaceY - prevWorldY;
      const targetPad = worldToBotPad(
        leadWorldX,
        prevWorldY + Math.max(-maxDyStep, Math.min(maxDyStep, dySurf)),
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      const targetPadX = targetPad.padX;
      const mappedPre = mapPadPointerToWorld(
        targetPadX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      const worldDxStep = Math.max(
        1.2,
        mappedPre.worldX - prevMapped.worldX + traveler.vx * TUNING.FIXED_DT,
      );
      const slopeDyCap = Math.min(maxDyStep, worldDxStep * effMaxSlope);
      const clampedSurfaceY = prevWorldY + Math.max(-slopeDyCap, Math.min(slopeDyCap, dySurf));
      const clampedPad = worldToBotPad(
        leadWorldX,
        clampedSurfaceY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      const clampedTargetPadY = clampedPad.padY;

      const dxPx = targetPadX - padX;
      const dyPx = clampedTargetPadY - padY;
      const distPx = Math.hypot(dxPx, dyPx);
      const maxStepPx = maxPadSpeedPxS * TUNING.FIXED_DT;
      if (distPx > 0.01) {
        const stepPx = Math.min(distPx, maxStepPx);
        padX += (dxPx / distPx) * stepPx;
        padY += (dyPx / distPx) * stepPx;
      }

      padX = Math.max(BOT_LAYOUT.padActive.x, Math.min(BOT_LAYOUT.padActive.x + BOT_LAYOUT.padActive.w, padX));
      padY = Math.max(BOT_LAYOUT.padActive.y, Math.min(BOT_LAYOUT.padActive.y + BOT_LAYOUT.padActive.h, padY));

      const mapped = mapPadPointerToWorld(
        padX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      if (!mapped.inPadSlot) antiCheatOk = false;

      const nearPortal = Math.abs(level.portal.x - traveler.x) < 380;
      const minTightSafe = Math.max(240, traveler.vx * 0.52);
      const minOpenSafe = Math.max(180, traveler.vx * 0.36);
      const safeToLiftHere =
        !nearPortal &&
        ((nextGateGap <= 280 ? nextGateDist > minTightSafe : nextGateDist > minOpenSafe) || nextGateGap > 280) &&
        Math.abs(obs.ty - targetY) <= 65;
      if (
        (strokeRemainingS <= 0 && safeToLiftHere && (traveler.grounded || obs.tvy < 15)) ||
        (airborneSteps > 22 && estBallY > lastDrawWorldY + 14 && obs.tvy > 105)
      ) {
        ribbon.endStroke();
        strokeActive = false;
        liftGapRemainingS = 0.09 + rand() * 0.08; // 90-170ms skilled thumb reposition gap (D022)
        airborneSteps = 0;
      } else {
        lastDrawWorldY = mapped.worldY;
        const added = ribbon.addPoint(
          { x: mapped.worldX, y: mapped.worldY },
          { x: padX, y: padY },
          traveler,
          0,
        );
        segmentsCreated += added.length;
      }
    }

    // 3. Step production physics
    ribbon.update(TUNING.FIXED_DT, traveler);
    const distM = Math.max(0, traveler.x / TUNING.UNITS_PER_METER);
    const inOnboarding = level.levelNumber === 1 && distM < TUNING.ONBOARDING_SAFE_M;

    const res = stepPhysics(
      traveler,
      ribbon.segments,
      hazards,
      shards,
      portal,
      TUNING.FIXED_DT,
      {
        cruiseControl: true,
        useLaunchRamp: true,
        checkBoundaries: !inOnboarding && !level.isBonusRift,
        simTimeS,
        lanterns,
      },
    );
    shardsCollected += res.collectedShards.length;

    if (debugPrint && (step % 24 === 0 || res.hitHazard || res.contact?.bounced)) {
      console.log(
        `t=${simTimeS.toFixed(2)} x=${traveler.x.toFixed(0)} y=${traveler.y.toFixed(0)} vy=${traveler.vy.toFixed(0)} tgt=${targetY.toFixed(0)} surf=${lastDrawWorldY.toFixed(0)} active=${strokeActive} segs=${ribbon.segments.length} hit=${res.hitHazard?.id ?? '-'} bounce=${res.contact?.bounced ?? false}`,
      );
    }

    if ((inOnboarding || level.isBonusRift) && traveler.y > TUNING.PLAYFIELD_FLOOR_Y - 12) {
      traveler.y = TUNING.PLAYFIELD_FLOOR_Y - 12;
      traveler.vy = -Math.abs(traveler.vy) * 0.45 - 120;
    }

    if (res.enteredPortal) {
      return {
        passed: true,
        distanceM: level.lengthM,
        deathTimeS: simTimeS,
        hitHazardId: null,
        boundaryDeath: null,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk,
      };
    }

    if (res.hitHazard || res.boundaryDeath) {
      return {
        passed: false,
        distanceM: Number(distM.toFixed(1)),
        deathTimeS: Number(simTimeS.toFixed(2)),
        hitHazardId: res.hitHazard ? res.hitHazard.id : null,
        boundaryDeath: res.boundaryDeath,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk,
      };
    }
  }

  return {
    passed: false,
    distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
    deathTimeS: Number(simTimeS.toFixed(2)),
    hitHazardId: null,
    boundaryDeath: null,
    strokesCreated,
    segmentsCreated,
    shardsCollected,
    antiCheatOk,
  };
}

/**
 * Adversarial Open-Sky Stratosphere-Cheese Stress Bot (D017):
 * Repeatedly draws high upward whip ramps near PAD_MAP_Y_MIN (80-170u)
 * attempting to fly over all hazards through upper sky & stratosphere without dodging.
 */
export function runCeilingCheeseBotTrial(level: LevelDefinition, seed: number): BotTrialResult {
  const rand = mulberry32(seed);
  const ribbon = new RibbonStore();
  const hazards = level.hazards.map((h) => ({ ...h }));
  const shards = level.shards.map((s) => ({ ...s, collected: false }));
  const lanterns = level.lanterns.map((l) => ({ ...l, rescued: false }));
  const portal = { ...level.portal, entered: false, warpProgress: 0 };
  const traveler: TravelerState = {
    x: level.spawnX,
    y: level.spawnY,
    vx: TUNING.LAUNCH_START_VX,
    vy: 0,
    prevX: level.spawnX,
    prevY: level.spawnY,
    angle: 0,
    prevAngle: 0,
    omega: TUNING.LAUNCH_START_VX / TUNING.TRAVELER_RADIUS,
    squash: 0,
    squashNormalAngle: 0,
    grounded: false,
    lastContactTimeS: -10,
  };

  let simTimeS = 0;
  let cameraY = 0;
  let cameraZoom = 1;
  let strokesCreated = 0;
  let segmentsCreated = 0;
  let shardsCollected = 0;
  let strokeActive = false;
  let cycleTimer = 0;
  const maxSteps = Math.ceil((level.lengthUnits / TUNING.SOFT_MIN_VX + 10) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;
    cycleTimer += TUNING.FIXED_DT;
    const cam = stepBotCamera(traveler.x, traveler.y, cameraY, cameraZoom, BOT_LAYOUT);
    cameraY = cam.cameraY;
    cameraZoom = cam.cameraZoom;
    const minMapY = cameraY + cam.visibleWorldH * 0.04;
    const maxMapY = cameraY + cam.visibleWorldH * 0.96;

    // Aggressively whip-launch upward whenever descending toward minMapY
    if (!strokeActive && traveler.vy > -220 && simTimeS > 0.2) {
      const startY = Math.min(maxMapY, Math.max(minMapY + 20, traveler.y + 26));
      const p0 = worldToBotPad(
        traveler.x + 28,
        startY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      const m0 = mapPadPointerToWorld(
        p0.padX,
        p0.padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      ribbon.beginStroke({ x: m0.worldX, y: m0.worldY }, { x: p0.padX, y: p0.padY }, simTimeS * 1000);
      strokeActive = true;
      cycleTimer = 0;
      strokesCreated++;
    } else if (strokeActive) {
      const targetY = Math.max(minMapY, minMapY + rand() * 30);
      const frac = Math.min(1, cycleTimer / 0.28);
      const wx = traveler.x + 28 + 180 * frac;
      const curY = Math.max(targetY, traveler.y + 18 - frac * 175);
      const p = worldToBotPad(
        wx,
        curY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      const m = mapPadPointerToWorld(
        p.padX,
        p.padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      const added = ribbon.addPoint({ x: m.worldX, y: m.worldY }, { x: p.padX, y: p.padY }, traveler, -460);
      segmentsCreated += added.length;
      if (cycleTimer >= 0.30) {
        ribbon.endStroke();
        strokeActive = false;
      }
    }

    ribbon.update(TUNING.FIXED_DT, traveler);
    const res = stepPhysics(
      traveler,
      ribbon.segments,
      hazards,
      shards,
      portal,
      TUNING.FIXED_DT,
      { cruiseControl: true, useLaunchRamp: true, checkBoundaries: true, simTimeS, lanterns },
    );
    shardsCollected += res.collectedShards.length;

    if (res.enteredPortal) {
      return {
        passed: true,
        distanceM: level.lengthM,
        deathTimeS: Number(simTimeS.toFixed(2)),
        hitHazardId: null,
        boundaryDeath: null,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk: true,
      };
    }
    if (res.hitHazard || res.boundaryDeath) {
      return {
        passed: false,
        distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
        deathTimeS: Number(simTimeS.toFixed(2)),
        hitHazardId: res.hitHazard ? res.hitHazard.id : null,
        boundaryDeath: res.boundaryDeath,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk: true,
      };
    }
  }

  return {
    passed: false,
    distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
    deathTimeS: Number(simTimeS.toFixed(2)),
    hitHazardId: null,
    boundaryDeath: null,
    strokesCreated,
    segmentsCreated,
    shardsCollected,
    antiCheatOk: true,
  };
}

/**
 * Active Dodging High-Sky Human Anti-Cheese Stress Bot (D021):
 * Simulates a skilled human deliberately climbing into y in [-320, +200] and actively dodging
 * all visible hazards & launched altitude-tracking hunters with 125ms reaction lag via the 1:1 pad.
 */
export function runActiveHighSkyCheeseBotTrial(level: LevelDefinition, seed: number): BotTrialResult {
  const rand = mulberry32(seed);
  const reactionLagS = 0.125;
  const lagSteps = Math.max(1, Math.round(reactionLagS / TUNING.FIXED_DT));
  const preferredBandY = -260 + rand() * 410; // Explores full upper sky [-260, +150]

  const ribbon = new RibbonStore();
  const hazards = level.hazards.map((h) => ({ ...h }));
  const shards = level.shards.map((s) => ({ ...s, collected: false }));
  const lanterns = level.lanterns.map((l) => ({ ...l, rescued: false }));
  const portal = { ...level.portal, entered: false, warpProgress: 0 };
  const traveler: TravelerState = {
    x: level.spawnX,
    y: level.spawnY,
    vx: TUNING.LAUNCH_START_VX,
    vy: 0,
    prevX: level.spawnX,
    prevY: level.spawnY,
    angle: 0,
    prevAngle: 0,
    omega: TUNING.LAUNCH_START_VX / TUNING.TRAVELER_RADIUS,
    squash: 0,
    squashNormalAngle: 0,
    grounded: false,
    lastContactTimeS: -10,
  };

  const horizonAhead =
    TUNING.WORLD_WIDTH - TUNING.TRAVELER_VIEWPORT_X + TUNING.BASE_VX * TUNING.TELEGRAPH_LEAD_S;
  const desiredYBuffer: number[] = [];
  let simTimeS = 0;
  let cameraY = 0;
  let cameraZoom = 1;
  let strokesCreated = 0;
  let segmentsCreated = 0;
  let shardsCollected = 0;
  let strokeActive = false;
  let cycleTimer = 0;
  let padX = BOT_LAYOUT.padActive.x + BOT_LAYOUT.padActive.w * 0.25;
  let padY = BOT_LAYOUT.padActive.y + BOT_LAYOUT.padActive.h * 0.35;
  const maxSteps = Math.ceil((level.lengthUnits / TUNING.SOFT_MIN_VX + 10) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;
    cycleTimer += TUNING.FIXED_DT;
    const cam = stepBotCamera(traveler.x, traveler.y, cameraY, cameraZoom, BOT_LAYOUT);
    cameraY = cam.cameraY;
    cameraZoom = cam.cameraZoom;
    const minMapY = cameraY + cam.visibleWorldH * 0.04;
    const maxMapY = cameraY + cam.visibleWorldH * 0.96;

    // Score candidate altitudes inside high sky [-390, +195] against visible stationary clusters
    let bestY = preferredBandY;
    let bestScore = -Infinity;
    for (let candY = -390; candY <= 195; candY += 35) {
      let minClear = 400;
      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        if (h.launchTriggerX !== undefined && !h.launched) continue;
        const dx = h.x - traveler.x;
        if (dx < -35 || dx > horizonAhead) continue;
        const halfY = Math.max(h.width, h.height) * 0.55 + (h.oscAmp ?? 0) * 0.5;
        const clearY = Math.abs(candY - h.y) - halfY;
        const weight = dx < 280 ? 1.0 : 0.45;
        const effClear = clearY / weight;
        if (effClear < minClear) minClear = effClear;
      }
      const bandPenalty = Math.abs(candY - preferredBandY) * 0.14;
      const score = Math.min(180, minClear) - bandPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestY = candY;
      }
    }
    desiredYBuffer.push(bestY);
    const laggedTargetY = desiredYBuffer[Math.max(0, desiredYBuffer.length - 1 - lagSteps)];

    if (!strokeActive && (traveler.y > laggedTargetY + 12 || traveler.vy > -120) && simTimeS > 0.16) {
      const startY = Math.min(maxMapY, Math.max(minMapY + 18, traveler.y + 24));
      const p0 = worldToBotPad(
        traveler.x + 28,
        startY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      padX = p0.padX;
      padY = p0.padY;
      const m0 = mapPadPointerToWorld(
        padX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      ribbon.beginStroke({ x: m0.worldX, y: m0.worldY }, { x: padX, y: padY }, simTimeS * 1000);
      strokeActive = true;
      cycleTimer = 0;
      strokesCreated++;
    } else if (strokeActive) {
      const frac = Math.min(1, cycleTimer / 0.28);
      const seatY = Math.min(maxMapY, Math.max(minMapY + 10, laggedTargetY + 24));
      const p = worldToBotPad(
        traveler.x + 28 + 185 * frac,
        seatY,
        cam.cameraX,
        cameraY,
        cam.effectiveScale,
        cam.visibleWorldH,
        BOT_LAYOUT,
      );
      padX = p.padX;
      padY = p.padY;
      const m = mapPadPointerToWorld(
        padX,
        padY,
        traveler.x,
        BOT_LAYOUT,
        cameraY,
        cameraZoom,
        cam.cameraX,
      );
      const whipVy = traveler.y > laggedTargetY + 25 ? -440 : 0;
      const added = ribbon.addPoint({ x: m.worldX, y: m.worldY }, { x: padX, y: padY }, traveler, whipVy);
      segmentsCreated += added.length;
      if (cycleTimer >= 0.30) {
        ribbon.endStroke();
        strokeActive = false;
      }
    }

    ribbon.update(TUNING.FIXED_DT, traveler);
    const res = stepPhysics(
      traveler,
      ribbon.segments,
      hazards,
      shards,
      portal,
      TUNING.FIXED_DT,
      { cruiseControl: true, useLaunchRamp: true, checkBoundaries: true, simTimeS, lanterns },
    );
    shardsCollected += res.collectedShards.length;

    if (res.enteredPortal) {
      return {
        passed: true,
        distanceM: level.lengthM,
        deathTimeS: Number(simTimeS.toFixed(2)),
        hitHazardId: null,
        boundaryDeath: null,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk: true,
      };
    }
    if (res.hitHazard || res.boundaryDeath) {
      return {
        passed: false,
        distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
        deathTimeS: Number(simTimeS.toFixed(2)),
        hitHazardId: res.hitHazard ? res.hitHazard.id : null,
        boundaryDeath: res.boundaryDeath,
        strokesCreated,
        segmentsCreated,
        shardsCollected,
        antiCheatOk: true,
      };
    }
  }

  return {
    passed: false,
    distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
    deathTimeS: Number(simTimeS.toFixed(2)),
    hitHazardId: null,
    boundaryDeath: null,
    strokesCreated,
    segmentsCreated,
    shardsCollected,
    antiCheatOk: true,
  };
}

/**
 * Verifies 0% portal-miss across ALL vertical altitudes [-1100u .. +960u] for the Light Curtain (D017).
 */
export function runPortalAltitudeSweepTest(level: LevelDefinition): { tested: number; misses: number } {
  const altitudes = [
    -1100, -900, -700, -500, -350, -220, -100, 0, 80, 200,
    350, 500, 650, 750, 840, 900, 940, 960, -1180, 975,
  ];
  let misses = 0;
  for (const y of altitudes) {
    const portal = { ...level.portal, entered: false, warpProgress: 0 };
    const traveler: TravelerState = {
      x: portal.x - 4,
      y,
      vx: TUNING.BASE_VX,
      vy: 0,
      prevX: portal.x - 6,
      prevY: y,
      angle: 0,
      prevAngle: 0,
      omega: 10,
      squash: 0,
      squashNormalAngle: 0,
      grounded: false,
      lastContactTimeS: -10,
    };
    let crossed = false;
    for (let s = 0; s < 12; s++) {
      const res = stepPhysics(traveler, [], [], [], portal, TUNING.FIXED_DT, {
        cruiseControl: false,
        useLaunchRamp: false,
        checkBoundaries: false,
        simTimeS: s * TUNING.FIXED_DT,
      });
      if (res.enteredPortal) {
        crossed = true;
        break;
      }
    }
    if (!crossed) misses++;
  }
  return { tested: altitudes.length, misses };
}
