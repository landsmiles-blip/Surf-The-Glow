import { TUNING } from '../tuning.ts';
import type { Hazard, PortalState, ResonanceShard } from './types.ts';

export interface LevelDefinition {
  dimensionId: 1 | 2;
  lengthUnits: number;
  hazards: Hazard[];
  shards: ResonanceShard[];
  portal: PortalState;
  spawnX: number;
  spawnY: number;
}

/**
 * Compute initial spawn X for a moving horizontal orb so that at cruising pace
 * (BASE_VX) it encounters the traveler at `meetX`, giving fair telegraphing
 * without drifting early into the onboarding zone.
 */
function orbStartX(meetX: number, vx: number): number {
  return Math.round(meetX * (1 - vx / TUNING.BASE_VX));
}

/**
 * Deterministic level generator for the 2-Dimension vertical slice (Source 07 §7.3):
 * - Dimension 1 (Aether Mist): 0–150m (0–1500u) zero-death onboarding; 165m–570m rhythmic
 *   mix of Obsidian Monoliths, sculpted L-Shards, and incoming Ember Void Orbs.
 * - Dimension 2 (Velvet Prism): 105m–572m rhythmic mix of Rotating Crystal Crosses,
 *   Twin Astral Petals, and fast incoming Rose Comet Orbs.
 * - Both award 16 Resonance Shards and finish at 600m (6000u) Dimensional Portal.
 */
export function createLevel(dimensionId: 1 | 2): LevelDefinition {
  const lengthUnits = TUNING.LEVEL_LENGTH_M * TUNING.UNITS_PER_METER; // 6000u
  const hazards: Hazard[] = [];
  const shards: ResonanceShard[] = [];

  if (dimensionId === 1) {
    // Dimension 1 — Aether Mist: Onboarding Shards in 0–150m (zero hazards before 1500u!)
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
        id: `d1_onboard_s${idx + 1}`,
        x,
        y,
        radius: TUNING.SHARD_RADIUS_U,
        collected: false,
        pulsePhase: idx * 0.7,
      });
    });

    // 165m–568m: Obsidian Monoliths, sculpted L-Shards, and fast Ember Void Orbs
    // All gates keep >= 355u clear corridor; single lanes keep >= 280u clearance.
    const d1Specs: Array<{
      id: string;
      kind: Hazard['kind'];
      x: number;
      y: number;
      w: number;
      h: number;
      vx?: number;
      angle?: number;
      oscAmp?: number;
      oscFreq?: number;
    }> = [
      { id: 'd1_monolith_1', kind: 'monolith', x: 1650, y: 745, w: 56, h: 250 },
      { id: 'd1_monolith_2', kind: 'monolith', x: 2000, y: 250, w: 56, h: 250 },
      { id: 'd1_lshard_1', kind: 'l_shard', x: 2380, y: 580, w: 110, h: 160, angle: 0 },
      { id: 'd1_orb_1', kind: 'orb', x: orbStartX(2740, -165), y: 440, w: 34, h: 34, vx: -165 },
      { id: 'd1_monolith_3', kind: 'monolith', x: 3120, y: 175, w: 58, h: 210 },
      { id: 'd1_monolith_4', kind: 'monolith', x: 3120, y: 760, w: 58, h: 240 }, // 360u center gate
      { id: 'd1_monolith_5', kind: 'monolith', x: 3500, y: 390, w: 175, h: 50 }, // Horizontal obsidian beam
      { id: 'd1_lshard_2', kind: 'l_shard', x: 3880, y: 360, w: 115, h: 165, angle: Math.PI },
      { id: 'd1_orb_2', kind: 'orb', x: orbStartX(4250, -195), y: 580, w: 36, h: 36, vx: -195 },
      { id: 'd1_monolith_6', kind: 'monolith', x: 4620, y: 480, w: 54, h: 190, oscAmp: 85, oscFreq: 1.5 },
      { id: 'd1_lshard_3', kind: 'l_shard', x: 5020, y: 220, w: 105, h: 150, angle: Math.PI },
      { id: 'd1_monolith_7', kind: 'monolith', x: 5020, y: 770, w: 56, h: 240 }, // 355u mixed gate
      { id: 'd1_orb_3', kind: 'orb', x: orbStartX(5360, -215), y: 410, w: 34, h: 34, vx: -215 },
      { id: 'd1_monolith_8', kind: 'monolith', x: 5680, y: 730, w: 56, h: 230 },
    ];

    d1Specs.forEach((spec, idx) => {
      hazards.push({
        id: spec.id,
        kind: spec.kind,
        x: spec.x,
        y: spec.y,
        width: spec.w,
        height: spec.h,
        vx: spec.vx ?? 0,
        vy: 0,
        baseY: spec.y,
        oscAmp: spec.oscAmp ?? 0,
        oscFreq: spec.oscFreq ?? 0,
        oscPhase: idx * 1.05,
        angle: spec.angle ?? 0,
        angularSpeed: 0,
        telegraphShownAtMs: null,
        firstVisibleAtMs: null,
        encounterCounted: false,
      });
    });

    // 10 mid-course shards (16 total) rewarding clean swoop lines
    const midShards: [number, number][] = [
      [1650, 430],
      [2000, 560],
      [2380, 340],
      [3120, 460],
      [3500, 620],
      [3880, 650],
      [4440, 330],
      [5020, 470],
      [5360, 620],
      [5760, 470],
    ];
    midShards.forEach(([x, y], idx) => {
      shards.push({
        id: `d1_s${idx + 1}`,
        x,
        y,
        radius: TUNING.SHARD_RADIUS_U,
        collected: false,
        pulsePhase: idx * 0.85,
      });
    });
  } else {
    // Dimension 2 — Velvet Prism: Rotating Crystal Crosses, Twin Astral Petals & Rose Comet Orbs
    const d2Specs: Array<{
      id: string;
      kind: Hazard['kind'];
      x: number;
      y: number;
      w: number;
      h: number;
      omega?: number;
      vx?: number;
      angle?: number;
      oscAmp?: number;
      oscFreq?: number;
    }> = [
      { id: 'd2_cross_1', kind: 'crystal_cross', x: 1050, y: 550, w: 165, h: 26, omega: 1.05 },
      { id: 'd2_petal_1', kind: 'twin_petal', x: 1420, y: 360, w: 155, h: 28, omega: -0.65, oscAmp: 45, oscFreq: 1.2 },
      { id: 'd2_orb_1', kind: 'orb', x: orbStartX(1800, -175), y: 510, w: 34, h: 34, vx: -175 },
      { id: 'd2_cross_2', kind: 'crystal_cross', x: 2160, y: 680, w: 175, h: 26, omega: 1.2 },
      { id: 'd2_cross_3', kind: 'crystal_cross', x: 2550, y: 240, w: 165, h: 26, omega: 1.3 },
      { id: 'd2_cross_4', kind: 'crystal_cross', x: 2550, y: 770, w: 165, h: 26, omega: -1.3 }, // 365u gate
      { id: 'd2_petal_2', kind: 'twin_petal', x: 2940, y: 440, w: 165, h: 28, omega: 0.75, oscAmp: 60, oscFreq: 1.35 },
      { id: 'd2_orb_2', kind: 'orb', x: orbStartX(3320, -210), y: 380, w: 34, h: 34, vx: -210 },
      { id: 'd2_cross_5', kind: 'crystal_cross', x: 3700, y: 520, w: 185, h: 28, omega: -1.35 },
      { id: 'd2_petal_3', kind: 'twin_petal', x: 4100, y: 250, w: 155, h: 26, omega: 0.7 },
      { id: 'd2_petal_4', kind: 'twin_petal', x: 4100, y: 760, w: 155, h: 26, omega: -0.7 }, // 350u gate
      { id: 'd2_orb_3', kind: 'orb', x: orbStartX(4480, -230), y: 610, w: 34, h: 34, vx: -230 },
      { id: 'd2_cross_6', kind: 'crystal_cross', x: 4880, y: 460, w: 180, h: 28, omega: 1.45, oscAmp: 70, oscFreq: 1.5 },
      { id: 'd2_petal_5', kind: 'twin_petal', x: 5260, y: 360, w: 165, h: 28, omega: -0.85 },
      { id: 'd2_orb_4', kind: 'orb', x: orbStartX(5520, -245), y: 620, w: 34, h: 34, vx: -245 },
      { id: 'd2_cross_7', kind: 'crystal_cross', x: 5720, y: 350, w: 165, h: 26, omega: -1.4 },
    ];

    d2Specs.forEach((spec, idx) => {
      hazards.push({
        id: spec.id,
        kind: spec.kind,
        x: spec.x,
        y: spec.y,
        width: spec.w,
        height: spec.h,
        vx: spec.vx ?? 0,
        vy: 0,
        baseY: spec.y,
        oscAmp: spec.oscAmp ?? 0,
        oscFreq: spec.oscFreq ?? 0,
        oscPhase: idx * 0.85,
        angle: spec.angle ?? idx * 0.45,
        angularSpeed: spec.omega ?? 0,
        telegraphShownAtMs: null,
        firstVisibleAtMs: null,
        encounterCounted: false,
      });
    });

    // 16 well-placed shards across Dimension 2
    const d2Shards: [number, number][] = [
      [520, 500],
      [780, 440],
      [1050, 300],
      [1420, 620],
      [1800, 310],
      [2160, 390],
      [2550, 505],
      [2940, 720],
      [3320, 600],
      [3700, 260],
      [4100, 505],
      [4480, 380],
      [4880, 740],
      [5260, 690],
      [5520, 400],
      [5820, 510],
    ];
    d2Shards.forEach(([x, y], idx) => {
      shards.push({
        id: `d2_s${idx + 1}`,
        x,
        y,
        radius: TUNING.SHARD_RADIUS_U,
        collected: false,
        pulsePhase: idx * 0.65,
      });
    });
  }

  const portal: PortalState = {
    x: lengthUnits,
    y: TUNING.WORLD_HEIGHT * 0.5,
    height: TUNING.PORTAL_HEIGHT,
    pullRadius: TUNING.PORTAL_PULL_RADIUS,
    entered: false,
    warpProgress: 0,
  };

  return {
    dimensionId,
    lengthUnits,
    hazards,
    shards,
    portal,
    spawnX: 0,
    spawnY: 460,
  };
}
