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

const PROJECTILE_TRIGGER_LEAD_U = 620;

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

function makeHazard(
  partial: Partial<Hazard> & Pick<Hazard, 'id' | 'kind' | 'x' | 'y' | 'width' | 'height'>,
): Hazard {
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

/**
 * Open-Sky Archetypes (D016):
 * - Single compact sky hazards (floaters / sentinels / comets / spinners / pendulums)
 *   shrunk 30–40% to preserve >= 80-85% open sky.
 * - Signature Set-Piece Gates (`sig_*`), strictly capped at 1–2 per level, providing
 *   sculpted framing corridors with generous >= 3.2x clearance.
 */
type Archetype =
  | 'sky_mono'
  | 'sky_lshard'
  | 'sky_orb'
  | 'sky_cross'
  | 'sky_petal'
  | 'sky_stalactite'
  | 'sky_pendulum'
  | 'sky_pulse'
  | 'sky_comet'
  | 'sig_mono_gate'
  | 'sig_cross_gate'
  | 'sig_stal_pend_gate'
  | 'sig_pulse_gate'
  | 'sig_crown_gate';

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
  const minTop = TUNING.PLAYFIELD_CEILING_Y + 145;
  const maxBot = TUNING.PLAYFIELD_FLOOR_Y - 145;
  const safeGap = Math.max(134, Math.min(268, gapU));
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
 * Open-Sky Encounter Builder (D016):
 * - Every hazard footprint is 30–40% smaller than Phase 3.
 * - Regular sky encounters place ONE compact hazard (with alternating upper-sky & lower-sky
 *   heights so vast open sky remains available while upper sentinels deter reckless ceiling-hugging).
 * - Signature set-pieces (`sig_*`, 1–2 per level) create a crisp sculpted corridor.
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
  const dyn = spec.dynScale ?? 1.0;
  const phase = idx * 0.95;
  const inUpperZone = spec.centerY <= 490;

  const pushCompactMono = (
    suffix: string,
    x: number,
    yCenter: number,
    h: number,
    w = 34,
    oscAmp = 0,
  ) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'monolith',
        x,
        y: yCenter,
        width: w,
        height: h,
        oscAmp,
        oscFreq: oscAmp > 0 ? 1.25 * dyn : 0,
        oscPhase: phase,
      }),
    );
  };

  const pushSpanMono = (suffix: string, x: number, y0: number, y1: number, w = 36, oscAmp = 0) => {
    const h = Math.max(54, y1 - y0 - oscAmp * 2);
    pushCompactMono(suffix, x, (y0 + y1) * 0.5, h, w, oscAmp);
  };

  const pushCompactLShard = (suffix: string, x: number, yCenter: number, h: number, flipped: boolean) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'l_shard',
        x,
        y: yCenter,
        width: 64,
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
        height: 16,
        angle: idx * 0.5,
        angularSpeed: omega * dyn,
        oscAmp,
        oscFreq: oscAmp > 0 ? 1.15 * dyn : 0,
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
    const h = anchorTop ? Math.max(75, targetY - ceil) : Math.max(75, floor - targetY);
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'stalactite',
        x,
        y: anchorTop ? ceil : floor,
        width: 44,
        height: h,
        anchorTop,
        oscPhase: phase,
      }),
    );
  };

  const pushPendulum = (
    suffix: string,
    x: number,
    anchorTop: boolean,
    armLen: number,
    swingAmp: number,
  ) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'pendulum',
        x,
        y: anchorTop ? ceil : floor,
        width: 30,
        height: Math.max(85, Math.min(240, armLen)),
        anchorTop,
        baseAngle: 0,
        swingAmp,
        oscFreq: 1.2 * dyn,
        oscPhase: phase,
      }),
    );
  };

  const pushPulseRing = (suffix: string, x: number, yCenter: number, baseR: number, pulseAmp = 0.2) => {
    const baseDiam = Math.max(44, baseR * 2);
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'pulse_ring',
        x,
        y: yCenter,
        width: baseDiam,
        height: baseDiam,
        pulseAmp,
        liveRadius: baseR,
        oscFreq: 1.85 * dyn,
        oscPhase: phase,
      }),
    );
  };

  // Safe shard guide height offsets away from single sky hazards
  let effCenter = center;

  switch (spec.arch) {
    case 'sky_mono': {
      // Compact floating pillar (135-165u tall) leaving > 83% vertical open sky
      const h = 140 + (idx % 3) * 14;
      const y = Math.max(150, Math.min(820, spec.centerY));
      pushCompactMono('m', spec.x, y, h, 34, idx % 3 === 1 ? 22 : 0);
      effCenter = y <= 490 ? Math.min(720, y + h * 0.5 + 135) : Math.max(260, y - h * 0.5 - 135);
      break;
    }

    case 'sky_lshard': {
      const h = 148;
      const y = Math.max(170, Math.min(810, spec.centerY));
      pushCompactLShard('l', spec.x, y, h, inUpperZone);
      effCenter = y <= 490 ? Math.min(720, y + 170) : Math.max(260, y - 170);
      break;
    }

    case 'sky_orb': {
      const y = Math.max(115, Math.min(840, spec.centerY));
      pushProjectile('o', 'orb', spec.x, y, 32, 132);
      effCenter = y <= 490 ? Math.min(700, y + 165) : Math.max(270, y - 165);
      break;
    }

    case 'sky_cross': {
      const diam = 104 + (idx % 2) * 12;
      const y = Math.max(145, Math.min(820, spec.centerY));
      pushSpinner('c', 'crystal_cross', spec.x, y, diam, idx % 2 === 0 ? 0.85 : -0.85, 10);
      effCenter = y <= 490 ? Math.min(720, y + diam * 0.5 + 125) : Math.max(260, y - diam * 0.5 - 125);
      break;
    }

    case 'sky_petal': {
      const diam = 106 + (idx % 2) * 12;
      const y = Math.max(155, Math.min(815, spec.centerY));
      pushSpinner('pt', 'twin_petal', spec.x, y, diam, idx % 2 === 0 ? 0.68 : -0.68, 12);
      effCenter = y <= 490 ? Math.min(720, y + diam * 0.5 + 125) : Math.max(260, y - diam * 0.5 - 125);
      break;
    }

    case 'sky_stalactite': {
      // Compact spire anchored at ceiling (stops ceiling cheese!) or floor
      const anchorTop = inUpperZone;
      const len = 165 + (idx % 3) * 22;
      pushStalactite('s', spec.x, anchorTop, anchorTop ? ceil + len : floor - len);
      effCenter = anchorTop ? Math.min(680, ceil + len + 165) : Math.max(300, floor - len - 165);
      break;
    }

    case 'sky_pendulum': {
      const anchorTop = inUpperZone;
      const arm = 140 + (idx % 3) * 18;
      pushPendulum('p', spec.x, anchorTop, arm, 0.26);
      effCenter = anchorTop ? Math.min(680, ceil + arm + 170) : Math.max(300, floor - arm - 170);
      break;
    }

    case 'sky_pulse': {
      const baseR = 38;
      const y = Math.max(145, Math.min(820, spec.centerY));
      pushPulseRing('pr', spec.x, y, baseR, 0.2);
      effCenter = y <= 490 ? Math.min(720, y + 170) : Math.max(260, y - 170);
      break;
    }

    case 'sky_comet': {
      // Sweeps upper or mid lanes swiftly on cue
      const y = Math.max(105, Math.min(820, spec.centerY));
      pushProjectile('cm', 'comet', spec.x, y, 32, 145);
      effCenter = y <= 490 ? Math.min(680, y + 170) : Math.max(260, y - 170);
      break;
    }

    // ============ SIGNATURE SET-PIECES (Strictly <= 2 per level) ============
    case 'sig_mono_gate':
      pushSpanMono('t', spec.x, ceil, top, 36, 0);
      pushSpanMono('b', spec.x, bot, floor, 36, 0);
      break;

    case 'sig_cross_gate': {
      // Bias gate gently (335/665) so spinner fits cleanly on shorter span without creating a 450u cliff
      const sigBias = clampCorridor(inUpperZone ? 335 : 665, spec.gapU);
      const tSpan = sigBias.top - ceil;
      const bSpan = floor - sigBias.bot;
      if (tSpan <= bSpan) {
        const r = Math.max(48, Math.min(82, tSpan * 0.48));
        pushSpinner('c', 'crystal_cross', spec.x, sigBias.top - r, r * 2, 0.85, 0);
        pushSpanMono('b', spec.x, sigBias.bot, floor, 36, 0);
      } else {
        const r = Math.max(48, Math.min(82, bSpan * 0.48));
        pushSpanMono('t', spec.x, ceil, sigBias.top, 36, 0);
        pushSpinner('c', 'crystal_cross', spec.x, sigBias.bot + r, r * 2, -0.85, 0);
      }
      effCenter = sigBias.center;
      break;
    }

    case 'sig_stal_pend_gate': {
      const sigBias = clampCorridor(inUpperZone ? 350 : 650, spec.gapU);
      const tSpan = sigBias.top - ceil;
      const bSpan = floor - sigBias.bot;
      if (tSpan <= bSpan) {
        pushPendulum('p', spec.x, true, Math.max(105, tSpan - 15), 0.24);
        pushStalactite('s', spec.x, false, sigBias.bot);
      } else {
        pushStalactite('s', spec.x, true, sigBias.top);
        pushPendulum('p', spec.x, false, Math.max(105, bSpan - 15), 0.24);
      }
      effCenter = sigBias.center;
      break;
    }

    case 'sig_pulse_gate': {
      const sigBias = clampCorridor(inUpperZone ? 335 : 665, spec.gapU);
      const tSpan = sigBias.top - ceil;
      const bSpan = floor - sigBias.bot;
      if (tSpan <= bSpan) {
        const maxR = Math.max(46, Math.min(80, tSpan * 0.48));
        pushPulseRing('pr', spec.x, sigBias.top - maxR, maxR / 1.2, 0.2);
        pushStalactite('s', spec.x, false, sigBias.bot);
      } else {
        const maxR = Math.max(46, Math.min(80, bSpan * 0.48));
        pushStalactite('s', spec.x, true, sigBias.top);
        pushPulseRing('pr', spec.x, sigBias.bot + maxR, maxR / 1.2, 0.2);
      }
      effCenter = sigBias.center;
      break;
    }

    case 'sig_crown_gate': {
      const sigBias = clampCorridor(inUpperZone ? 340 : 660, spec.gapU);
      const tSpan = sigBias.top - ceil;
      const bSpan = floor - sigBias.bot;
      if (tSpan <= bSpan) {
        const r = Math.max(48, Math.min(82, tSpan * 0.48));
        pushSpinner('c', 'crystal_cross', spec.x, sigBias.top - r, r * 2, 0.92, 0);
        pushStalactite('s', spec.x, false, sigBias.bot);
      } else {
        pushStalactite('s', spec.x, true, sigBias.top);
        const r = Math.max(48, Math.min(82, bSpan * 0.48));
        pushSpinner('c', 'crystal_cross', spec.x, sigBias.bot + r, r * 2, -0.92, 0);
      }
      effCenter = sigBias.center;
      break;
    }
  }

  return { x: spec.x, centerY: effCenter };
}

/**
 * Generate rhythmic open-sky Sawtooth encounters with 1–2 signature set-pieces,
 * guaranteed >= 100m runway (150m on L1), and wide alternating sky heights (including
 * upper-sky sentinels to prevent `-220u` ceiling cheese).
 */
function buildOpenSkyEncounters(opts: {
  count: number;
  startX: number;
  endX: number;
  sigGapU: number;
  waveAmpU: number;
  waveFreq: number;
  phaseOffset: number;
  skyArchs: readonly Archetype[];
  sigArch: Archetype;
  sigCount: 1 | 2;
  dynScale?: number;
}): EncounterSpec[] {
  const {
    count,
    startX,
    endX,
    sigGapU,
    waveAmpU,
    waveFreq,
    phaseOffset,
    skyArchs,
    sigArch,
    sigCount,
    dynScale = 1,
  } = opts;

  const out: EncounterSpec[] = [];
  const stepX = count > 1 ? (endX - startX) / (count - 1) : 0;
  const sigIndices = new Set<number>(
    sigCount === 1
      ? [Math.round((count - 1) * 0.62)]
      : [Math.round((count - 1) * 0.42), Math.round((count - 1) * 0.78)],
  );

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const x = Math.round(startX + i * stepX);
    const isSig = sigIndices.has(i);
    const wasPrevSig = sigIndices.has(i - 1);
    const prevSpec = out.length > 0 ? out[out.length - 1] : null;
    // Smooth cosmic sine-wave height modulation keeping single sky obstacles in upper/lower sky (clear midline sightlines!)
    const rawSin = Math.sin(i * waveFreq + phaseOffset);
    const sign = rawSin >= 0 ? 1 : -1;
    const shapedMag = Math.max(0.68, Math.pow(Math.abs(rawSin), 0.72));
    let centerY: number;
    if (isSig) {
      const prevHazardUpper = (prevSpec?.centerY ?? 490) <= 490;
      centerY = sigArch === 'sig_mono_gate'
        ? (prevHazardUpper ? 545 : 455)
        : (prevHazardUpper ? 645 : 355);
    } else if (wasPrevSig && prevSpec) {
      // Place next obstacle in opposite half from the gate exit lane so the gate exit stays wide open!
      const exitedUpper = prevSpec.centerY <= 490;
      centerY = exitedUpper ? Math.round(490 + waveAmpU * 0.85) : Math.round(490 - waveAmpU * 0.85);
    } else {
      centerY = Math.round(490 + sign * shapedMag * waveAmpU * (0.82 + 0.18 * t));
    }

    out.push({
      x,
      centerY,
      gapU: sigGapU,
      arch: isSig ? sigArch : skyArchs[i % skyArchs.length],
      dynScale,
    });
  }
  return out;
}

/**
 * 20 Handcrafted Open-Sky Levels (5 Dimensions × 4 Kishōtenketsu Stages) on the Sawtooth curve (D014–D016).
 */
const HANDCRAFTED_BLUEPRINTS: readonly LevelBlueprint[] = [
  // ===================== DIMENSION 1: AETHER MIST (L1–L4) =====================
  {
    levelNumber: 1, dimensionId: 1, stage: 1, lengthM: 550,
    // L1: 150m onboarding runway, balanced monoliths + 268u gate + clean portal approach, target 85-95%
    encounters: buildOpenSkyEncounters({
      count: 6, startX: 1620, endX: 4550,
      sigGapU: 268, waveAmpU: 205, waveFreq: 1.02, phaseOffset: -1.35,
      skyArchs: ['sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 0.75,
    }),
  },
  {
    levelNumber: 2, dimensionId: 1, stage: 2, lengthM: 600,
    // Target 50-60%
    encounters: buildOpenSkyEncounters({
      count: 13, startX: 1120, endX: 5440,
      sigGapU: 168, waveAmpU: 222, waveFreq: 1.20, phaseOffset: -1.1,
      skyArchs: ['sky_mono', 'sky_lshard', 'sky_orb', 'sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 0.95,
    }),
  },
  {
    levelNumber: 3, dimensionId: 1, stage: 3, lengthM: 640,
    // Target 40-50%
    encounters: buildOpenSkyEncounters({
      count: 15, startX: 1090, endX: 5860,
      sigGapU: 156, waveAmpU: 230, waveFreq: 1.20, phaseOffset: -1.1,
      skyArchs: ['sky_mono', 'sky_orb', 'sky_lshard', 'sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 2, dynScale: 0.96,
    }),
  },
  {
    levelNumber: 4, dimensionId: 1, stage: 4, lengthM: 680,
    // Target 28-38%
    encounters: buildOpenSkyEncounters({
      count: 19, startX: 1080, endX: 6280,
      sigGapU: 146, waveAmpU: 244, waveFreq: 1.24, phaseOffset: -1.1,
      skyArchs: ['sky_mono', 'sky_lshard', 'sky_orb', 'sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 2, dynScale: 0.98,
    }),
  },

  // ===================== DIMENSION 2: VELVET PRISM (L5–L8) =====================
  {
    levelNumber: 5, dimensionId: 2, stage: 1, lengthM: 575,
    // Target 65-75%
    encounters: buildOpenSkyEncounters({
      count: 11, startX: 1120, endX: 5220,
      sigGapU: 194, waveAmpU: 205, waveFreq: 1.14, phaseOffset: -1.15,
      skyArchs: ['sky_cross', 'sky_mono', 'sky_petal', 'sky_mono'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 0.88,
    }),
  },
  {
    levelNumber: 6, dimensionId: 2, stage: 2, lengthM: 625,
    // Target 50-60%
    encounters: buildOpenSkyEncounters({
      count: 15, startX: 1100, endX: 5720,
      sigGapU: 170, waveAmpU: 218, waveFreq: 1.18, phaseOffset: -1.1,
      skyArchs: ['sky_cross', 'sky_petal', 'sky_orb', 'sky_mono'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 0.92,
    }),
  },
  {
    levelNumber: 7, dimensionId: 2, stage: 3, lengthM: 675,
    // Target 40-50%
    encounters: buildOpenSkyEncounters({
      count: 17, startX: 1090, endX: 6200,
      sigGapU: 172, waveAmpU: 212, waveFreq: 1.18, phaseOffset: -1.1,
      skyArchs: ['sky_cross', 'sky_petal', 'sky_orb', 'sky_lshard'],
      sigArch: 'sig_cross_gate', sigCount: 2, dynScale: 0.90,
    }),
  },
  {
    levelNumber: 8, dimensionId: 2, stage: 4, lengthM: 710,
    // Target 28-38%
    encounters: buildOpenSkyEncounters({
      count: 19, startX: 1080, endX: 6580,
      sigGapU: 170, waveAmpU: 214, waveFreq: 1.18, phaseOffset: -1.1,
      skyArchs: ['sky_cross', 'sky_petal', 'sky_orb', 'sky_mono'],
      sigArch: 'sig_cross_gate', sigCount: 2, dynScale: 0.92,
    }),
  },

  // ===================== DIMENSION 3: UMBRAL SPIRE (L9–L12) =====================
  {
    levelNumber: 9, dimensionId: 3, stage: 1, lengthM: 600,
    // Target 65-75%
    encounters: buildOpenSkyEncounters({
      count: 17, startX: 1120, endX: 5460,
      sigGapU: 196, waveAmpU: 220, waveFreq: 1.24, phaseOffset: -1.1,
      skyArchs: ['sky_pendulum', 'sky_cross', 'sky_orb', 'sky_stalactite'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 0.94,
    }),
  },
  {
    levelNumber: 10, dimensionId: 3, stage: 2, lengthM: 650,
    // Target 50-60%
    encounters: buildOpenSkyEncounters({
      count: 19, startX: 1100, endX: 5900,
      sigGapU: 172, waveAmpU: 242, waveFreq: 1.22, phaseOffset: -1.1,
      skyArchs: ['sky_pendulum', 'sky_cross', 'sky_orb', 'sky_stalactite'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 1.02,
    }),
  },
  {
    levelNumber: 11, dimensionId: 3, stage: 3, lengthM: 700,
    // L11 Target 40-50% (Zero churn wall)
    encounters: buildOpenSkyEncounters({
      count: 21, startX: 1090, endX: 6420,
      sigGapU: 180, waveAmpU: 238, waveFreq: 1.22, phaseOffset: -1.1,
      skyArchs: ['sky_pendulum', 'sky_cross', 'sky_stalactite', 'sky_orb'],
      sigArch: 'sig_stal_pend_gate', sigCount: 2, dynScale: 0.96,
    }),
  },
  {
    levelNumber: 12, dimensionId: 3, stage: 4, lengthM: 740,
    // L12 Target 28-38%
    encounters: buildOpenSkyEncounters({
      count: 23, startX: 1080, endX: 6840,
      sigGapU: 162, waveAmpU: 232, waveFreq: 1.22, phaseOffset: -1.1,
      skyArchs: ['sky_pendulum', 'sky_stalactite', 'sky_petal', 'sky_orb'],
      sigArch: 'sig_stal_pend_gate', sigCount: 2, dynScale: 0.93,
    }),
  },

  // ===================== DIMENSION 4: SOLAR DRIFT (L13–L16) =====================
  {
    levelNumber: 13, dimensionId: 4, stage: 1, lengthM: 625,
    // Target 65-75%
    encounters: buildOpenSkyEncounters({
      count: 16, startX: 1120, endX: 5700,
      sigGapU: 176, waveAmpU: 222, waveFreq: 1.20, phaseOffset: -1.1,
      skyArchs: ['sky_pulse', 'sky_comet', 'sky_stalactite', 'sky_pulse'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 0.96,
    }),
  },
  {
    levelNumber: 14, dimensionId: 4, stage: 2, lengthM: 675,
    // Target 50-60%
    encounters: buildOpenSkyEncounters({
      count: 17, startX: 1100, endX: 6180,
      sigGapU: 182, waveAmpU: 215, waveFreq: 1.18, phaseOffset: -1.1,
      skyArchs: ['sky_pulse', 'sky_comet', 'sky_pulse', 'sky_comet'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 0.90,
    }),
  },
  {
    levelNumber: 15, dimensionId: 4, stage: 3, lengthM: 725,
    // Target 40-50%
    encounters: buildOpenSkyEncounters({
      count: 19, startX: 1090, endX: 6680,
      sigGapU: 184, waveAmpU: 228, waveFreq: 1.20, phaseOffset: 2.3,
      skyArchs: ['sky_orb', 'sky_petal', 'sky_pulse', 'sky_comet'],
      sigArch: 'sig_pulse_gate', sigCount: 2, dynScale: 0.96,
    }),
  },
  {
    levelNumber: 16, dimensionId: 4, stage: 4, lengthM: 770,
    // Target 28-38%
    encounters: buildOpenSkyEncounters({
      count: 23, startX: 1080, endX: 7160,
      sigGapU: 148, waveAmpU: 230, waveFreq: 1.24, phaseOffset: -1.1,
      skyArchs: ['sky_comet', 'sky_pulse', 'sky_comet', 'sky_cross'],
      sigArch: 'sig_pulse_gate', sigCount: 2, dynScale: 0.96,
    }),
  },

  // ===================== DIMENSION 5: ASTRAL CROWN (L17–L20) =====================
  {
    levelNumber: 17, dimensionId: 5, stage: 1, lengthM: 650,
    // Target 65-75%
    encounters: buildOpenSkyEncounters({
      count: 16, startX: 1120, endX: 5920,
      sigGapU: 212, waveAmpU: 204, waveFreq: 1.20, phaseOffset: -1.1,
      skyArchs: ['sky_cross', 'sky_pendulum', 'sky_pulse', 'sky_comet'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 0.78,
    }),
  },
  {
    levelNumber: 18, dimensionId: 5, stage: 2, lengthM: 700,
    // Target 50-60%
    encounters: buildOpenSkyEncounters({
      count: 20, startX: 1100, endX: 6420,
      sigGapU: 168, waveAmpU: 232, waveFreq: 1.22, phaseOffset: -1.1,
      skyArchs: ['sky_petal', 'sky_comet', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 1.12,
    }),
  },
  {
    levelNumber: 19, dimensionId: 5, stage: 3, lengthM: 750,
    // Target 40-50%
    encounters: buildOpenSkyEncounters({
      count: 20, startX: 1090, endX: 6900,
      sigGapU: 164, waveAmpU: 215, waveFreq: 1.20, phaseOffset: -1.1,
      skyArchs: ['sky_comet', 'sky_cross', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 2, dynScale: 0.96,
    }),
  },
  {
    levelNumber: 20, dimensionId: 5, stage: 4, lengthM: 800,
    // Target 28-38%
    encounters: buildOpenSkyEncounters({
      count: 23, startX: 1080, endX: 7420,
      sigGapU: 150, waveAmpU: 228, waveFreq: 1.24, phaseOffset: -1.1,
      skyArchs: ['sky_comet', 'sky_petal', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 2, dynScale: 0.96,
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
      [460, 540],
      [650, 470],
      [840, 430],
      [1100, 560],
      [1280, 490],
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
    const firstX = encounters[0]?.x ?? 1080;
    const leadX1 = Math.round(firstX * 0.42);
    const leadX2 = Math.round(firstX * 0.74);
    shards.push(
      { id: `l${levelNumber}_lead1`, x: leadX1, y: 490, radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 0.4 },
      { id: `l${levelNumber}_lead2`, x: leadX2, y: 460, radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 1.1 },
    );
  }

  encounters.forEach((spec, idx) => {
    const built = buildEncounter(`l${levelNumber}_e${idx + 1}`, spec, idx, hazards);
    shards.push({
      id: `l${levelNumber}_s${idx + 1}`,
      x: built.x,
      y: Math.max(110, Math.min(890, built.centerY)),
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
 * Deterministic Seeded Procedural Open-Sky Infinite Loop (Level 21+):
 * Remixes Dimensions 1–5 with >= 100m safe launch runway, <= 2 signature gates,
 * >= 80–85% open sky, and bounded Sawtooth difficulty scaling.
 */
export function createProceduralLevel(levelNumber: number, explicitSeed?: number): LevelDefinition {
  const safeLevel = Math.max(21, Math.floor(levelNumber));
  const seed = (explicitSeed ?? ((safeLevel * 2654435761) >>> 0)) >>> 0;
  const rand = mulberry32(seed);

  const stage = (((safeLevel - 1) % 4) + 1) as KishoStage;
  const dimensionId = (((Math.floor((safeLevel - 1) / 4)) % 5) + 1) as DimensionId;
  const lengthByStage: Record<KishoStage, number> = { 1: 640, 2: 690, 3: 740, 4: 800 };
  const lengthM = lengthByStage[stage];

  const countByStage: Record<KishoStage, number> = { 1: 12, 2: 15, 3: 17, 4: 19 };
  const count = countByStage[stage];
  const sigGapByStage: Record<KishoStage, number> = { 1: 184, 2: 174, 3: 166, 4: 160 };
  const sigGapU = sigGapByStage[stage];

  const skyPoolByDim: Record<DimensionId, readonly Archetype[]> = {
    1: ['sky_mono', 'sky_lshard', 'sky_orb'],
    2: ['sky_cross', 'sky_petal', 'sky_orb'],
    3: ['sky_pendulum', 'sky_stalactite', 'sky_cross'],
    4: ['sky_pulse', 'sky_comet', 'sky_stalactite'],
    5: ['sky_comet', 'sky_petal', 'sky_pendulum', 'sky_pulse'],
  };
  const sigByDim: Record<DimensionId, Archetype> = {
    1: 'sig_mono_gate',
    2: 'sig_cross_gate',
    3: 'sig_stal_pend_gate',
    4: 'sig_pulse_gate',
    5: 'sig_crown_gate',
  };

  const skyPool = skyPoolByDim[dimensionId];
  const sigArch = sigByDim[dimensionId];
  const sigIndices = new Set<number>(
    stage <= 2
      ? [Math.round((count - 1) * 0.62)]
      : [Math.round((count - 1) * 0.42), Math.round((count - 1) * 0.78)],
  );

  const startX = 1100; // Strictly >= 100m hazard-free launch runway
  const endX = lengthM * TUNING.UNITS_PER_METER - 400;
  const stepX = (endX - startX) / (count - 1);
  const encounters: EncounterSpec[] = [];

  for (let i = 0; i < count; i++) {
    const x = Math.round(startX + i * stepX);
    const isSig = sigIndices.has(i);
    const altSign = i % 2 === 0 ? 1 : -1;
    const centerY = isSig
      ? Math.round(500 + altSign * 50)
      : Math.round(490 + altSign * (150 + rand() * 75));

    encounters.push({
      x,
      centerY,
      gapU: sigGapU,
      arch: isSig ? sigArch : skyPool[Math.floor(rand() * skyPool.length)],
      dynScale: 0.85 + (stage - 1) * 0.025,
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
