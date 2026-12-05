import { computeLayout, mapPadPointerToWorld } from '../src/layout/viewport.ts';
import { computeEncounterCorridors } from '../src/physics/difficulty.ts';
import type { LevelDefinition } from '../src/physics/levels.ts';
import { RibbonStore } from '../src/physics/ribbon.ts';
import { stepPhysics } from '../src/physics/solver.ts';
import type { TravelerState } from '../src/physics/types.ts';
import { TUNING } from '../src/tuning.ts';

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
  const startupLagS = 0.35 + rand() * 0.30; // 350–650ms human startup latency (D016)
  const reactionLagS = 0.18 + rand() * 0.08; // 180–260ms mid-flight reaction lag
  const lagSteps = Math.max(1, Math.round(reactionLagS / TUNING.FIXED_DT));

  // Level-agnostic human motor & aiming noise (~6-7px touch pad jitter alongside startup & lift gaps)
  const noiseStdU = 21 + rand() * 5;
  const maxPadSpeedPxS = 900;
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

  const corridors = computeEncounterCorridors(level.hazards);
  const horizonAhead =
    TUNING.WORLD_WIDTH - TUNING.TRAVELER_VIEWPORT_X + TUNING.BASE_VX * TUNING.TELEGRAPH_LEAD_S;

  const buffer: PerceptionSnap[] = [];
  let simTimeS = 0;
  let noiseY = gaussian(rand) * noiseStdU * 0.35;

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

  const maxSteps = Math.ceil((level.lengthUnits / TUNING.MIN_VX + 8) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;

    // 1. Perception within camera + telegraph horizon (pick intersection of current + next visible sky corridor)
    const laneBounds = (c: (typeof corridors)[number]): [number, number] => {
      if (c.gapU <= 280) return [c.centerY - 12, c.centerY + 12];
      return [c.topBoundY + 95, c.bottomBoundY - 95];
    };
    const clampTo = (val: number, lo: number, hi: number): number =>
      lo <= hi ? Math.max(lo, Math.min(hi, val)) : (lo + hi) * 0.5;

    let targetY = level.portal.y;
    let nextGateDist = Infinity;
    let nextGateGap = 1000;
    for (let i = 0; i < corridors.length; i++) {
      const c = corridors[i];
      if (c.x < traveler.x - 10) continue;
      nextGateDist = c.x - traveler.x;
      nextGateGap = c.gapU;
      if (nextGateDist > horizonAhead) break;
      const [cLo, cHi] = laneBounds(c);
      const next = corridors[i + 1];
      if (next && next.x - traveler.x <= horizonAhead) {
        const [nLo, nHi] = laneBounds(next);
        // Aim smoothly into the future visible lane while staying strictly inside current safe corridor!
        const nextGoal = clampTo(traveler.y, nLo, nHi);
        const curGoal = clampTo(nextGoal, cLo, cHi);
        const lookFrac = Math.max(0, Math.min(1, 1 - nextGateDist / 380));
        targetY = curGoal * (1 - lookFrac * 0.45) + nextGoal * (lookFrac * 0.45);
      } else if (!next && nextGateDist < 420) {
        const curLane = clampTo(level.portal.y, cLo, cHi);
        const blend = Math.max(0, Math.min(1, 1 - nextGateDist / 420));
        targetY = curLane * (1 - blend * 0.72) + level.portal.y * (blend * 0.72);
      } else {
        targetY = clampTo(traveler.y, cLo, cHi);
      }
      break;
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
      const vCatch = Math.max(0, Math.min(1, (catchWorldY - TUNING.PAD_MAP_Y_MIN) / BOT_LAYOUT.mapWorldH));
      const uCatch = Math.max(0.05, Math.min(0.45, (catchLeadX - TUNING.PAD_MAP_REL_X_MIN) / BOT_LAYOUT.mapWorldW));
      padX = BOT_LAYOUT.padActive.x + uCatch * BOT_LAYOUT.padActive.w;
      padY = BOT_LAYOUT.padActive.y + vCatch * BOT_LAYOUT.padActive.h;
      const startMap = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT);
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
      const targetCorridorBallY = obs.targetY + noiseY;
      const desiredBallY = Math.max(
        TUNING.PAD_MAP_Y_MIN + 24,
        Math.min(TUNING.PAD_MAP_Y_MAX - 24, targetCorridorBallY),
      );
      // Smooth glide seat under desired corridor center (~24u below ball center), without diving under upcoming gate floor
      const maxRiseFloor = estBallY + 21 - 52;
      const catchFloorCap = Math.min(TUNING.PAD_MAP_Y_MAX, desiredBallY + 46);
      const diveCatchY = Math.min(catchFloorCap, predAheadY + 24);
      const desiredSurfaceY =
        obs.tvy > 120
          ? Math.max(
              TUNING.PAD_MAP_Y_MIN,
              Math.min(TUNING.PAD_MAP_Y_MAX, Math.max(diveCatchY, desiredBallY + 24)),
            )
          : Math.max(
              TUNING.PAD_MAP_Y_MIN,
              Math.min(TUNING.PAD_MAP_Y_MAX, Math.max(maxRiseFloor, desiredBallY + 24)),
            );
      const maxDyStep = maxSurfSlope * TUNING.MAX_VX * TUNING.FIXED_DT;
      const prevWorldY =
        TUNING.PAD_MAP_Y_MIN + ((padY - BOT_LAYOUT.padActive.y) / BOT_LAYOUT.padActive.h) * BOT_LAYOUT.mapWorldH;
      const dySurf = desiredSurfaceY - prevWorldY;
      const targetSurfaceY = prevWorldY + Math.max(-maxDyStep, Math.min(maxDyStep, dySurf));

      const uDes = Math.max(
        0.06,
        Math.min(0.86, (leadWorldX - (traveler.x + TUNING.PAD_MAP_REL_X_MIN)) / BOT_LAYOUT.mapWorldW),
      );
      const vDes = Math.max(
        0.01,
        Math.min(0.99, (targetSurfaceY - TUNING.PAD_MAP_Y_MIN) / BOT_LAYOUT.mapWorldH),
      );
      const targetPadX = BOT_LAYOUT.padActive.x + uDes * BOT_LAYOUT.padActive.w;
      const targetPadY = BOT_LAYOUT.padActive.y + vDes * BOT_LAYOUT.padActive.h;

      const mappedPre = mapPadPointerToWorld(targetPadX, padY, traveler.x, BOT_LAYOUT);
      const prevMapped = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT);
      const worldDxStep = Math.max(
        1.2,
        mappedPre.worldX - prevMapped.worldX + traveler.vx * TUNING.FIXED_DT,
      );
      const slopeDyCap = Math.min(maxDyStep, worldDxStep * maxSurfSlope);
      const clampedSurfaceY = prevWorldY + Math.max(-slopeDyCap, Math.min(slopeDyCap, dySurf));
      const vDesClamped = Math.max(
        0.01,
        Math.min(0.99, (clampedSurfaceY - TUNING.PAD_MAP_Y_MIN) / BOT_LAYOUT.mapWorldH),
      );
      const clampedTargetPadY = BOT_LAYOUT.padActive.y + vDesClamped * BOT_LAYOUT.padActive.h;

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

      const mapped = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT);
      if (!mapped.inPadSlot) antiCheatOk = false;

      const nearPortal = Math.abs(level.portal.x - traveler.x) < 360;
      const safeToLiftHere =
        !nearPortal &&
        (nextGateDist > 150 || nextGateGap > 260) &&
        Math.abs(obs.ty - targetY) <= 65;
      if (
        (strokeRemainingS <= 0 && safeToLiftHere && (traveler.grounded || obs.tvy < 15)) ||
        (airborneSteps > 22 && estBallY > lastDrawWorldY + 14 && obs.tvy > 105)
      ) {
        ribbon.endStroke();
        strokeActive = false;
        liftGapRemainingS = 0.14 + rand() * 0.10; // 140-240ms human thumb reposition gap (D016)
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
  let strokesCreated = 0;
  let segmentsCreated = 0;
  let shardsCollected = 0;
  let strokeActive = false;
  let cycleTimer = 0;
  const maxSteps = Math.ceil((level.lengthUnits / TUNING.MIN_VX + 8) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;
    cycleTimer += TUNING.FIXED_DT;
    const targetCameraY =
      traveler.y < TUNING.CAMERA_VERTICAL_TRIGGER_Y
        ? Math.max(TUNING.CAMERA_VERTICAL_MAX_UP_Y, traveler.y - TUNING.CAMERA_VERTICAL_TRIGGER_Y)
        : 0;
    cameraY +=
      (targetCameraY - cameraY) * Math.min(1, TUNING.CAMERA_VERTICAL_SMOOTH_RATE * TUNING.FIXED_DT);
    const padShiftY =
      cameraY < 0
        ? Math.max(-TUNING.PAD_CAMERA_SHIFT_MAX_UP_U, cameraY * TUNING.PAD_CAMERA_SHIFT_FACTOR)
        : 0;
    const minMapY = TUNING.PAD_MAP_Y_MIN + padShiftY;
    const maxMapY = TUNING.PAD_MAP_Y_MAX + padShiftY;

    // Aggressively whip-launch upward whenever descending toward minMapY
    if (!strokeActive && traveler.vy > -220 && simTimeS > 0.2) {
      const startY = Math.min(maxMapY, Math.max(minMapY + 20, traveler.y + 26));
      const padX = BOT_LAYOUT.padActive.x + BOT_LAYOUT.padActive.w * 0.16;
      const padY =
        BOT_LAYOUT.padActive.y +
        ((startY - minMapY) / BOT_LAYOUT.mapWorldH) * BOT_LAYOUT.padActive.h;
      const m0 = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT, cameraY);
      ribbon.beginStroke({ x: m0.worldX, y: m0.worldY }, { x: padX, y: padY }, simTimeS * 1000);
      strokeActive = true;
      cycleTimer = 0;
      strokesCreated++;
    } else if (strokeActive) {
      const targetY = Math.max(minMapY, minMapY + rand() * 30);
      const frac = Math.min(1, cycleTimer / 0.28);
      const padX = BOT_LAYOUT.padActive.x + BOT_LAYOUT.padActive.w * (0.16 + 0.56 * frac);
      const curY = Math.max(targetY, traveler.y + 18 - frac * 175);
      const padY =
        BOT_LAYOUT.padActive.y +
        Math.max(0, Math.min(1, (curY - minMapY) / BOT_LAYOUT.mapWorldH)) *
          BOT_LAYOUT.padActive.h;
      const m = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT, cameraY);
      const added = ribbon.addPoint({ x: m.worldX, y: m.worldY }, { x: padX, y: padY }, traveler, -460);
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
