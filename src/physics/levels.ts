import { TUNING, type DimensionId, type KishoStage } from '../tuning.ts';
import type { CrystalLantern, Hazard, PortalState, ResonanceShard } from './types.ts';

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
  lanterns: CrystalLantern[];
  portal: PortalState;
  spawnX: number;
  spawnY: number;
}

const X_SCALE = TUNING.UNITS_PER_METER / 10;
const PROJECTILE_TRIGGER_LEAD_U = Math.round(620 * X_SCALE);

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
  const minTop = TUNING.PLAYFIELD_CEILING_Y + 95;
  const maxBot = TUNING.PLAYFIELD_FLOOR_Y - 95;
  const safeGap = Math.max(97, Math.min(268, gapU));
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
 * Compact Open-Sky Encounter Builder (D017):
 * - Every standard hazard silhouette is shrunk to compact floating dimensions (60–88u, 1.8x–2.6x ball diameter),
 *   with ZERO screen-filling vertical walls anywhere, maintaining >= 85% open sky across every frame.
 * - Strictly 1 medium floating constellation set-piece per level framing a clean corridor of exact gapU.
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
    w = 36,
    oscAmp = 0,
  ) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'monolith',
        x,
        y: yCenter,
        width: w,
        height: Math.min(TUNING.COMPACT_HAZARD_MAX_U, h),
        oscAmp,
        oscFreq: oscAmp > 0 ? 1.25 * dyn : 0,
        oscPhase: phase,
      }),
    );
  };

  const pushCompactLShard = (suffix: string, x: number, yCenter: number, h: number, flipped: boolean) => {
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'l_shard',
        x,
        y: yCenter,
        width: 68,
        height: Math.min(TUNING.COMPACT_HAZARD_MAX_U, h),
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
        width: Math.min(TUNING.COMPACT_HAZARD_MAX_U, diam),
        height: 15,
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
    const clampedDyn = Math.max(0.92, Math.min(1.14, dyn));
    const effSpeed = Math.max(350, Math.min(420, Math.round(speed * clampedDyn)));
    const vx = -effSpeed;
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
        width: Math.min(TUNING.COMPACT_HAZARD_MAX_U, diam),
        height: Math.min(TUNING.COMPACT_HAZARD_MAX_U, diam),
        vx,
        oscPhase: phase,
      }),
    );
  };

  const pushFloatingStalactite = (suffix: string, x: number, yCenter: number, h = 82, flipped = false) => {
    const safeH = Math.min(TUNING.COMPACT_HAZARD_MAX_U, Math.max(70, h));
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'stalactite',
        x,
        y: flipped ? yCenter + safeH * 0.5 : yCenter - safeH * 0.5,
        width: 50,
        height: safeH,
        anchorTop: !flipped,
        oscPhase: phase,
      }),
    );
  };

  const pushFloatingPendulum = (
    suffix: string,
    x: number,
    yCenter: number,
    armLen = 72,
    swingAmp = 0.28,
    flipped = false,
  ) => {
    const safeArm = Math.min(82, Math.max(36, armLen));
    hazards.push(
      makeHazard({
        id: `${idPrefix}_${suffix}`,
        kind: 'pendulum',
        x,
        y: flipped ? yCenter + safeArm * 0.5 : yCenter - safeArm * 0.5,
        width: safeArm < 56 ? 30 : 34,
        height: safeArm,
        anchorTop: !flipped,
        baseAngle: 0,
        swingAmp,
        oscFreq: 1.35 * dyn,
        oscPhase: phase,
      }),
    );
  };

  const pushPulseRing = (suffix: string, x: number, yCenter: number, baseR: number, pulseAmp = 0.16) => {
    const baseDiam = Math.min(TUNING.COMPACT_HAZARD_MAX_U, Math.max(58, baseR * 2));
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
        oscFreq: 1.95 * dyn,
        oscPhase: phase,
      }),
    );
  };

  /**
   * Place 1 medium floating constellation set-piece framing [top, bot] with zero screen-filling walls:
   * places pieces above `top` and below `bot` + splits outer sky so `gapU` remains exact.
   */
  const pushFloatingConstellation = (
    topEdge: number,
    botEdge: number,
    placePiece: (suffix: string, cy: number, pieceH: number, upperSide: boolean) => void,
  ) => {
    const pieceH = 72;
    const half = pieceH * 0.5;
    placePiece('u', topEdge - half, pieceH, true);
    placePiece('l', botEdge + half, pieceH, false);

    // Split outer sky pockets cleanly with exact gap spacing so intended corridor is always widest
    const gapSpan = botEdge - topEdge;
    const blockH = 68;
    const outerTopSpan = topEdge - pieceH - ceil;
    if (outerTopSpan >= gapSpan - 2) {
      let count = 1;
      while ((outerTopSpan - count * blockH) / (count + 1) >= gapSpan - 4 && count < 4) {
        count++;
      }
      const g = (outerTopSpan - count * blockH) / (count + 1);
      for (let k = 0; k < count; k++) {
        const cy = ceil + g * (k + 1) + blockH * (k + 0.5);
        pushCompactMono(`gt${k}`, spec.x, cy, blockH, 42, 0);
      }
    }
    const outerBotSpan = floor - (botEdge + pieceH);
    if (outerBotSpan >= gapSpan - 2) {
      let count = 1;
      while ((outerBotSpan - count * blockH) / (count + 1) >= gapSpan - 4 && count < 4) {
        count++;
      }
      const g = (outerBotSpan - count * blockH) / (count + 1);
      for (let k = 0; k < count; k++) {
        const cy = botEdge + pieceH + g * (k + 1) + blockH * (k + 0.5);
        pushCompactMono(`gb${k}`, spec.x, cy, blockH, 42, 0);
      }
    }
  };

  // Safe shard guide height offsets away from compact floating hazards
  let effCenter = center;

  switch (spec.arch) {
    case 'sky_mono': {
      const h = 62 + (idx % 3) * 8; // 62..78u compact cloud/beam monolith (D021 <= 84u)
      const y = Math.max(130, Math.min(850, spec.centerY));
      const amp = idx % 2 === 1 ? Math.round(Math.min(44, Math.max(14, dyn * 22))) : 0;
      pushCompactMono('m', spec.x, y, h, 42, amp);
      effCenter = y <= 490 ? Math.min(720, y + h * 0.5 + 135) : Math.max(250, y - h * 0.5 - 135);
      break;
    }

    case 'sky_lshard': {
      const h = 66 + (idx % 2) * 12; // 66..78u sculptural L-crest (D021 <= 84u)
      const y = Math.max(145, Math.min(825, spec.centerY));
      pushCompactLShard('l', spec.x, y, h, inUpperZone);
      effCenter = y <= 490 ? Math.min(720, y + 145) : Math.max(250, y - 145);
      break;
    }

    case 'sky_orb': {
      const y = Math.max(110, Math.min(850, spec.centerY));
      pushProjectile('o', 'orb', spec.x, y, 62, 365);
      effCenter = y <= 490 ? Math.min(710, y + 150) : Math.max(260, y - 150);
      break;
    }

    case 'sky_cross': {
      const diam = 70 + (idx % 2) * 10; // 70..80u compact crystal star (D021 <= 84u)
      const y = Math.max(135, Math.min(830, spec.centerY));
      const amp = Math.round(12 + Math.max(0, dyn - 1.0) * 32);
      pushSpinner('c', 'crystal_cross', spec.x, y, diam, idx % 2 === 0 ? 1.05 : -1.05, amp);
      effCenter = y <= 490 ? Math.min(720, y + diam * 0.5 + 125) : Math.max(250, y - diam * 0.5 - 125);
      break;
    }

    case 'sky_petal': {
      const diam = 72 + (idx % 2) * 10; // 72..82u compact twin-blade (D021 <= 84u)
      const y = Math.max(140, Math.min(825, spec.centerY));
      const amp = Math.round(14 + Math.max(0, dyn - 1.0) * 32);
      pushSpinner('pt', 'twin_petal', spec.x, y, diam, idx % 2 === 0 ? 0.85 : -0.85, amp);
      effCenter = y <= 490 ? Math.min(720, y + diam * 0.5 + 125) : Math.max(250, y - diam * 0.5 - 125);
      break;
    }

    case 'sky_stalactite': {
      const y = Math.max(135, Math.min(835, spec.centerY));
      const h = 70 + (idx % 2) * 10; // 70..80u ice spire / beam (D021 <= 84u)
      hazards.push(
        makeHazard({
          id: `${idPrefix}_s`,
          kind: 'stalactite',
          x: spec.x,
          y: !inUpperZone ? y + h * 0.5 : y - h * 0.5,
          width: 46,
          height: h,
          anchorTop: inUpperZone,
          oscPhase: phase,
        }),
      );
      effCenter = y <= 490 ? Math.min(710, y + 145) : Math.max(260, y - 145);
      break;
    }

    case 'sky_pendulum': {
      const y = Math.max(140, Math.min(825, spec.centerY));
      const arm = 64 + (idx % 2) * 10; // 64..74u pendulum (D021 <= 84u)
      hazards.push(
        makeHazard({
          id: `${idPrefix}_p`,
          kind: 'pendulum',
          x: spec.x,
          y: !inUpperZone ? y + arm * 0.5 : y - arm * 0.5,
          width: 32,
          height: arm,
          anchorTop: inUpperZone,
          baseAngle: 0,
          swingAmp: 0.28,
          oscFreq: 1.35 * dyn,
          oscPhase: phase,
        }),
      );
      effCenter = y <= 490 ? Math.min(710, y + 150) : Math.max(260, y - 150);
      break;
    }

    case 'sky_pulse': {
      const baseR = 34; // 68u base -> ~78.9u max pulse <= 84u (D021)
      const y = Math.max(135, Math.min(830, spec.centerY));
      pushPulseRing('pr', spec.x, y, baseR, 0.16);
      effCenter = y <= 490 ? Math.min(720, y + 150) : Math.max(260, y - 150);
      break;
    }

    case 'sky_comet': {
      const y = Math.max(105, Math.min(830, spec.centerY));
      pushProjectile('cm', 'comet', spec.x, y, 62, 395);
      effCenter = y <= 490 ? Math.min(700, y + 155) : Math.max(260, y - 155);
      break;
    }

    // ============ SINGLE MEDIUM FLOATING CONSTELLATION SET-PIECE (Strictly <= 1 per level) ============
    case 'sig_mono_gate':
      pushFloatingConstellation(top, bot, (suf, cy, h) => pushCompactMono(suf, spec.x, cy, h, 42, 0));
      break;

    case 'sig_cross_gate': {
      pushFloatingConstellation(top, bot, (suf, cy, h, upper) =>
        suf === 'u' || suf === 'l'
          ? pushSpinner(suf, 'crystal_cross', spec.x, cy, 72, upper ? 1.05 : -1.05, 0)
          : pushCompactMono(suf, spec.x, cy, h, 42, 0),
      );
      break;
    }

    case 'sig_stal_pend_gate': {
      pushFloatingConstellation(top, bot, (suf, cy, h, upper) =>
        suf === 'u'
          ? pushFloatingPendulum(suf, spec.x, cy - 2, 44, 0.22, false)
          : suf === 'l'
            ? pushFloatingStalactite(suf, spec.x, cy, 70, true)
            : pushFloatingStalactite(suf, spec.x, cy, h, !upper),
      );
      break;
    }

    case 'sig_pulse_gate': {
      pushFloatingConstellation(top, bot, (suf, cy, h, upper) =>
        suf === 'u' || suf === 'l'
          ? pushPulseRing(suf, spec.x, cy, 30, 0.16)
          : pushFloatingStalactite(suf, spec.x, cy, h, !upper),
      );
      break;
    }

    case 'sig_crown_gate': {
      pushFloatingConstellation(top, bot, (suf, cy, h) =>
        suf === 'u'
          ? pushSpinner(suf, 'crystal_cross', spec.x, cy, 72, 1.05, 0)
          : suf === 'l'
            ? pushPulseRing(suf, spec.x, cy, 30, 0.16)
            : pushCompactMono(suf, spec.x, cy, h, 42, 0),
      );
      break;
    }
  }

  return { x: spec.x, centerY: effCenter };
}

/**
 * Final-40% Sprint Escalation (D020):
 * Compresses longitudinal encounter spacing by exactly 20.0% across the final 40% (60% -> 100%)
 * of Levels 2–20+, turning every finish into an exhilarating sprint into the Light Curtain.
 */
function sprintProgressFrac(u: number, enableSprint: boolean): number {
  if (!enableSprint) return u;
  const clamped = Math.max(0, Math.min(1, u));
  const splitU = 6 / 11;
  if (clamped <= splitU) {
    return (clamped / splitU) * 0.60;
  }
  return 0.60 + ((clamped - splitU) / (1 - splitU)) * 0.40;
}

/**
 * Generate rhythmic open-sky Sawtooth encounters with 1 compact constellation set-piece,
 * >= 52m runway (75m on L1), staggered high/mid/low sky pockets (D020), and Final-40% sprint.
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
  sigCount: 1;
  dynScale?: number;
  midlineKeepOut?: number;
  sigFrac?: number;
  phraseMode?: 'wave' | 'stair' | 'arch' | 'valley' | 'crown';
  enableSprint?: boolean;
}): EncounterSpec[] {
  const {
    count,
    startX: rawStartX,
    endX: rawEndX,
    sigGapU,
    waveAmpU,
    waveFreq,
    phaseOffset,
    skyArchs,
    sigArch,
    sigCount: _sigCount,
    dynScale = 1,
    midlineKeepOut = 0,
    sigFrac = 0.56,
    phraseMode = 'wave',
    enableSprint = true,
  } = opts;

  const startX = Math.round(rawStartX * X_SCALE);
  const endX = Math.round(rawEndX * X_SCALE);

  const out: EncounterSpec[] = [];
  const totalSpan = endX - startX;
  const sigIndex = Math.round((count - 1) * sigFrac);
  const sigIndices = new Set<number>([sigIndex]);

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const x = Math.round(startX + sprintProgressFrac(t, enableSprint) * totalSpan);
    const isSig = sigIndices.has(i);
    const isBeforeSig = sigIndices.has(i + 1);
    const wasPrevSig = sigIndices.has(i - 1);
    const prevSpec = out.length > 0 ? out[out.length - 1] : null;
    void phraseMode;
    const rawSin = Math.sin(i * waveFreq + phaseOffset);
    const sign = rawSin >= 0 ? 1 : -1;
    // Keep only first 2 obstacles after launch runway off midline so <5s early deaths stay <= 10%;
    // subsequent encounters stagger naturally across high, mid, and low sky pockets (D020).
    const earlyKeepOut = i === 0 ? 0.84 : i === 1 ? 0.68 : 0;
    const keepOut = midlineKeepOut >= 0.5 ? Math.max(midlineKeepOut, earlyKeepOut) : earlyKeepOut;
    const shapedMag = keepOut > 0
      ? Math.max(keepOut, Math.pow(Math.abs(rawSin), 0.72))
      : Math.abs(rawSin);
    let centerY: number;
    if (isSig) {
      const prevInUpper = (prevSpec?.centerY ?? 490) <= 490;
      centerY = prevInUpper ? 565 : 425;
    } else if (isBeforeSig) {
      centerY = sign < 0 ? 225 : 755;
    } else if (wasPrevSig && prevSpec) {
      const gateWasUpper = prevSpec.centerY <= 490;
      centerY = gateWasUpper ? 745 : 235;
    } else {
      centerY = Math.round(490 + sign * shapedMag * waveAmpU * (0.86 + 0.14 * t));
    }

    const arch = isSig ? sigArch : skyArchs[i % skyArchs.length];
    if (!isSig && !isBeforeSig && !wasPrevSig && keepOut > 0 && Math.abs(centerY - 490) < 92) {
      centerY = centerY >= 490 ? 585 : 395;
    }

    out.push({
      x,
      centerY,
      gapU: sigGapU,
      arch,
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
    // L1: approachable warm-up (~3.92x clearance, >= 75m runway), target 85-95%
    encounters: buildOpenSkyEncounters({
      count: 10, startX: 800, endX: 5120,
      sigGapU: 141, waveAmpU: 195, waveFreq: 0.92, phaseOffset: -0.52,
      skyArchs: ['sky_mono', 'sky_lshard'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 0.90, midlineKeepOut: 0.88,
      sigFrac: 0.56, phraseMode: 'wave', enableSprint: false,
    }),
  },
  {
    levelNumber: 2, dimensionId: 1, stage: 2, lengthM: 600,
    // Target 50-60% (~3.39x corridor, >= 2.0 simultaneous threats)
    encounters: buildOpenSkyEncounters({
      count: 22, startX: 590, endX: 5560,
      sigGapU: 122, waveAmpU: 202, waveFreq: 1.14, phaseOffset: -0.85,
      skyArchs: ['sky_mono', 'sky_orb', 'sky_lshard', 'sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 0.68, midlineKeepOut: 0.28,
      sigFrac: 0.56, phraseMode: 'wave',
    }),
  },
  {
    levelNumber: 3, dimensionId: 1, stage: 3, lengthM: 640,
    // Target 40-50% (~3.06x corridor)
    encounters: buildOpenSkyEncounters({
      count: 25, startX: 590, endX: 5940,
      sigGapU: 110, waveAmpU: 225, waveFreq: 1.18, phaseOffset: -1.55,
      skyArchs: ['sky_mono', 'sky_orb', 'sky_lshard', 'sky_orb'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 1.05, midlineKeepOut: 0.20,
      sigFrac: 0.44, phraseMode: 'wave',
    }),
  },
  {
    levelNumber: 4, dimensionId: 1, stage: 4, lengthM: 680,
    // Target 28-38% (~2.78x corridor)
    encounters: buildOpenSkyEncounters({
      count: 32, startX: 620, endX: 6340,
      sigGapU: 100, waveAmpU: 240, waveFreq: 1.56, phaseOffset: -1.35,
      skyArchs: ['sky_orb', 'sky_lshard', 'sky_orb', 'sky_mono'],
      sigArch: 'sig_mono_gate', sigCount: 1, dynScale: 1.26, midlineKeepOut: 0.28,
      sigFrac: 0.72, phraseMode: 'wave',
    }),
  },

  // ===================== DIMENSION 2: VELVET PRISM (L5–L8) =====================
  {
    levelNumber: 5, dimensionId: 2, stage: 1, lengthM: 575,
    // Target 65-75% (~3.33x corridor)
    encounters: buildOpenSkyEncounters({
      count: 22, startX: 610, endX: 5300,
      sigGapU: 120, waveAmpU: 215, waveFreq: 1.26, phaseOffset: -0.35,
      skyArchs: ['sky_cross', 'sky_orb', 'sky_lshard', 'sky_petal'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 0.92, midlineKeepOut: 0.28,
      sigFrac: 0.54, phraseMode: 'stair',
    }),
  },
  {
    levelNumber: 6, dimensionId: 2, stage: 2, lengthM: 625,
    // Target 50-60% (~3.31x corridor)
    encounters: buildOpenSkyEncounters({
      count: 24, startX: 595, endX: 5780,
      sigGapU: 119, waveAmpU: 210, waveFreq: 1.12, phaseOffset: -1.35,
      skyArchs: ['sky_cross', 'sky_orb', 'sky_petal', 'sky_lshard'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 0.96, midlineKeepOut: 0.16,
      sigFrac: 0.68, phraseMode: 'stair',
    }),
  },
  {
    levelNumber: 7, dimensionId: 2, stage: 3, lengthM: 675,
    // Target 40-50% (~2.94x corridor)
    encounters: buildOpenSkyEncounters({
      count: 27, startX: 590, endX: 6280,
      sigGapU: 106, waveAmpU: 235, waveFreq: 1.20, phaseOffset: -0.85,
      skyArchs: ['sky_cross', 'sky_petal', 'sky_orb', 'sky_lshard'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 1.22, midlineKeepOut: 0.14,
      sigFrac: 0.60, phraseMode: 'stair',
    }),
  },
  {
    levelNumber: 8, dimensionId: 2, stage: 4, lengthM: 710,
    // Target 28-38% (~2.75x corridor)
    encounters: buildOpenSkyEncounters({
      count: 32, startX: 590, endX: 6640,
      sigGapU: 99, waveAmpU: 225, waveFreq: 1.34, phaseOffset: -0.65,
      skyArchs: ['sky_cross', 'sky_orb', 'sky_petal', 'sky_orb'],
      sigArch: 'sig_cross_gate', sigCount: 1, dynScale: 1.24, midlineKeepOut: 0.16,
      sigFrac: 0.74, phraseMode: 'stair',
    }),
  },

  // ===================== DIMENSION 3: UMBRAL SPIRE (L9–L12) =====================
  {
    levelNumber: 9, dimensionId: 3, stage: 1, lengthM: 600,
    // Target 65-75% (~3.33x corridor)
    encounters: buildOpenSkyEncounters({
      count: 23, startX: 610, endX: 5520,
      sigGapU: 118, waveAmpU: 245, waveFreq: 1.22, phaseOffset: -0.35,
      skyArchs: ['sky_pendulum', 'sky_stalactite', 'sky_cross', 'sky_orb'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 0.84, midlineKeepOut: 0.34,
      sigFrac: 0.44, phraseMode: 'arch',
    }),
  },
  {
    levelNumber: 10, dimensionId: 3, stage: 2, lengthM: 650,
    // Target 50-60% (~3.00x corridor)
    encounters: buildOpenSkyEncounters({
      count: 26, startX: 595, endX: 6000,
      sigGapU: 106, waveAmpU: 225, waveFreq: 1.16, phaseOffset: -2.2,
      skyArchs: ['sky_pendulum', 'sky_cross', 'sky_petal', 'sky_orb'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 1.05, midlineKeepOut: 0.18,
      sigFrac: 0.68, phraseMode: 'arch',
    }),
  },
  {
    levelNumber: 11, dimensionId: 3, stage: 3, lengthM: 700,
    // Target 40-50% (~2.92x corridor)
    encounters: buildOpenSkyEncounters({
      count: 28, startX: 625, endX: 6500,
      sigGapU: 103, waveAmpU: 240, waveFreq: 1.22, phaseOffset: -1.55,
      skyArchs: ['sky_pendulum', 'sky_stalactite', 'sky_petal', 'sky_orb'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 1.31, midlineKeepOut: 0.14,
      sigFrac: 0.44, phraseMode: 'arch',
    }),
  },
  {
    levelNumber: 12, dimensionId: 3, stage: 4, lengthM: 740,
    // Target 28-38% (~2.78x corridor)
    encounters: buildOpenSkyEncounters({
      count: 32, startX: 590, endX: 6900,
      sigGapU: 98, waveAmpU: 245, waveFreq: 1.28, phaseOffset: -2.05,
      skyArchs: ['sky_comet', 'sky_petal', 'sky_pendulum', 'sky_cross'],
      sigArch: 'sig_stal_pend_gate', sigCount: 1, dynScale: 1.22, midlineKeepOut: 0.14,
      sigFrac: 0.74, phraseMode: 'arch',
    }),
  },

  // ===================== DIMENSION 4: SOLAR DRIFT (L13–L16) =====================
  {
    levelNumber: 13, dimensionId: 4, stage: 1, lengthM: 625,
    // Target 65-75% (~3.33x corridor)
    encounters: buildOpenSkyEncounters({
      count: 23, startX: 610, endX: 5760,
      sigGapU: 120, waveAmpU: 225, waveFreq: 1.22, phaseOffset: -0.35,
      skyArchs: ['sky_pulse', 'sky_comet', 'sky_pulse', 'sky_cross'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 0.86, midlineKeepOut: 0.28,
      sigFrac: 0.44, phraseMode: 'valley',
    }),
  },
  {
    levelNumber: 14, dimensionId: 4, stage: 2, lengthM: 675,
    // Target 50-60% (~3.15x corridor)
    encounters: buildOpenSkyEncounters({
      count: 27, startX: 595, endX: 6240,
      sigGapU: 111, waveAmpU: 230, waveFreq: 1.16, phaseOffset: -1.55,
      skyArchs: ['sky_pulse', 'sky_comet', 'sky_cross', 'sky_comet'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 1.06, midlineKeepOut: 0.16,
      sigFrac: 0.68, phraseMode: 'valley',
    }),
  },
  {
    levelNumber: 15, dimensionId: 4, stage: 3, lengthM: 725,
    // Target 40-50% (~2.90x corridor)
    encounters: buildOpenSkyEncounters({
      count: 32, startX: 590, endX: 6740,
      sigGapU: 102, waveAmpU: 245, waveFreq: 1.42, phaseOffset: -0.85,
      skyArchs: ['sky_orb', 'sky_petal', 'sky_pulse', 'sky_comet'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 1.32, midlineKeepOut: 0.10,
      sigFrac: 0.54, phraseMode: 'valley',
    }),
  },
  {
    levelNumber: 16, dimensionId: 4, stage: 4, lengthM: 770,
    // Target 28-38% (~2.78x corridor)
    encounters: buildOpenSkyEncounters({
      count: 37, startX: 590, endX: 7200,
      sigGapU: 97, waveAmpU: 245, waveFreq: 1.44, phaseOffset: -1.35,
      skyArchs: ['sky_cross', 'sky_petal', 'sky_lshard', 'sky_comet'],
      sigArch: 'sig_pulse_gate', sigCount: 1, dynScale: 1.52, midlineKeepOut: 0.18,
      sigFrac: 0.72, phraseMode: 'valley',
    }),
  },

  // ===================== DIMENSION 5: ASTRAL CROWN (L17–L20) =====================
  {
    levelNumber: 17, dimensionId: 5, stage: 1, lengthM: 650,
    // Target 65-75% (~3.23x corridor)
    encounters: buildOpenSkyEncounters({
      count: 24, startX: 605, endX: 5980,
      sigGapU: 116, waveAmpU: 215, waveFreq: 1.06, phaseOffset: -0.65,
      skyArchs: ['sky_cross', 'sky_pendulum', 'sky_pulse', 'sky_comet'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 0.90, midlineKeepOut: 0.30,
      sigFrac: 0.42, phraseMode: 'crown',
    }),
  },
  {
    levelNumber: 18, dimensionId: 5, stage: 2, lengthM: 700,
    // Target 50-60% (~3.06x corridor)
    encounters: buildOpenSkyEncounters({
      count: 28, startX: 595, endX: 6480,
      sigGapU: 109, waveAmpU: 225, waveFreq: 1.16, phaseOffset: -2.05,
      skyArchs: ['sky_petal', 'sky_comet', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 1.12, midlineKeepOut: 0.16,
      sigFrac: 0.68, phraseMode: 'crown',
    }),
  },
  {
    levelNumber: 19, dimensionId: 5, stage: 3, lengthM: 750,
    // Target 40-50% (~2.89x corridor)
    encounters: buildOpenSkyEncounters({
      count: 32, startX: 595, endX: 6960,
      sigGapU: 103, waveAmpU: 245, waveFreq: 1.38, phaseOffset: -2.05,
      skyArchs: ['sky_comet', 'sky_cross', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 1.42, midlineKeepOut: 0.12,
      sigFrac: 0.44, phraseMode: 'crown',
    }),
  },
  {
    levelNumber: 20, dimensionId: 5, stage: 4, lengthM: 800,
    // Target 28-38% (~2.73x corridor)
    encounters: buildOpenSkyEncounters({
      count: 36, startX: 595, endX: 7460,
      sigGapU: 97, waveAmpU: 265, waveFreq: 1.54, phaseOffset: -0.85,
      skyArchs: ['sky_comet', 'sky_petal', 'sky_pendulum', 'sky_pulse'],
      sigArch: 'sig_crown_gate', sigCount: 1, dynScale: 1.26, midlineKeepOut: 0.09,
      sigFrac: 0.58, phraseMode: 'crown',
    }),
  },
];

function pointClearOfHazards(x: number, y: number, hazards: readonly Hazard[], minDistU: number): boolean {
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    const hx = h.meetX ?? h.x;
    let hy = h.baseY;
    if (h.kind === 'stalactite') {
      const dir = h.anchorTop === false ? -1 : 1;
      hy = h.y + dir * h.height * 0.5;
    } else if (h.kind === 'pendulum') {
      const dir = h.anchorTop === false ? -1 : 1;
      hy = h.y + dir * h.height * 0.65;
    }
    const halfX = h.width * 0.5 + (h.kind === 'pendulum' ? h.height * Math.sin(h.swingAmp ?? 0.25) : 0);
    const halfY =
      (h.kind === 'crystal_cross' || h.kind === 'twin_petal'
        ? h.width * 0.5
        : h.kind === 'pulse_ring'
          ? h.width * 0.5 * (1 + (h.pulseAmp ?? 0))
          : h.height * 0.5) + (h.oscAmp ?? 0);
    const dx = Math.max(0, Math.abs(x - hx) - halfX);
    const dy = Math.max(0, Math.abs(y - hy) - halfY);
    if (Math.hypot(dx, dy) < minDistU) return false;
  }
  return true;
}

function nudgeToClearSky(
  x: number,
  prefY: number,
  hazards: readonly Hazard[],
  minDistU: number,
  minY: number,
  maxY: number,
): { x: number; y: number } {
  if (pointClearOfHazards(x, prefY, hazards, minDistU)) {
    return { x, y: prefY };
  }
  const offsets = [90, -90, 150, -150, 220, -220, 290, -290];
  for (const dy of offsets) {
    const cy = Math.max(minY, Math.min(maxY, prefY + dy));
    if (pointClearOfHazards(x, cy, hazards, minDistU)) {
      return { x, y: cy };
    }
  }
  for (const dx of [110, -110, 180, -180]) {
    if (pointClearOfHazards(x + dx, prefY, hazards, minDistU)) {
      return { x: x + dx, y: prefY };
    }
  }
  return { x, y: prefY };
}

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
  const lanterns: CrystalLantern[] = [];

  if (levelNumber === 1) {
    const onboardingArcs: [number, number][] = [
      [Math.round(240 * X_SCALE), 480],
      [Math.round(400 * X_SCALE), 360],
      [Math.round(555 * X_SCALE), 290],
      [Math.round(700 * X_SCALE), 390],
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
    const firstX = encounters[0]?.x ?? Math.round(600 * X_SCALE);
    const leadX1 = Math.round(firstX * 0.44);
    const leadX2 = Math.round(firstX * 0.78);
    shards.push(
      { id: `l${levelNumber}_lead1`, x: leadX1, y: 420, radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 0.4 },
      { id: `l${levelNumber}_lead2`, x: leadX2, y: 310, radius: TUNING.SHARD_RADIUS_U, collected: false, pulsePhase: 1.1 },
    );
  }

  encounters.forEach((spec, idx) => {
    const built = buildEncounter(`l${levelNumber}_e${idx + 1}`, spec, idx, hazards);
    const rawShardY =
      !spec.arch.startsWith('sig_') && idx % 2 === 1
        ? Math.max(95, built.centerY - 120)
        : Math.max(110, Math.min(890, built.centerY));
    const safeShard = nudgeToClearSky(built.x, rawShardY, hazards, 66, 85, 895);
    shards.push({
      id: `l${levelNumber}_s${idx + 1}`,
      x: safeShard.x,
      y: safeShard.y,
      radius: TUNING.SHARD_RADIUS_U,
      collected: false,
      pulsePhase: idx * 0.75,
    });

    // Risky dodge-curve & high-sky pocket collectible shard arcs every ~2-3s on L2+ (D021)
    if (levelNumber >= 2 && !spec.arch.startsWith('sig_') && idx % 3 === 1) {
      const pocketY = idx % 6 === 1 ? 185 : Math.max(135, Math.min(855, built.centerY + (idx % 2 === 0 ? -95 : 95)));
      const arcOffsets = [-82, 82] as const;
      arcOffsets.forEach((dx, k) => {
        const arcPos = nudgeToClearSky(built.x + dx, pocketY, hazards, 66, 95, 885);
        shards.push({
          id: `l${levelNumber}_arc_${idx + 1}_${k + 1}`,
          x: arcPos.x,
          y: arcPos.y,
          radius: TUNING.SHARD_RADIUS_U,
          collected: false,
          pulsePhase: idx * 0.5 + k * 0.6,
        });
      });
    }
  });

  // Full-sky compact hazards (y in [-340, +160]) + altitude-tracking hunter projectiles (y < 220u) (D021)
  if (levelNumber >= 2) {
    const firstX = encounters[0]?.x ?? Math.round(600 * X_SCALE);
    const hiStart = Math.max(Math.round(620 * X_SCALE), firstX + 280);
    const hiEnd = lengthUnits - Math.round(380 * X_SCALE);
    const hiAlts = [-305, -140, 50, -235, -55, 130];
    const hiSpacing = 580;
    const hiCount = Math.max(6, Math.floor((hiEnd - hiStart) / hiSpacing) + 1);
    for (let k = 0; k < hiCount; k++) {
      const frac = hiCount === 1 ? 0.5 : k / (hiCount - 1);
      const hx = Math.round(hiStart + frac * (hiEnd - hiStart));
      const hy = hiAlts[(k + levelNumber) % hiAlts.length];
      hazards.push(
        makeHazard({
          id: `l${levelNumber}_hi_${k + 1}`,
          kind: dimensionId === 4 && k % 3 === 1 ? 'pulse_ring' : 'monolith',
          x: hx,
          y: hy,
          width: dimensionId === 4 && k % 3 === 1 ? 76 : 78,
          height: dimensionId === 4 && k % 3 === 1 ? 76 : 78,
          pulseAmp: dimensionId === 4 && k % 3 === 1 ? 0.14 : undefined,
          liveRadius: dimensionId === 4 && k % 3 === 1 ? 38 : undefined,
          oscAmp: 42,
          oscFreq: 1.75 + (k % 3) * 0.1,
          oscPhase: k * 1.35,
          highAltitude: true,
        }),
      );
    }

    // Telegraphed altitude-tracking right-edge hunter projectiles whenever traveler enters y < 220u (D021)
    const huntStart = firstX + 240;
    const huntEnd = lengthUnits - Math.round(500 * X_SCALE);
    const huntSpacing = 480;
    const huntCount = Math.max(6, Math.floor((huntEnd - huntStart) / huntSpacing) + 1);
    const huntOffsets = [0, -56, 56, 0, -44, 44];
    for (let k = 0; k < huntCount; k++) {
      const frac = huntCount === 1 ? 0.5 : k / (huntCount - 1);
      const triggerX = Math.round(huntStart + frac * (huntEnd - huntStart));
      hazards.push(
        makeHazard({
          id: `l${levelNumber}_hunt_${k + 1}`,
          kind: 'comet',
          x: triggerX + 5000,
          meetX: triggerX + 520,
          launchTriggerX: triggerX,
          launched: false,
          y: -900,
          baseY: -900,
          width: 62,
          height: 62,
          vx: -405,
          highAltitude: true,
          trackHighSky: true,
          trackYOffset: huntOffsets[(k + levelNumber) % huntOffsets.length],
          oscPhase: k * 0.8,
        }),
      );
    }
  }

  // Final pass guaranteeing every shard keeps >= 62u distance from all hazards (54u magnet clarity)
  for (const s of shards) {
    const clr = nudgeToClearSky(s.x, s.y, hazards, 64, 75, 900);
    s.x = clr.x;
    s.y = clr.y;
  }

  // Original Companion Rescue Mechanic (D017): 1-2 Crystal Lanterns in optional high/low sky pockets
  if (levelNumber === 1) {
    const pos = nudgeToClearSky(Math.round(lengthUnits * 0.52), 135, hazards, 95, 70, 240);
    lanterns.push({
      id: `l1_lantern_1`,
      x: pos.x,
      y: pos.y,
      radius: TUNING.LANTERN_RADIUS_U,
      rescued: false,
      pulsePhase: 0.4,
      pocket: 'high',
    });
  } else {
    const highPos = nudgeToClearSky(
      Math.round(lengthUnits * 0.36),
      145,
      hazards,
      98,
      95,
      215,
    );
    const lowPos = nudgeToClearSky(
      Math.round(lengthUnits * 0.72),
      785,
      hazards,
      98,
      710,
      845,
    );
    lanterns.push(
      {
        id: `l${levelNumber}_lantern_1`,
        x: highPos.x,
        y: highPos.y,
        radius: TUNING.LANTERN_RADIUS_U,
        rescued: false,
        pulsePhase: 0.3,
        pocket: 'high',
      },
      {
        id: `l${levelNumber}_lantern_2`,
        x: lowPos.x,
        y: lowPos.y,
        radius: TUNING.LANTERN_RADIUS_U,
        rescued: false,
        pulsePhase: 1.7,
        pocket: 'low',
      },
    );
  }

  const portalApproachX = lengthUnits - Math.round(220 * X_SCALE);
  const finClear = nudgeToClearSky(portalApproachX, 500, hazards, 66, 200, 800);
  shards.push({
    id: `l${levelNumber}_fin`,
    x: finClear.x,
    y: finClear.y,
    radius: TUNING.SHARD_RADIUS_U,
    collected: false,
    pulsePhase: 2.1,
  });

  const portal: PortalState = {
    x: lengthUnits,
    y: TUNING.WORLD_HEIGHT * 0.5,
    height: TUNING.WORLD_HEIGHT,
    pullRadius: 0,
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
    lanterns,
    portal,
    spawnX: 0,
    spawnY: 460,
  };
}

/**
 * Zero-Death Tension-Release Bonus Rift (450m, 38 dense stacked horizontal columns x 3 rows = 114 shards — D017.5).
 * With 54u magnetic vacuum pull + flying shard trails, gliding straight through harvests all 3 rows effortlessly.
 */
export function createBonusRift(afterLevel: number): LevelDefinition {
  const lengthM = TUNING.BONUS_RIFT_LENGTH_M;
  const lengthUnits = lengthM * TUNING.UNITS_PER_METER;
  const shards: ResonanceShard[] = [];
  const cols = 42;
  const rowOffsets = [-42, 0, 42] as const;
  for (let c = 0; c < cols; c++) {
    const frac = c / (cols - 1);
    const x = Math.round(580 + frac * (lengthUnits - 1160));
    const plateauY =
      475 -
      Math.sin(frac * Math.PI * 2.2) * 58 -
      Math.sin(frac * Math.PI) * 28;
    for (let r = 0; r < rowOffsets.length; r++) {
      shards.push({
        id: `bonus_${afterLevel}_c${c + 1}_r${r + 1}`,
        x,
        y: Math.round(plateauY + rowOffsets[r]),
        radius: TUNING.SHARD_RADIUS_U,
        collected: false,
        pulsePhase: c * 0.28 + r * 0.4,
      });
    }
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
    lanterns: [],
    portal: {
      x: lengthUnits,
      y: TUNING.WORLD_HEIGHT * 0.5,
      height: TUNING.WORLD_HEIGHT,
      pullRadius: 0,
      entered: false,
      warpProgress: 0,
    },
    spawnX: 0,
    spawnY: 460,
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

  const countByStage: Record<KishoStage, number> = { 1: 23, 2: 26, 3: 28, 4: 30 };
  const count = countByStage[stage];
  const sigGapByStage: Record<KishoStage, number> = { 1: 120, 2: 114, 3: 108, 4: 101 };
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
  const sigIndices = new Set<number>([Math.round((count - 1) * 0.62)]);

  const startX = Math.round(620 * X_SCALE); // Strictly >= 52m crisp Draw-The-Line action runway (D017–D020)
  const endX = lengthM * TUNING.UNITS_PER_METER - Math.round(400 * X_SCALE);
  const totalSpan = endX - startX;
  const encounters: EncounterSpec[] = [];
  const phaseShift = -0.35 - (safeLevel % 5) * 0.42;
  const sigIndex = Math.round((count - 1) * 0.62);

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const x = Math.round(startX + sprintProgressFrac(t, true) * totalSpan);
    const isSig = sigIndices.has(i);
    const rawSin = Math.sin(i * 1.18 + phaseShift);
    const prevCenter = encounters.length > 0 ? encounters[encounters.length - 1].centerY : 490;
    let centerY: number;
    if (isSig) {
      centerY = prevCenter <= 490 ? 555 : 435;
    } else if (i === sigIndex - 1) {
      centerY = rawSin < 0 ? 245 : 735;
    } else if (i === sigIndex + 1) {
      centerY = prevCenter <= 490 ? 735 : 245;
    } else if (i <= 1) {
      centerY = Math.round(490 + (rawSin >= 0 ? 1 : -1) * (175 + rand() * 45));
    } else {
      centerY = Math.round(490 + rawSin * (185 + stage * 18));
    }

    encounters.push({
      x,
      centerY,
      gapU: sigGapU,
      arch: isSig ? sigArch : skyPool[Math.floor(rand() * skyPool.length)],
      dynScale: 0.92 + (stage - 1) * 0.06,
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
