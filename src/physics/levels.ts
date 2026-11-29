import { TUNING, type DimensionId, type KishoStage } from '../tuning.ts';
import type { Hazard, PortalState, ResonanceShard } from './types.ts';

export interface LevelDefinition {
  levelNumber: number;
  dimensionId: DimensionId;
  stage: KishoStage;
  isBonusRift: boolean;
  isProcedural: boolean;
  seed: number;
  lengthM: number;
  lengthUnits: number;
  hazards: Hazard[];
  shards: ResonanceShard[];
  portal: PortalState;
  spawnX: number;
  spawnY: number;
}

const PROJECTILE_TRIGGER_LEAD_U = 660;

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

function makeHazard(partial: Partial<Hazard> & Pick<Hazard, 'id' | 'kind' | 'x' | 'y' | 'width' | 'height'>): Hazard {
  return {
    vx: 0,
    vy: 0,
    baseY: partial.y,
    oscAmp: 0,
    oscFreq: 0,
    oscPhase: 0,
    angle: 0,
    angularSpeed: 0,
    telegraphShownAtMs: null,
    firstVisibleAtMs: null,
    encounterCounted: false,
    ...partial,
  };
}

type Archetype =
  | 'mono_single_bot'
  | 'mono_single_top'
  | 'mono_gate'
  | 'lshard_gate'
  | 'mono_orb'
  | 'osc_mono_gate'
  | 'cross_gate'
  | 'petal_gate'
  | 'cross_orb'
  | 'stalactite_gate'
  | 'pendulum_gate'
  | 'stalactite_pendulum'
  | 'pulse_gate'
  | 'comet_pulse'
  | 'comet_pair'
  | 'crown_cross_pend'
  | 'crown_comet_petal'
  | 'crown_pulse_stal';

interface EncounterSpec {
  x: number;
  centerY: number;
  gapU: number;
  arch: Archetype;
  /** Speed multiplier for rotating/oscillating/comet hazards */
  dynScale?: number;
}

interface LevelBlueprint {
  levelNumber: number;
  dimensionId: DimensionId;
  stage: KishoStage;
  lengthM: number;
  encounters: EncounterSpec[];
}

function clampCorridor(centerY: number, gapU: number): { top: number; bot: number; center: number } {
  const minTop = TUNING.PLAYFIELD_CEILING_Y + 135;
  const maxBot = TUNING.PLAYFIELD_FLOOR_Y - 135;
  const safeGap = Math.max(122, Math.min(232, gapU));
  let top = centerY - safeGap * 0.5;
  let bot = centerY + safeGap * 0.5;
  if (top < minTop) {
    top = minTop;
    bot = top + safeGap;
  }
  if (bot > maxBot) {
    bot = maxBot;
    top = bot - safeGap;
  }
  return { top, bot, center: (top + bot) * 0.5 };
}

/**
 * Uncluttered 2-Hazard Architectural Gate Builder:
 * - Never glues rectangular backing slabs behind spinners or eclipses.
 * - Places spinners (crystal_cross / twin_petal), pulse rings, and comets on compact spans
 *   so they fit naturally with zero ceiling/floor bypass cliffs, paired with a sculpted opposite guard.
 * - Uses trigger-activated horizontal projectiles (launchTriggerX) so orbs & comets arrive cleanly on cue.
 */
function buildEncounter(
  idPrefix: string,
  spec: EncounterSpec,
  idx: number,
  hazards: Hazard[],
): { x: number; centerY: number } {
  const { top, bot, center } = clampCorridor(spec.centerY, spec.gapU);
  const ceil = TUNING.PLAYFIELD_CEILING_Y;
  const floor = TUNING.PLAYFIELD_FLOOR_Y;
  const topSpan = Math.max(120, top - ceil);
  const botSpan = Math.max(120, floor - bot);
  const dyn = spec.dynScale ?? 1.0;
  const phase = idx * 0.95;

  const pushMono = (suffix: string, x: number, y0: number, y1: number, w = 54, oscAmp = 0) => {
    const h = Math.max(48, y1 - y0 - oscAmp * 2);
    const y = (y0 + y1) * 0.5;
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'monolith',
        x,
        y,
        width: w,
        height: h,
        oscAmp,
        oscFreq: oscAmp > 0 ? 1.35 * dyn : 0,
        oscPhase: phase,
      }),
    );
  };

  const pushLShard = (suffix: string, x: number, y0: number, y1: number, flipped: boolean) => {
    const h = Math.max(64, y1 - y0);
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'l_shard',
        x,
        y: (y0 + y1) * 0.5,
        width: 102,
        height: h,
        angle: flipped ? Math.PI : 0,
        oscPhase: phase,
      }),
    );
  };

  const pushSpinner = (
    suffix: string,
    kind: 'crystal_cross' | 'twin_petal',
    x: number,
    yCenter: number,
    diam: number,
    omega: number,
    oscAmp = 0,
  ) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind,
        x,
        y: yCenter,
        width: diam,
        height: 24,
        angle: idx * 0.5,
        angularSpeed: omega * dyn,
        oscAmp,
        oscFreq: oscAmp > 0 ? 1.25 * dyn : 0,
        oscPhase: phase,
      }),
    );
  };

  const pushProjectile = (
    suffix: string,
    kind: 'orb' | 'comet',
    meetX: number,
    y: number,
    diam: number,
    speed: number,
  ) => {
    const vx = -Math.round(speed * dyn);
    const triggerX = Math.max(0, meetX - PROJECTILE_TRIGGER_LEAD_U);
    const travelDist = meetX - triggerX;
    const startX = meetX + Math.round((-vx) * (travelDist / TUNING.BASE_VX));
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind,
        x: startX,
        meetX,
        launchTriggerX: triggerX,
        launched: false,
        y,
        width: diam,
        height: diam,
        vx,
        oscPhase: phase,
      }),
    );
  };

  const pushStalactite = (suffix: string, x: number, anchorTop: boolean, targetY: number) => {
    const h = anchorTop ? Math.max(70, targetY - ceil) : Math.max(70, floor - targetY);
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'stalactite',
        x,
        y: anchorTop ? ceil : floor,
        width: 68,
        height: h,
        anchorTop,
        oscPhase: phase,
      }),
    );
  };

  const pushPendulum = (suffix: string, x: number, anchorTop: boolean, targetY: number, swingAmp: number) => {
    const bobDiam = 44;
    const bobR = bobDiam * 0.5;
    const rawSpan = anchorTop ? targetY - ceil - bobR : floor - targetY - bobR;
    const armLen = Math.max(75, Math.min(340, rawSpan));
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'pendulum',
        x,
        y: anchorTop ? ceil : floor,
        width: bobDiam,
        height: armLen,
        anchorTop,
        baseAngle: 0,
        swingAmp,
        oscFreq: 1.3 * dyn,
        oscPhase: phase,
      }),
    );
  };

  const pushPulseRing = (suffix: string, x: number, yCenter: number, maxRadius: number, pulseAmp = 0.22) => {
    const baseDiam = Math.max(46, (maxRadius * 2) / (1 + pulseAmp));
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'pulse_ring',
        x,
        y: yCenter,
        width: baseDiam,
        height: baseDiam,
        pulseAmp,
        liveRadius: baseDiam * 0.5,
        oscFreq: 2.0 * dyn,
        oscPhase: phase,
      }),
    );
  };

  // Helper: fit a single compact circular/spinning hazard on top or bottom without any bypass gap
  const fitCompactRadius = (span: number, osc = 0): number => {
    const avail = Math.max(100, span - osc);
    const maxEdge = Math.min(86, Math.max(12, spec.gapU - 34));
    const minNeededR = (avail - maxEdge) * 0.5;
    return Math.max(minNeededR, Math.min(122, avail * 0.48));
  };

  // Helper: ensure any corridor paired with a flying projectile (orb / comet) has shorterSpan <= 215u
  // so no >96u empty ceiling/floor cliff ever forms above/below the projectile.
  const placeProjectilePair = (
    kind: 'orb' | 'comet',
    diam: number,
    speed: number,
    guardKind: 'monolith' | 'stalactite' | 'pendulum',
  ) => {
    const onTop = spec.centerY <= 500;
    const safeGap = Math.max(122, Math.min(232, spec.gapU));
    const pTop = onTop ? ceil + Math.min(232, topSpan) : floor - Math.min(232, botSpan) - safeGap;
    const pBot = pTop + safeGap;
    const projY = onTop ? Math.round((ceil + pTop) * 0.5) : Math.round((pBot + floor) * 0.5);
    pushProjectile('p', kind, spec.x, projY, diam, speed);
    if (onTop) {
      if (guardKind === 'pendulum') pushPendulum('g', spec.x, false, pBot, 0.25);
      else if (guardKind === 'stalactite') pushStalactite('g', spec.x, false, pBot);
      else pushMono('g', spec.x, pBot, floor, 54);
    } else {
      if (guardKind === 'pendulum') pushPendulum('g', spec.x, true, pTop, 0.25);
      else if (guardKind === 'stalactite') pushStalactite('g', spec.x, true, pTop);
      else pushMono('g', spec.x, ceil, pTop, 54);
    }
    return Math.round((pTop + pBot) * 0.5);
  };

  const placeFeatureOnShorterSide = (
    topBuilder: (span: number, r: number) => void,
    botBuilder: (span: number, r: number) => void,
    oppositeOnBot: () => void,
    oppositeOnTop: () => void,
    osc = 0,
  ) => {
    if (topSpan <= botSpan) {
      topBuilder(topSpan, fitCompactRadius(topSpan, osc));
      oppositeOnBot();
    } else {
      oppositeOnTop();
      botBuilder(botSpan, fitCompactRadius(botSpan, osc));
    }
  };

  let effCenter = center;

  switch (spec.arch) {
    case 'mono_single_bot':
      pushMono('b', spec.x, bot, floor, 56);
      break;
    case 'mono_single_top':
      pushMono('t', spec.x, ceil, top, 56);
      break;
    case 'mono_gate':
      pushMono('t', spec.x, ceil, top, 54);
      pushMono('b', spec.x, bot, floor, 54);
      break;
    case 'lshard_gate':
      pushLShard('t', spec.x, ceil, top, true);
      pushMono('b', spec.x, bot, floor, 52);
      break;
    case 'mono_orb':
      effCenter = placeProjectilePair('orb', 44, 145, 'monolith');
      break;
    case 'osc_mono_gate':
      if (idx % 2 === 0) {
        pushMono('t', spec.x, ceil, top, 54, Math.min(34, topSpan * 0.16));
        pushMono('b', spec.x, bot, floor, 54, 0);
      } else {
        pushMono('t', spec.x, ceil, top, 54, 0);
        pushMono('b', spec.x, bot, floor, 54, Math.min(34, botSpan * 0.16));
      }
      break;
    case 'cross_gate':
      placeFeatureOnShorterSide(
        (_span, r) => pushSpinner('c', 'crystal_cross', spec.x, top - r, r * 2, 0.92),
        (_span, r) => pushSpinner('c', 'crystal_cross', spec.x, bot + r, r * 2, -0.92),
        () => pushMono('m', spec.x, bot, floor, 48),
        () => pushMono('m', spec.x, ceil, top, 48),
      );
      break;
    case 'petal_gate': {
      const osc = 14;
      placeFeatureOnShorterSide(
        (_span, r) => pushSpinner('pt', 'twin_petal', spec.x, top - r - osc, r * 2, 0.68, osc),
        (_span, r) => pushSpinner('pt', 'twin_petal', spec.x, bot + r + osc, r * 2, -0.68, osc),
        () => pushMono('l', spec.x, bot, floor, 46),
        () => pushMono('l', spec.x, ceil, top, 46),
        osc,
      );
      break;
    }
    case 'cross_orb':
      effCenter = placeProjectilePair('orb', 46, 160, 'monolith');
      break;
    case 'stalactite_gate':
      pushStalactite('t', spec.x, true, top);
      pushStalactite('b', spec.x, false, bot);
      break;
    case 'pendulum_gate':
      if (topSpan <= botSpan) {
        pushPendulum('p', spec.x, true, top, 0.28);
        pushStalactite('s', spec.x, false, bot);
      } else {
        pushStalactite('s', spec.x, true, top);
        pushPendulum('p', spec.x, false, bot, 0.28);
      }
      break;
    case 'stalactite_pendulum':
      if (botSpan <= topSpan) {
        pushStalactite('s', spec.x, true, top);
        pushPendulum('p', spec.x, false, bot, 0.3);
      } else {
        pushPendulum('p', spec.x, true, top, 0.3);
        pushStalactite('s', spec.x, false, bot);
      }
      break;
    case 'pulse_gate':
      placeFeatureOnShorterSide(
        (_span, r) => pushPulseRing('pr', spec.x, top - r, r, 0.2),
        (_span, r) => pushPulseRing('pr', spec.x, bot + r, r, 0.2),
        () => pushStalactite('s', spec.x, false, bot),
        () => pushStalactite('s', spec.x, true, top),
      );
      break;
    case 'comet_pulse':
      effCenter = placeProjectilePair('comet', 48, 185, 'stalactite');
      break;
    case 'comet_pair':
      effCenter = placeProjectilePair('comet', 50, 195, 'pendulum');
      break;
    case 'crown_cross_pend':
      placeFeatureOnShorterSide(
        (_span, r) => pushSpinner('c', 'crystal_cross', spec.x, top - r, r * 2, 1.0),
        (_span, r) => pushSpinner('c', 'crystal_cross', spec.x, bot + r, r * 2, -1.0),
        () => pushPendulum('p', spec.x, false, bot, 0.28),
        () => pushPendulum('p', spec.x, true, top, 0.28),
      );
      break;
    case 'crown_comet_petal':
      effCenter = placeProjectilePair('comet', 48, 195, 'stalactite');
      break;
    case 'crown_pulse_stal':
      placeFeatureOnShorterSide(
        (_span, r) => pushPulseRing('pr', spec.x, top - r, r, 0.22),
        (_span, r) => pushPulseRing('pr', spec.x, bot + r, r, 0.22),
        () => pushStalactite('st', spec.x, false, bot),
        () => pushStalactite('st', spec.x, true, top),
      );
      break;
  }

  return { x: spec.x, centerY: effCenter };
}

/**
 * Helper to generate rhythmic Sawtooth Kishōtenketsu encounter sequences with exact
 * longitudinal spacing, swooping vertical wave excursion, and corridor clearance.
 */
function buildRhythmicEncounters(opts: {
  count: number;
  startX: number;
  endX: number;
  baseGapU: number;
  minGapU: number;
  waveAmpU: number;
  waveFreq: number;
  phaseOffset: number;
  archs: readonly Archetype[];
  dynScale?: number;
}): EncounterSpec[] {
  const { count, startX, endX, baseGapU, minGapU, waveAmpU, waveFreq, phaseOffset, archs, dynScale = 1 } = opts;
  const out: EncounterSpec[] = [];
  const stepX = count > 1 ? (endX - startX) / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const x = Math.round(startX + i * stepX);
    const env = 0.62 + 0.38 * t;
    const centerY = Math.round(500 + Math.sin(i * waveFreq + phaseOffset) * waveAmpU * env);
    const pinch = i === Math.floor(count * 0.72) ? minGapU : baseGapU - t * (baseGapU - minGapU) * 0.65;
    out.push({
      x,
      centerY,
      gapU: Math.round(Math.max(minGapU, pinch)),
      arch: archs[i % archs.length],
      dynScale,
    });
  }
  return out;
}

/**
 * 20 Handcrafted Levels (5 Core Dimensions × 4 Kishōtenketsu Stages) on the Sawtooth curve (D014 / D015).
 */
const HANDCRAFTED_BLUEPRINTS: readonly LevelBlueprint[] = [
  // ===================== DIMENSION 1: AETHER MIST (L1–L4) =====================
  {
    levelNumber: 1, dimensionId: 1, stage: 1, lengthM: 550,
    // Target 85–95%
    encounters: buildRhythmicEncounters({
      count: 4, startX: 1650, endX: 4950,
      baseGapU: 198, minGapU: 186, waveAmpU: 112, waveFreq: 1.55, phaseOffset: 0.2,
      archs: ['mono_single_bot', 'mono_gate', 'mono_gate', 'mono_single_top'],
      dynScale: 0.85,
    }),
  },
  {
    levelNumber: 2, dimensionId: 1, stage: 2, lengthM: 600,
    // Target 50–60%
    encounters: buildRhythmicEncounters({
      count: 6, startX: 1120, endX: 5550,
      baseGapU: 155, minGapU: 144, waveAmpU: 162, waveFreq: 1.78, phaseOffset: 0.4,
      archs: ['mono_gate', 'lshard_gate', 'mono_orb', 'mono_gate', 'lshard_gate', 'mono_orb'],
      dynScale: 0.99,
    }),
  },
  {
    levelNumber: 3, dimensionId: 1, stage: 3, lengthM: 640,
    // Target 40–50%
    encounters: buildRhythmicEncounters({
      count: 8, startX: 1060, endX: 6000,
      baseGapU: 166, minGapU: 148, waveAmpU: 142, waveFreq: 1.66, phaseOffset: 0.8,
      archs: ['mono_gate', 'osc_mono_gate', 'mono_orb', 'lshard_gate', 'osc_mono_gate', 'mono_orb', 'lshard_gate', 'mono_gate'],
      dynScale: 0.96,
    }),
  },
  {
    levelNumber: 4, dimensionId: 1, stage: 4, lengthM: 680,
    // Target 28–38%
    encounters: buildRhythmicEncounters({
      count: 10, startX: 1000, endX: 6400,
      baseGapU: 158, minGapU: 138, waveAmpU: 148, waveFreq: 1.66, phaseOffset: 0.4,
      archs: ['osc_mono_gate', 'lshard_gate', 'mono_orb', 'osc_mono_gate', 'mono_gate', 'mono_orb', 'lshard_gate', 'osc_mono_gate', 'mono_orb', 'lshard_gate'],
      dynScale: 1.02,
    }),
  },

  // ===================== DIMENSION 2: VELVET PRISM (L5–L8) =====================
  {
    levelNumber: 5, dimensionId: 2, stage: 1, lengthM: 575,
    // Target 65–75%
    encounters: buildRhythmicEncounters({
      count: 7, startX: 1100, endX: 5300,
      baseGapU: 184, minGapU: 172, waveAmpU: 128, waveFreq: 1.64, phaseOffset: 0.3,
      archs: ['cross_gate', 'mono_gate', 'cross_gate', 'lshard_gate', 'cross_gate', 'petal_gate', 'mono_gate'],
      dynScale: 0.88,
    }),
  },
  {
    levelNumber: 6, dimensionId: 2, stage: 2, lengthM: 625,
    // Target 50–60%
    encounters: buildRhythmicEncounters({
      count: 9, startX: 1040, endX: 5840,
      baseGapU: 164, minGapU: 150, waveAmpU: 138, waveFreq: 1.7, phaseOffset: 0.7,
      archs: ['cross_gate', 'petal_gate', 'cross_orb', 'petal_gate', 'cross_gate', 'cross_orb', 'petal_gate', 'cross_gate', 'petal_gate'],
      dynScale: 0.96,
    }),
  },
  {
    levelNumber: 7, dimensionId: 2, stage: 3, lengthM: 675,
    // Target 40–50%
    encounters: buildRhythmicEncounters({
      count: 11, startX: 980, endX: 6340,
      baseGapU: 174, minGapU: 150, waveAmpU: 112, waveFreq: 1.56, phaseOffset: 1.1,
      archs: ['cross_gate', 'petal_gate', 'cross_orb', 'lshard_gate', 'petal_gate', 'cross_orb', 'cross_gate', 'petal_gate', 'lshard_gate', 'cross_gate', 'petal_gate'],
      dynScale: 0.92,
    }),
  },
  {
    levelNumber: 8, dimensionId: 2, stage: 4, lengthM: 710,
    // Target 28–38%
    encounters: buildRhythmicEncounters({
      count: 13, startX: 940, endX: 6720,
      baseGapU: 182, minGapU: 150, waveAmpU: 92, waveFreq: 1.44, phaseOffset: 0.5,
      archs: ['cross_gate', 'petal_gate', 'cross_orb', 'lshard_gate', 'cross_orb', 'cross_gate', 'petal_gate', 'lshard_gate', 'cross_gate', 'petal_gate', 'cross_orb', 'cross_gate', 'lshard_gate'],
      dynScale: 0.85,
    }),
  },

  // ===================== DIMENSION 3: UMBRAL SPIRE (L9–L12) =====================
  {
    levelNumber: 9, dimensionId: 3, stage: 1, lengthM: 600,
    // Target 65–75%
    encounters: buildRhythmicEncounters({
      count: 8, startX: 1080, endX: 5560,
      baseGapU: 192, minGapU: 170, waveAmpU: 116, waveFreq: 1.52, phaseOffset: 0.4,
      archs: ['pendulum_gate', 'stalactite_pendulum', 'stalactite_gate', 'pendulum_gate', 'stalactite_pendulum', 'pendulum_gate', 'stalactite_pendulum', 'pendulum_gate'],
      dynScale: 0.88,
    }),
  },
  {
    levelNumber: 10, dimensionId: 3, stage: 2, lengthM: 650,
    // Target 50–60%
    encounters: buildRhythmicEncounters({
      count: 10, startX: 1020, endX: 6080,
      baseGapU: 174, minGapU: 154, waveAmpU: 128, waveFreq: 1.58, phaseOffset: 0.8,
      archs: ['stalactite_gate', 'pendulum_gate', 'stalactite_pendulum', 'pendulum_gate', 'stalactite_gate', 'stalactite_pendulum', 'pendulum_gate', 'stalactite_gate', 'stalactite_pendulum', 'pendulum_gate'],
      dynScale: 0.96,
    }),
  },
  {
    levelNumber: 11, dimensionId: 3, stage: 3, lengthM: 700,
    // Target 40–50%
    encounters: buildRhythmicEncounters({
      count: 12, startX: 980, endX: 6600,
      baseGapU: 176, minGapU: 150, waveAmpU: 112, waveFreq: 1.52, phaseOffset: 1.2,
      archs: ['pendulum_gate', 'crown_cross_pend', 'stalactite_pendulum', 'cross_orb', 'pendulum_gate', 'stalactite_gate', 'crown_cross_pend', 'stalactite_pendulum', 'petal_gate', 'pendulum_gate', 'stalactite_pendulum', 'crown_cross_pend'],
      dynScale: 0.9,
    }),
  },
  {
    levelNumber: 12, dimensionId: 3, stage: 4, lengthM: 740,
    // Target 28–38%
    encounters: buildRhythmicEncounters({
      count: 14, startX: 950, endX: 7020,
      baseGapU: 164, minGapU: 140, waveAmpU: 126, waveFreq: 1.56, phaseOffset: 0.6,
      archs: ['pendulum_gate', 'stalactite_pendulum', 'crown_cross_pend', 'pendulum_gate', 'stalactite_pendulum', 'cross_orb', 'crown_cross_pend', 'pendulum_gate', 'stalactite_pendulum', 'petal_gate', 'crown_cross_pend', 'pendulum_gate', 'stalactite_pendulum', 'crown_cross_pend'],
      dynScale: 0.96,
    }),
  },

  // ===================== DIMENSION 4: SOLAR DRIFT (L13–L16) =====================
  {
    levelNumber: 13, dimensionId: 4, stage: 1, lengthM: 625,
    // Target 65–75%
    encounters: buildRhythmicEncounters({
      count: 9, startX: 1050, endX: 5820,
      baseGapU: 182, minGapU: 164, waveAmpU: 124, waveFreq: 1.58, phaseOffset: 0.3,
      archs: ['pulse_gate', 'comet_pulse', 'stalactite_gate', 'pulse_gate', 'comet_pulse', 'mono_gate', 'pulse_gate', 'comet_pulse', 'pulse_gate'],
      dynScale: 0.92,
    }),
  },
  {
    levelNumber: 14, dimensionId: 4, stage: 2, lengthM: 675,
    // Target 50–60%
    encounters: buildRhythmicEncounters({
      count: 11, startX: 1000, endX: 6340,
      baseGapU: 168, minGapU: 154, waveAmpU: 124, waveFreq: 1.58, phaseOffset: 0.85,
      archs: ['pulse_gate', 'comet_pulse', 'comet_pair', 'pulse_gate', 'comet_pulse', 'pulse_gate', 'comet_pair', 'comet_pulse', 'pulse_gate', 'comet_pulse', 'pulse_gate'],
      dynScale: 0.92,
    }),
  },
  {
    levelNumber: 15, dimensionId: 4, stage: 3, lengthM: 725,
    // Target 40–50%
    encounters: buildRhythmicEncounters({
      count: 13, startX: 960, endX: 6860,
      baseGapU: 173, minGapU: 148, waveAmpU: 112, waveFreq: 1.52, phaseOffset: 1.25,
      archs: ['comet_pulse', 'crown_pulse_stal', 'crown_comet_petal', 'pulse_gate', 'comet_pair', 'crown_pulse_stal', 'comet_pulse', 'crown_comet_petal', 'pulse_gate', 'comet_pair', 'crown_pulse_stal', 'comet_pulse', 'crown_pulse_stal'],
      dynScale: 0.92,
    }),
  },
  {
    levelNumber: 16, dimensionId: 4, stage: 4, lengthM: 770,
    // Target 28–38%
    encounters: buildRhythmicEncounters({
      count: 15, startX: 940, endX: 7320,
      baseGapU: 179, minGapU: 147, waveAmpU: 97, waveFreq: 1.42, phaseOffset: 0.5,
      archs: ['comet_pulse', 'comet_pair', 'crown_pulse_stal', 'crown_comet_petal', 'pulse_gate', 'comet_pair', 'crown_pulse_stal', 'comet_pulse', 'crown_comet_petal', 'comet_pair', 'crown_pulse_stal', 'pulse_gate', 'crown_comet_petal', 'comet_pulse', 'comet_pair'],
      dynScale: 0.86,
    }),
  },

  // ===================== DIMENSION 5: ASTRAL CROWN (L17–L20) =====================
  {
    levelNumber: 17, dimensionId: 5, stage: 1, lengthM: 650,
    // Target 65–75%
    encounters: buildRhythmicEncounters({
      count: 10, startX: 1020, endX: 6080,
      baseGapU: 184, minGapU: 164, waveAmpU: 118, waveFreq: 1.52, phaseOffset: 0.4,
      archs: ['crown_cross_pend', 'pulse_gate', 'crown_comet_petal', 'stalactite_pendulum', 'crown_pulse_stal', 'cross_gate', 'crown_comet_petal', 'pulse_gate', 'crown_cross_pend', 'stalactite_gate'],
      dynScale: 0.9,
    }),
  },
  {
    levelNumber: 18, dimensionId: 5, stage: 2, lengthM: 700,
    // Target 50–60%
    encounters: buildRhythmicEncounters({
      count: 12, startX: 980, endX: 6600,
      baseGapU: 168, minGapU: 150, waveAmpU: 122, waveFreq: 1.54, phaseOffset: 0.9,
      archs: ['crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair', 'pendulum_gate', 'crown_comet_petal', 'crown_cross_pend', 'pulse_gate', 'crown_pulse_stal', 'crown_comet_petal', 'crown_cross_pend', 'pendulum_gate'],
      dynScale: 0.92,
    }),
  },
  {
    levelNumber: 19, dimensionId: 5, stage: 3, lengthM: 750,
    // Target 40–50%
    encounters: buildRhythmicEncounters({
      count: 15, startX: 950, endX: 7120,
      baseGapU: 162, minGapU: 144, waveAmpU: 120, waveFreq: 1.54, phaseOffset: 1.3,
      archs: ['crown_comet_petal', 'crown_cross_pend', 'comet_pair', 'crown_pulse_stal', 'crown_comet_petal', 'pendulum_gate', 'crown_cross_pend', 'crown_pulse_stal', 'comet_pair', 'crown_comet_petal', 'crown_cross_pend', 'crown_pulse_stal', 'crown_comet_petal', 'crown_cross_pend', 'crown_pulse_stal'],
      dynScale: 0.94,
    }),
  },
  {
    levelNumber: 20, dimensionId: 5, stage: 4, lengthM: 800,
    // Target 28–38%
    encounters: buildRhythmicEncounters({
      count: 17, startX: 920, endX: 7620,
      baseGapU: 170, minGapU: 144, waveAmpU: 100, waveFreq: 1.42, phaseOffset: 0.7,
      archs: ['crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair', 'crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair', 'crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair', 'crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair', 'crown_cross_pend'],
      dynScale: 0.88,
    }),
  },
];

function buildFromEncounters(params: {
  levelNumber: number;
  dimensionId: DimensionId;
  stage: KishoStage;
  lengthM: number;
  encounters: EncounterSpec[];
  isProcedural: boolean;
  seed: number;
}): LevelDefinition {
  const { levelNumber, dimensionId, stage, lengthM, encounters, isProcedural, seed } = params;
  const lengthUnits = lengthM * TUNING.UNITS_PER_METER;
  const hazards: Hazard[] = [];
  const shards: ResonanceShard[] = [];

  if (levelNumber === 1) {
    const onboardingArcs: [number, number][] = [
      [460, 560],
      [650, 480],
      [840, 440],
      [1100, 580],
      [1280, 500],
      [1460, 440],
    ];
    onboardingArcs.forEach(([x, y], idx) => {
      shards.push({
        id: `l1_onboard_s${idx + 1}`,
        x,
        y,
        radius: TUNING.SHARD_RADIUS_U,
        collected: false,
        pulsePhase: idx * 0.7,
      });
    });
  } else {
    const firstX = encounters[0]?.x ?? 1000;
    const leadX1 = Math.round(firstX * 0.42);
    const leadX2 = Math.round(firstX * 0.72);
    shards.push(
      { id: `l${levelNumber}_lead1`, x: leadX1, y: 490, radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 0.4 },
      { id: `l${levelNumber}_lead2`, x: leadX2, y: Math.round((490 + (encounters[0]?.centerY ?? 500)) * 0.5), radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 1.1 },
    );
  }

  encounters.forEach((spec, idx) => {
    const built = buildEncounter(`l${levelNumber}_e${idx + 1}`, spec, idx, hazards);
    shards.push({
      id: `l${levelNumber}_s${idx + 1}`,
      x: built.x,
      y: built.centerY,
      radius: TUNING.SHARD_RADIUS_U,
      collected: false,
      pulsePhase: idx * 0.75,
    });
  });

  const portalApproachX = lengthUnits - 220;
  shards.push({
    id: `l${levelNumber}_fin`,
    x: portalApproachX,
    y: 500,
    radius: TUNING.SHARD_RADIUS_U,
    collected: false,
    pulsePhase: 2.1,
  });

  const portal: PortalState = {
    x: lengthUnits,
    y: TUNING.WORLD_HEIGHT * 0.5,
    height: TUNING.PORTAL_HEIGHT,
    pullRadius: TUNING.PORTAL_PULL_RADIUS,
    entered: false,
    warpProgress: 0,
  };

  return {
    levelNumber,
    dimensionId,
    stage,
    isBonusRift: false,
    isProcedural,
    seed,
    lengthM,
    lengthUnits,
    hazards,
    shards,
    portal,
    spawnX: 0,
    spawnY: 460,
  };
}

/**
 * Zero-Death Tension-Release Bonus Rift (appears after every 3rd level: L3, L6, L9, ...).
 * 450m golden shard tunnel with 36 shards arranged in swooping waves.
 */
export function createBonusRift(afterLevel: number): LevelDefinition {
  const lengthM = TUNING.BONUS_RIFT_LENGTH_M;
  const lengthUnits = lengthM * TUNING.UNITS_PER_METER;
  const shards: ResonanceShard[] = [];
  const count = 36;
  for (let i = 0; i < count; i++) {
    const frac = (i + 1) / (count + 2);
    const x = Math.round(380 + frac * (lengthUnits - 640));
    const y = Math.round(500 + Math.sin(i * 0.55 + afterLevel * 0.7) * 210);
    shards.push({
      id: `bonus_${afterLevel}_s${i + 1}`,
      x,
      y,
      radius: TUNING.SHARD_RADIUS_U,
      collected: false,
      pulsePhase: i * 0.45,
    });
  }

  return {
    levelNumber: afterLevel,
    dimensionId: 1,
    stage: 1,
    isBonusRift: true,
    isProcedural: false,
    seed: afterLevel * 7919,
    lengthM,
    lengthUnits,
    hazards: [],
    shards,
    portal: {
      x: lengthUnits,
      y: TUNING.WORLD_HEIGHT * 0.5,
      height: TUNING.PORTAL_HEIGHT,
      pullRadius: TUNING.PORTAL_PULL_RADIUS,
      entered: false,
      warpProgress: 0,
    },
    spawnX: 0,
    spawnY: 480,
  };
}

/**
 * Deterministic Seeded Procedural Infinite Loop (Level 21+):
 * Remixes all 5 Dimensions and hazard families with bounded Sawtooth scaling
 * and guaranteed >= 3.2x clearance floor.
 */
export function createProceduralLevel(levelNumber: number, explicitSeed?: number): LevelDefinition {
  const safeLevel = Math.max(21, Math.floor(levelNumber));
  const seed = (explicitSeed ?? ((safeLevel * 2654435761) >>> 0)) >>> 0;
  const rand = mulberry32(seed);

  const stage = (((safeLevel - 1) % 4) + 1) as KishoStage;
  const dimensionId = (((Math.floor((safeLevel - 1) / 4)) % 5) + 1) as DimensionId;
  const lengthByStage: Record<KishoStage, number> = { 1: 640, 2: 690, 3: 740, 4: 800 };
  const lengthM = lengthByStage[stage];

  const countByStage: Record<KishoStage, number> = { 1: 10, 2: 12, 3: 14, 4: 16 };
  const count = countByStage[stage];
  const minGapByStage: Record<KishoStage, number> = { 1: 158, 2: 146, 3: 136, 4: 126 };
  const baseGapByStage: Record<KishoStage, number> = { 1: 192, 2: 186, 3: 182, 4: 178 };
  const minGapU = minGapByStage[stage];
  const baseGapU = baseGapByStage[stage];

  const poolByDim: Record<DimensionId, readonly Archetype[]> = {
    1: ['osc_mono_gate', 'lshard_gate', 'mono_single_bot', 'mono_gate'],
    2: ['cross_gate', 'petal_gate', 'cross_orb', 'crown_cross_pend'],
    3: ['pendulum_gate', 'stalactite_pendulum', 'crown_cross_pend', 'stalactite_gate'],
    4: ['comet_pulse', 'pulse_gate', 'comet_pair', 'crown_pulse_stal'],
    5: ['crown_cross_pend', 'crown_comet_petal', 'crown_pulse_stal', 'comet_pair'],
  };
  const archPool = poolByDim[dimensionId];

  const startX = 920;
  const endX = lengthM * TUNING.UNITS_PER_METER - 380;
  const stepX = (endX - startX) / (count - 1);
  const encounters: EncounterSpec[] = [];
  let prevY = 500;
  const maxStepDeltaY = stepX * 0.25;

  for (let i = 0; i < count; i++) {
    const x = Math.round(startX + i * stepX);
    const desiredWave = 500 + (rand() * 2 - 1) * (105 + stage * 8);
    const dy = Math.max(-maxStepDeltaY, Math.min(maxStepDeltaY, desiredWave - prevY));
    const centerY = Math.round(Math.max(365, Math.min(635, prevY + dy)));
    prevY = centerY;

    const gapU = i === Math.floor(count * 0.7) ? minGapU : Math.round(baseGapU - rand() * 4);
    const arch = archPool[Math.floor(rand() * archPool.length)];
    encounters.push({
      x,
      centerY,
      gapU,
      arch,
      dynScale: 0.9 + (stage - 1) * 0.03,
    });
  }

  return buildFromEncounters({
    levelNumber: safeLevel,
    dimensionId,
    stage,
    lengthM,
    encounters,
    isProcedural: true,
    seed,
  });
}

/**
 * Create any level:
 * - 1..20: Handcrafted Kishōtenketsu Sawtooth campaign
 * - 21+: Deterministic seeded procedural Infinite Loop
 */
export function createLevel(levelNumber: number, explicitSeed?: number): LevelDefinition {
  const safeLevel = Math.max(1, Math.floor(levelNumber));
  if (safeLevel <= TUNING.HANDCRAFTED_LEVEL_COUNT) {
    const bp = HANDCRAFTED_BLUEPRINTS[safeLevel - 1];
    return buildFromEncounters({
      levelNumber: bp.levelNumber,
      dimensionId: bp.dimensionId,
      stage: bp.stage,
      lengthM: bp.lengthM,
      encounters: bp.encounters,
      isProcedural: false,
      seed: bp.levelNumber * 1013,
    });
  }
  return createProceduralLevel(safeLevel, explicitSeed);
}
