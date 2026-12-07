import { TUNING } from '../tuning.ts';
import type { Hazard, ResonanceShard } from './types.ts';

export interface EncounterCorridor {
  x: number;
  centerY: number;
  gapU: number;
  topBoundY: number;
  bottomBoundY: number;
}

export interface LevelDifficultyMetrics {
  levelNumber: number;
  dimensionId: number;
  stage: number;
  lengthM: number;
  hazardCount: number;
  dynamicCount: number;
  hazardsPer100m: number;
  minGapU: number;
  minClearanceRatio: number;
  meanAbsGateSlope: number;
  nDensity: number;
  nTightness: number;
  dynamicShare: number;
  nVertDelta: number;
  nLength: number;
  D: number;
  levelOpenSkyPct: number;
  minFrameOpenSkyPct: number;
  firstHazardEdgeM: number;
  signatureSetPieceCount: number;
  encounters: EncounterCorridor[];
}

export function estimateHazardAreaU2(h: Hazard): number {
  switch (h.kind) {
    case 'monolith':
      return h.width * h.height;
    case 'l_shard': {
      const arm = h.width * TUNING.L_SHARD_ARM_RATIO;
      return arm * h.height + (h.width - arm) * arm;
    }
    case 'orb':
    case 'comet': {
      const r = h.width * TUNING.ORB_RADIUS_RATIO;
      return Math.PI * r * r;
    }
    case 'crystal_cross':
      return Math.max(0, 2 * h.width * h.height - h.height * h.height);
    case 'twin_petal':
      return h.width * h.height * 1.76;
    case 'stalactite':
      return (
        h.height * 0.54 * h.width +
        h.height * 0.46 * h.width * TUNING.STALACTITE_TIP_WIDTH_RATIO
      );
    case 'pendulum': {
      const bobR = h.width * 0.5;
      return Math.PI * bobR * bobR + h.height * TUNING.PENDULUM_ROD_HALF_WIDTH_U * 2;
    }
    case 'pulse_ring': {
      const effR = h.width * 0.5 * (1 + (h.pulseAmp ?? 0) * 0.5);
      return Math.PI * effR * effR;
    }
  }
}

function hazardHalfSpanX(h: Hazard): number {
  switch (h.kind) {
    case 'pendulum':
      return h.height * Math.sin(Math.min(Math.PI * 0.48, h.swingAmp ?? 0.25)) + h.width * 0.5;
    case 'crystal_cross':
    case 'twin_petal':
      return h.width * 0.5;
    case 'pulse_ring':
      return h.width * 0.5 * (1 + (h.pulseAmp ?? 0));
    default:
      return h.width * 0.5;
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hazardVerticalSpan(h: Hazard): [number, number] {
  const amp = h.oscAmp ?? 0;
  switch (h.kind) {
    case 'monolith': {
      const c = Math.abs(Math.cos(h.angle));
      const s = Math.abs(Math.sin(h.angle));
      const halfY = h.width * 0.5 * s + h.height * 0.5 * c;
      return [h.baseY - amp - halfY, h.baseY + amp + halfY];
    }
    case 'l_shard': {
      const halfMax = Math.hypot(h.width * 0.5, h.height * 0.5);
      // Use axis-aligned span when unrotated / PI-rotated for clean corridor math
      const nearAxis = Math.abs(Math.sin(h.angle)) < 0.05;
      const halfY = nearAxis ? h.height * 0.5 : halfMax;
      return [h.baseY - amp - halfY, h.baseY + amp + halfY];
    }
    case 'orb':
    case 'comet': {
      const r = h.width * TUNING.ORB_RADIUS_RATIO;
      return [h.baseY - amp - r, h.baseY + amp + r];
    }
    case 'crystal_cross': {
      // Rotating 4-arm pinwheel sweeps radius = width * 0.5
      const r = h.width * 0.5;
      return [h.baseY - amp - r, h.baseY + amp + r];
    }
    case 'twin_petal': {
      const r = h.width * 0.5;
      return [h.baseY - amp - r, h.baseY + amp + r];
    }
    case 'stalactite': {
      const topDir = h.anchorTop === false ? -1 : 1;
      return topDir > 0 ? [h.y, h.y + h.height] : [h.y - h.height, h.y];
    }
    case 'pendulum': {
      const dir = h.anchorTop === false ? -1 : 1;
      const bobR = h.width * 0.5;
      const tipY = h.y + dir * h.height;
      const minY = Math.min(h.y, tipY - bobR);
      const maxY = Math.max(h.y, tipY + bobR);
      return [minY, maxY];
    }
    case 'pulse_ring': {
      const maxR = h.width * 0.5 * (1 + (h.pulseAmp ?? 0));
      return [h.baseY - amp - maxR, h.baseY + amp + maxR];
    }
  }
}

export function isHazardDynamic(h: Hazard): boolean {
  return (
    h.vx !== 0 ||
    h.vy !== 0 ||
    h.oscAmp > 0 ||
    h.angularSpeed !== 0 ||
    (h.swingAmp ?? 0) > 0 ||
    (h.pulseAmp ?? 0) > 0
  );
}

function clusterHazards(hazards: readonly Hazard[]): Hazard[][] {
  if (hazards.length === 0) return [];
  const sorted = [...hazards].sort((a, b) => (a.meetX ?? a.x) - (b.meetX ?? b.x));

  const clusters: Hazard[][] = [];
  for (const h of sorted) {
    const hx = h.meetX ?? h.x;
    const prev = clusters[clusters.length - 1];
    if (!prev) {
      clusters.push([h]);
    } else {
      const lastX = prev[prev.length - 1].meetX ?? prev[prev.length - 1].x;
      if (hx - lastX <= TUNING.DIFFICULTY_ENCOUNTER_CLUSTER_U) {
        prev.push(h);
      } else {
        clusters.push([h]);
      }
    }
  }
  return clusters;
}

/**
 * Cluster hazards longitudinally (<= 120u apart) and compute each encounter's widest
 * unobstructed vertical safe corridor inside [PLAYFIELD_CEILING_Y, PLAYFIELD_FLOOR_Y].
 */
export function computeEncounterCorridors(hazards: readonly Hazard[]): EncounterCorridor[] {
  const clusters = clusterHazards(hazards);
  if (clusters.length === 0) return [];

  const ceiling: number = TUNING.PLAYFIELD_CEILING_Y;
  const floor: number = TUNING.PLAYFIELD_FLOOR_Y;
  const corridors: EncounterCorridor[] = [];

  for (const cluster of clusters) {
    const meanX =
      cluster.reduce((acc, h) => acc + (h.meetX ?? h.x), 0) / cluster.length;
    const intervals = cluster
      .map((h) => {
        const [y0, y1] = hazardVerticalSpan(h);
        return [Math.max(ceiling, y0), Math.min(floor, y1)] as [number, number];
      })
      .filter(([y0, y1]) => y1 > y0)
      .sort((a, b) => a[0] - b[0]);

    const merged: Array<[number, number]> = [];
    for (const iv of intervals) {
      const last = merged[merged.length - 1];
      if (!last || iv[0] > last[1]) {
        merged.push([iv[0], iv[1]]);
      } else {
        last[1] = Math.max(last[1], iv[1]);
      }
    }

    let bestGap = 0;
    let bestTop = ceiling;
    let bestBot = floor;
    let cursor = ceiling;
    for (const [b0, b1] of merged) {
      if (b0 > cursor) {
        const g = b0 - cursor;
        if (g > bestGap) {
          bestGap = g;
          bestTop = cursor;
          bestBot = b0;
        }
      }
      cursor = Math.max(cursor, b1);
    }
    if (floor > cursor) {
      const g = floor - cursor;
      if (g > bestGap) {
        bestGap = g;
        bestTop = cursor;
        bestBot = floor;
      }
    }

    corridors.push({
      x: meanX,
      centerY: (bestTop + bestBot) * 0.5,
      gapU: bestGap,
      topBoundY: bestTop,
      bottomBoundY: bestBot,
    });
  }

  return corridors;
}

/**
 * Exact 5-Term Difficulty Index D(L) (Locked Decision D015 — Source 16):
 * D(L) = 0.25*nDensity + 0.25*nTightness + 0.20*DynamicShare + 0.15*nVertDelta + 0.15*nLength
 */
export function computeLevelDifficulty(params: {
  levelNumber: number;
  dimensionId: number;
  stage: number;
  lengthM: number;
  hazards: readonly Hazard[];
}): LevelDifficultyMetrics {
  const { levelNumber, dimensionId, stage, lengthM, hazards } = params;
  const hazardCount = hazards.length;
  const hazardsPer100m = hazardCount / Math.max(1, lengthM / 100);
  const nDensity = clamp01(
    (hazardsPer100m - TUNING.DIFFICULTY_DENSITY_MIN) /
      (TUNING.DIFFICULTY_DENSITY_MAX - TUNING.DIFFICULTY_DENSITY_MIN),
  );

  // Main-sky corridors exclude purely stratospheric highAltitude hazards (which never narrow [26, 982] flight lanes)
  const mainSkyHazards = hazards.filter((h) => !h.highAltitude);
  const encounters = computeEncounterCorridors(mainSkyHazards);
  const clusters = clusterHazards(mainSkyHazards);
  const signatureSetPieceCount = clusters.filter((c) => c.length >= 2).length;

  let minGapU = TUNING.PLAYFIELD_FLOOR_Y - TUNING.PLAYFIELD_CEILING_Y;
  for (const enc of encounters) {
    if (enc.gapU < minGapU) minGapU = enc.gapU;
  }

  const lengthUnits = lengthM * TUNING.UNITS_PER_METER;
  let totalAreaU2 = 0;
  let minEdgeX = lengthUnits;
  const cachedSpans = hazards.map((h) => {
    const area = estimateHazardAreaU2(h);
    totalAreaU2 += area;
    const cx = h.meetX ?? h.x;
    const hw = hazardHalfSpanX(h);
    const leftEdge = cx - hw;
    if (leftEdge < minEdgeX) minEdgeX = leftEdge;
    return { area, leftEdge, rightEdge: cx + hw };
  });

  const levelOpenSkyPct = clamp01(1 - totalAreaU2 / (lengthUnits * TUNING.WORLD_HEIGHT));
  const frameArea = TUNING.WORLD_WIDTH * TUNING.WORLD_HEIGHT;
  let minFrameOpenSkyPct = 1;
  const maxWinX = Math.max(0, lengthUnits - TUNING.WORLD_WIDTH);
  for (let wx = 0; wx <= maxWinX; wx += 40) {
    const wxEnd = wx + TUNING.WORLD_WIDTH;
    let visArea = 0;
    for (const s of cachedSpans) {
      if (s.rightEdge >= wx && s.leftEdge <= wxEnd) {
        visArea += s.area;
      }
    }
    const open = clamp01(1 - visArea / frameArea);
    if (open < minFrameOpenSkyPct) minFrameOpenSkyPct = open;
  }
  const firstHazardEdgeM = minEdgeX / TUNING.UNITS_PER_METER;

  const minClearanceRatio = minGapU / TUNING.DIFFICULTY_TRAVELER_DIAMETER_U;
  const invLoose = 1 / TUNING.DIFFICULTY_CLEARANCE_LOOSE;
  const invTight = 1 / TUNING.DIFFICULTY_CLEARANCE_TIGHT;
  const nTightness = clamp01((1 / Math.max(0.1, minClearanceRatio) - invLoose) / (invTight - invLoose));

  let dynamicCount = 0;
  for (const h of hazards) {
    if (isHazardDynamic(h)) dynamicCount++;
  }
  const dynamicShare = hazardCount > 0 ? dynamicCount / hazardCount : 0;

  let slopeSum = 0;
  let slopeCount = 0;
  for (let i = 0; i + 1 < encounters.length; i++) {
    const dxNorm = Math.max(
      1,
      (encounters[i + 1].x - encounters[i].x) * (10 / TUNING.UNITS_PER_METER),
    );
    const dy = Math.abs(encounters[i + 1].centerY - encounters[i].centerY);
    slopeSum += dy / dxNorm;
    slopeCount++;
  }
  const meanAbsGateSlope = slopeCount > 0 ? slopeSum / slopeCount : 0;
  const nVertDelta = clamp01(
    (meanAbsGateSlope - TUNING.DIFFICULTY_SLOPE_MIN) /
      (TUNING.DIFFICULTY_SLOPE_MAX - TUNING.DIFFICULTY_SLOPE_MIN),
  );

  const nLength = clamp01(
    (lengthM - TUNING.LEVEL_LENGTH_MIN_M) /
      (TUNING.LEVEL_LENGTH_MAX_M - TUNING.LEVEL_LENGTH_MIN_M),
  );

  const D =
    0.25 * nDensity +
    0.25 * nTightness +
    0.20 * dynamicShare +
    0.15 * nVertDelta +
    0.15 * nLength;

  return {
    levelNumber,
    dimensionId,
    stage,
    lengthM,
    hazardCount,
    dynamicCount,
    hazardsPer100m,
    minGapU,
    minClearanceRatio,
    meanAbsGateSlope,
    nDensity,
    nTightness,
    dynamicShare,
    nVertDelta,
    nLength,
    D,
    levelOpenSkyPct,
    minFrameOpenSkyPct,
    firstHazardEdgeM,
    signatureSetPieceCount,
    encounters,
  };
}

export function relativeLuminance(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Alpha-composite a semi-transparent drop-shadow edge over an opaque sky hex color
 * and compute WCAG contrast ratio for crisp white-over-shadow separation on mid-tone skies (D017).
 */
export function compositeHexOver(
  fgR: number,
  fgG: number,
  fgB: number,
  alpha: number,
  bgHex: string,
): string {
  const clean = bgHex.startsWith('#') ? bgHex.slice(1) : bgHex;
  const bgR = parseInt(clean.slice(0, 2), 16);
  const bgG = parseInt(clean.slice(2, 4), 16);
  const bgB = parseInt(clean.slice(4, 6), 16);
  const inv = 1 - alpha;
  const r = Math.round(fgR * alpha + bgR * inv);
  const g = Math.round(fgG * alpha + bgG * inv);
  const b = Math.round(fgB * alpha + bgB * inv);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function shadowBackedWhiteCR(bgHex: string): number {
  // D022 locked crisp drop-shadow: rgba(8, 18, 32, 0.52)
  const edge = compositeHexOver(8, 18, 32, 0.52, bgHex);
  return wcagContrastRatio('#FFFFFF', edge);
}

/**
 * Verify minimum distance between shards and hazard bounding radii (protects 54u magnetic readability).
 */
export function computeMinShardHazardClearanceU(
  shards: readonly ResonanceShard[],
  hazards: readonly Hazard[],
): number {
  if (shards.length === 0 || hazards.length === 0) return Infinity;
  let minClear = Infinity;
  for (const s of shards) {
    for (const h of hazards) {
      const hx = h.meetX ?? h.x;
      let hy = h.baseY;
      if (h.kind === 'stalactite') {
        const dir = h.anchorTop === false ? -1 : 1;
        hy = h.y + dir * h.height * 0.5;
      } else if (h.kind === 'pendulum') {
        const dir = h.anchorTop === false ? -1 : 1;
        hy = h.y + dir * h.height * 0.65;
      }
      const approxHalfX = hazardHalfSpanX(h);
      const [y0, y1] = hazardVerticalSpan(h);
      const approxHalfY = Math.max(20, (y1 - y0) * 0.5);
      const dx = Math.max(0, Math.abs(s.x - hx) - approxHalfX);
      const dy = Math.max(0, Math.abs(s.y - hy) - approxHalfY);
      const d = Math.hypot(dx, dy);
      if (d < minClear) minClear = d;
    }
  }
  return minClear;
}
