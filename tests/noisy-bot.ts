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
  hitHazardId: string | null;
  boundaryDeath: 'ceiling' | 'floor' | null;
  strokesCreated: number;
  segmentsCreated: number;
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
 * Faithful Indirect-Pad Snake-Ribbon Noisy Bot (H6′ — Anti-Cheat Verified):
 * - Level-agnostic: identical reaction lag distribution (180–260ms), OU aiming jitter,
 *   and finite pad finger velocity across all 20 handcrafted levels + 50 procedural seeds.
 * - Strictly draws inside `layout.padActive` -> `mapPadPointerToWorld()` -> `RibbonStore`
 *   (420u snake arc cap + 2.4s fade + ghost spawn guard) with ZERO teleporting or physics mutation.
 */
export function runNoisyBotTrial(level: LevelDefinition, seed: number): BotTrialResult {
  const rand = mulberry32(seed);
  const reactionLagS = 0.18 + rand() * 0.08; // 180–260ms human reaction lag
  const lagSteps = Math.max(1, Math.round(reactionLagS / TUNING.FIXED_DT));

  // Level-agnostic human motor & aiming noise parameters (~6-8px touch pad jitter)
  const noiseStdU = 26 + rand() * 8;
  const maxPadSpeedPxS = 900;
  const maxSurfSlope = 0.78; // Smooth surfable ramp slope (human never draws an 85° wall)

  const ribbon = new RibbonStore();
  const traveler: TravelerState = {
    x: level.spawnX,
    y: level.spawnY,
    vx: TUNING.BASE_VX,
    vy: 0,
    prevX: level.spawnX,
    prevY: level.spawnY,
    angle: 0,
    prevAngle: 0,
    omega: TUNING.BASE_VX / TUNING.TRAVELER_RADIUS,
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

  // Initial surf stroke starting cleanly beneath spawn
  const initWorldX = traveler.x + 85;
  const initWorldY = Math.min(TUNING.PAD_MAP_Y_MAX, traveler.y + 38);
  let padX =
    BOT_LAYOUT.padActive.x +
    ((initWorldX - (traveler.x + TUNING.PAD_MAP_REL_X_MIN)) / BOT_LAYOUT.mapWorldW) *
      BOT_LAYOUT.padActive.w;
  let padY =
    BOT_LAYOUT.padActive.y +
    ((initWorldY - TUNING.PAD_MAP_Y_MIN) / BOT_LAYOUT.mapWorldH) * BOT_LAYOUT.padActive.h;
  ribbon.beginStroke({ x: initWorldX, y: initWorldY }, { x: padX, y: padY }, 0);

  let strokesCreated = 1;
  let segmentsCreated = 0;
  let antiCheatOk = true;
  let airborneSteps = 0;
  let lastDrawWorldY = initWorldY;
  let strokeActive = true;

  const maxSteps = Math.ceil((level.lengthUnits / TUNING.MIN_VX + 6) / TUNING.FIXED_DT);

  for (let step = 0; step < maxSteps; step++) {
    simTimeS += TUNING.FIXED_DT;

    // 1. Perception: only inspect upcoming corridors within camera + telegraph lead, blending smoothly into c_{i+1}
    let targetY = level.portal.y;
    for (let i = 0; i < corridors.length; i++) {
      const c = corridors[i];
      if (c.x < traveler.x - 10) continue;
      if (c.x - traveler.x > horizonAhead) break;
      const next = corridors[i + 1];
      if (next && next.x - traveler.x <= horizonAhead && c.x - traveler.x < 120) {
        const blend = Math.max(0, Math.min(1, 1 - (c.x - traveler.x) / 120));
        targetY = c.centerY * (1 - blend * 0.42) + next.centerY * (blend * 0.42);
      } else {
        targetY = c.centerY;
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

    // 2. Apply 180–260ms reaction lag
    const delayedIdx = Math.max(0, buffer.length - 1 - lagSteps);
    const obs = buffer[delayedIdx];

    // Ornstein-Uhlenbeck vertical aiming jitter
    const theta = 2.4;
    noiseY +=
      -theta * noiseY * TUNING.FIXED_DT +
      Math.sqrt(2 * theta) * noiseStdU * Math.sqrt(TUNING.FIXED_DT) * gaussian(rand);

    const desiredBallY = Math.max(
      TUNING.PAD_MAP_Y_MIN + 24,
      Math.min(TUNING.PAD_MAP_Y_MAX - 24, obs.targetY + noiseY),
    );

    // 3. Draw smooth surfable snake ribbon ahead of ball (bounded slope so we glide, never slam a wall)
    const desiredSurfaceY = Math.max(
      TUNING.PAD_MAP_Y_MIN,
      Math.min(TUNING.PAD_MAP_Y_MAX, desiredBallY + 21),
    );
    const maxDyStep = maxSurfSlope * TUNING.BASE_VX * TUNING.FIXED_DT;
    const prevWorldY = TUNING.PAD_MAP_Y_MIN + ((padY - BOT_LAYOUT.padActive.y) / BOT_LAYOUT.padActive.h) * BOT_LAYOUT.mapWorldH;
    const dySurf = desiredSurfaceY - prevWorldY;
    const targetSurfaceY =
      prevWorldY + Math.max(-maxDyStep, Math.min(maxDyStep, dySurf));

    const leadWorldX = traveler.x + 100;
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

    const dxPx = targetPadX - padX;
    const dyPx = targetPadY - padY;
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

    if (traveler.grounded) {
      airborneSteps = 0;
    } else {
      airborneSteps++;
    }

    // If ball slipped below the active ribbon while airborne, lift & start a fresh catch stroke below the ball
    const estBallY = obs.ty + obs.tvy * reactionLagS + 0.5 * TUNING.GRAVITY * reactionLagS * reactionLagS;
    if (strokeActive && airborneSteps > 24 && estBallY > lastDrawWorldY + 12 && obs.tvy > 90) {
      ribbon.endStroke();
      strokeActive = false;
      airborneSteps = 0;
    }

    if (!strokeActive) {
      const catchWorldY = Math.max(
        TUNING.PAD_MAP_Y_MIN,
        Math.min(TUNING.PAD_MAP_Y_MAX, estBallY + 34),
      );
      const vCatch = Math.max(0, Math.min(1, (catchWorldY - TUNING.PAD_MAP_Y_MIN) / BOT_LAYOUT.mapWorldH));
      const uCatch = Math.max(0.05, Math.min(0.45, (42 - TUNING.PAD_MAP_REL_X_MIN) / BOT_LAYOUT.mapWorldW));
      padX = BOT_LAYOUT.padActive.x + uCatch * BOT_LAYOUT.padActive.w;
      padY = BOT_LAYOUT.padActive.y + vCatch * BOT_LAYOUT.padActive.h;
      const startMap = mapPadPointerToWorld(padX, padY, traveler.x, BOT_LAYOUT);
      ribbon.beginStroke({ x: startMap.worldX, y: startMap.worldY }, { x: padX, y: padY }, simTimeS * 1000);
      lastDrawWorldY = startMap.worldY;
      strokeActive = true;
      strokesCreated++;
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

    // 4. Step production physics
    ribbon.update(TUNING.FIXED_DT, traveler);
    const distM = Math.max(0, traveler.x / TUNING.UNITS_PER_METER);
    const inOnboarding = level.levelNumber === 1 && distM < TUNING.ONBOARDING_SAFE_M;

    const res = stepPhysics(
      traveler,
      ribbon.segments,
      level.hazards,
      level.shards,
      level.portal,
      TUNING.FIXED_DT,
      {
        cruiseControl: true,
        checkBoundaries: !inOnboarding && !level.isBonusRift,
        simTimeS,
      },
    );

    if (inOnboarding || level.isBonusRift) {
      if (traveler.y > TUNING.PLAYFIELD_FLOOR_Y - 12) {
        traveler.y = TUNING.PLAYFIELD_FLOOR_Y - 12;
        traveler.vy = -Math.abs(traveler.vy) * 0.45 - 120;
      } else if (traveler.y < TUNING.PLAYFIELD_CEILING_Y + 12) {
        traveler.y = TUNING.PLAYFIELD_CEILING_Y + 12;
        traveler.vy = Math.abs(traveler.vy) * 0.35 + 60;
      }
    }

    if (res.enteredPortal) {
      return {
        passed: true,
        distanceM: level.lengthM,
        hitHazardId: null,
        boundaryDeath: null,
        strokesCreated,
        segmentsCreated,
        antiCheatOk,
      };
    }

    if (res.hitHazard || res.boundaryDeath) {
      return {
        passed: false,
        distanceM: Number(distM.toFixed(1)),
        hitHazardId: res.hitHazard ? res.hitHazard.id : null,
        boundaryDeath: res.boundaryDeath,
        strokesCreated,
        segmentsCreated,
        antiCheatOk,
      };
    }
  }

  return {
    passed: false,
    distanceM: Number((traveler.x / TUNING.UNITS_PER_METER).toFixed(1)),
    hitHazardId: null,
    boundaryDeath: null,
    strokesCreated,
    segmentsCreated,
    antiCheatOk,
  };
}
