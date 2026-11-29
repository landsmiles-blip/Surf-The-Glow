/**
 * Single Source of Truth for Riftline — Locked Session 003 (Source 07, C1–C5).
 * Every physics, layout, audio, visual contrast, and retry constant lives here.
 * Snapshotted automatically into every dev telemetry export.
 */

export interface DimensionPalette {
  id: 1 | 2;
  name: string;
  subtitle: string;
  bgTop: string;
  bgBottom: string;
  ambientOuter: string;
  ribbonPrimary: string;
  ribbonGlow: string;
  ribbonShimmer: string;
  travelerCore: string;
  travelerRing: string;
  hazardFill: string;
  hazardRim: string;
  hazardGlow: string;
  shardFill: string;
  shardRim: string;
  portalOuter: string;
  portalInner: string;
  telegraphColor: string;
  /** Pentatonic/Lydian MIDI-like frequencies in Hz for musical harmony */
  scaleHz: readonly number[];
  /** Warm ambient pad chord root frequencies (Hz, low-passed <= 900 Hz) */
  padChordHz: readonly (readonly number[])[];
  /** Procedural chill-trance soundtrack tempo (BPM) */
  musicBpm: number;
}

export const TUNING = {
  // World & Units (C1.6, C2.1)
  WORLD_WIDTH: 720,
  WORLD_HEIGHT: 1000,
  TRAVELER_VIEWPORT_X: 200, // ~1.96s look-ahead at BASE_VX = 265
  UNITS_PER_METER: 10, // 1m = 10u
  LEVEL_LENGTH_M: 600, // 600m = 6000u (~22.6s at BASE_VX)
  ONBOARDING_SAFE_M: 150, // Dimension 1 zero-death zone (0–150m)
  PORTAL_HEIGHT: 260,
  PORTAL_PULL_RADIUS: 65,
  PORTAL_WARP_DURATION_S: 0.6,

  // Physics (C1 — D007 constant across all Dimensions)
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  TRAVELER_RADIUS: 17,
  RIBBON_RADIUS: 3.5,
  BASE_VX: 265,
  MIN_VX: 185,
  MAX_VX: 390,
  VX_CRUISE_STIFFNESS: 2.2, // Gentle return toward cruising pace so horizontal speed never stalls
  GRAVITY: 590, // Tuned for readable air-throw hang-time & smooth catch windows (D012)
  MAX_SPEED: 1400, // |v| <= 1400 u/s
  RIBBON_RESTITUTION: 0.30, // Crisp bounce strictly gated > 60 u/s (H2′ safe)
  RESTITUTION_SPEED_THRESHOLD: 60, // Resting contact below 60 u/s normal impact speed
  RIBBON_WHIP_TRANSFER_K: 0.42, // Bounded upward draw-whip launch transfer on non-ghost bounces
  RIBBON_WHIP_TRANSFER_MAX: 210, // u/s cap on upward whip impulse
  RIBBON_RAMP_LAUNCH_MAX: 95, // u/s subtle lift off ascending slopes on bounces
  FORWARD_ASSIST_K: 0.18, // k * g * sin(theta)
  FORWARD_ASSIST_CAP: 140, // u/s^2 cap
  RIBBON_MAX_AGE: 2.4, // s (C1/H2′ Class D time-fade cap)
  RIBBON_FADE_START: 1.6, // s
  RIBBON_FLASH_BEFORE_DEATH: 0.15, // 150ms warning flash before deletion
  RIBBON_SNAKE_MAX_ARC_U: 420, // Sliding-window snake arc-length cap: tail smoothly reels in as head draws (D012)
  MIN_SEGMENT_DIST: 10, // u
  SPAWN_CLEAR_MARGIN: 2, // Extra clearance beyond r + ribbonR before ghost becomes solid
  PLAYFIELD_CEILING_Y: 26,
  PLAYFIELD_FLOOR_Y: 982,

  // Hazard & Collectible Geometry Ratios (Single Source of Truth for Solver + Renderer)
  L_SHARD_ARM_RATIO: 0.44,
  ORB_RADIUS_RATIO: 0.46,
  TWIN_PETAL_HALF_ANGLE_RAD: Math.PI / 6,
  HAZARD_HITBOX_FORGIVENESS_U: 2,
  SHARD_RADIUS_U: 14,

  // Visual Juice (D008)
  SQUASH_MAX: 0.14,
  SQUASH_RECOVERY_MS: 120,
  HIT_STOP_MS: 55,
  CAMERA_SHAKE_DECAY_S: 0.22,
  CAMERA_SHAKE_AMP: 9,

  // Fairness Telegraphing
  TELEGRAPH_LEAD_S: 0.75,

  // Centered Vertical Arcade Stage & Bottom Indirect Pad (Director Override D011)
  STAGE_PLAYFIELD_FRACTION: 0.72,
  STAGE_PAD_FRACTION: 0.28,
  STAGE_WIDE_ASPECT_THRESHOLD: 0.56, // viewportW / viewportH > 0.56 => centered vertical stage
  STAGE_HEIGHT_WIDTH_RATIO: 0.54, // Desktop/tablet stageW = Math.round(viewportH * 0.54)
  STAGE_SHORT_HEIGHT_THRESHOLD_PX: 460, // Landscape phones (e.g. 844x390)
  STAGE_SHORT_HEIGHT_WIDTH_RATIO: 0.62, // Keeps bottom pad spacious and readable on short viewports
  PAD_ACTIVE_WIDTH_FRACTION: 0.94,
  PAD_ACTIVE_HEIGHT_FRACTION: 0.88,
  PAD_MAP_REL_X_MIN: -50, // u relative to travelerX
  PAD_MAP_REL_X_MAX: 518, // 0% dead pad width across look-ahead
  PAD_MAP_Y_MIN: 80, // 8% of WORLD_HEIGHT
  PAD_MAP_Y_MAX: 964, // D012 H1′ floor-death fix: leaves 38.5u ball-center margin above PLAYFIELD_FLOOR_Y=982
  MAX_DPR: 2,
  ENABLE_DIRECT_MOUSE_DRAW: false, // C2.6 deferred behind feature flag (OFF by default)

  // Retry Guard (§7.4)
  RETRY_ARM_DELAY_MS: 300, // Arm retry pad only on fresh pointerdown >= 300ms after death
  RETRY_LATENCY_BUDGET_MS: 150,

  // Cushion Acoustic Engine (C3)
  AUDIO_MASTER_GAIN: 0.501, // -6 dB headroom
  AUDIO_COMP_THRESHOLD_DB: -10,
  AUDIO_COMP_KNEE_DB: 0,
  AUDIO_COMP_RATIO: 20,
  AUDIO_COMP_ATTACK_S: 0.002,
  AUDIO_COMP_RELEASE_S: 0.1,
  AUDIO_CLIP_CEILING: 0.88, // 20*log10(0.88) = -1.11 dBFS (hard guarantee <= -1 dBFS)
  AUDIO_PAD_LOWPASS_HZ: 850, // <= 900 Hz warm bed
  AUDIO_PINK_NOISE_DURATION_S: 2.0,
  AUDIO_PLUCK_MAX_VOICES: 6,
  AUDIO_PLUCK_COOLDOWN_MS: 70,
  AUDIO_PLUCK_SCALE_RESET_MS: 400,
  AUDIO_PLUCK_SPEED_THRESHOLD: 60, // Synced with RESTITUTION_SPEED_THRESHOLD

  // Hazard Visual Gate (§6)
  HAZARD_RIM_WIDTH_U: 3,

  // Persistence (C4)
  SAVE_SCHEMA_VERSION: 2,
  SAVE_DEBOUNCE_MS: 2000,
  SAVE_MAX_BYTES: 16384, // < 16 KiB
} as const;

export const DIMENSIONS: readonly DimensionPalette[] = [
  {
    id: 1,
    name: 'Aether Mist',
    subtitle: 'Dimension I · Twilight Currents',
    bgTop: '#040C1A',
    bgBottom: '#0C253D',
    ambientOuter: '#020711',
    ribbonPrimary: '#FFFFFF', // Pure luminous white energy beam (>= 15:1 contrast, D012)
    ribbonGlow: '#FFFFFF',
    ribbonShimmer: '#EAF6FF',
    travelerCore: '#FFFFFF',
    travelerRing: '#9CEBFF',
    hazardFill: '#0B1F3B', // Deep twilight sapphire-glass blended with Image-1 midnight ocean
    hazardRim: '#FFB085', // Luminous moon-coral rim (>= 7.5:1 against #0C253D and #0B1F3B)
    hazardGlow: 'rgba(116, 224, 255, 0.34)',
    shardFill: '#FFF5D1',
    shardRim: '#52D8FF',
    portalOuter: '#52D8FF',
    portalInner: '#FFF5D1',
    telegraphColor: '#FFB085',
    // C Lydian pentatonic (C4, D4, E4, F#4, G4, A4, B4, D5)
    scaleHz: [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 587.33],
    // Warm driving C-Lydian chord progression for 118 BPM escalating melodic pulse (D012)
    padChordHz: [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 293.66, 369.99], // D6/C Lydian lift
      [164.81, 246.94, 329.63, 392.0], // Em7
      [110.0, 164.81, 246.94, 329.63], // Am9
    ],
    musicBpm: 118,
  },
  {
    id: 2,
    name: 'Velvet Prism',
    subtitle: 'Dimension II · Astral Lattice',
    bgTop: '#0C061C',
    bgBottom: '#231144',
    ambientOuter: '#060311',
    ribbonPrimary: '#FFFFFF', // Pure luminous white energy beam (>= 16:1 contrast, D012)
    ribbonGlow: '#FFFFFF',
    ribbonShimmer: '#F5ECFF',
    travelerCore: '#FFFFFF',
    travelerRing: '#E6A8FF',
    hazardFill: '#1C0D38', // Rich royal-amethyst crystal blended with Velvet Prism sky
    hazardRim: '#FF80B5', // Iridescent orchid-blossom rim (>= 6.2:1 against #231144 and #1C0D38)
    hazardGlow: 'rgba(230, 168, 255, 0.38)',
    shardFill: '#FFF4C2',
    shardRim: '#E6A8FF',
    portalOuter: '#E6A8FF',
    portalInner: '#FFF8E2',
    telegraphColor: '#FF80B5',
    // D Lydian pentatonic (D4, E4, F#4, G#4, A4, B4, C#5, E5)
    scaleHz: [293.66, 329.63, 369.99, 415.3, 440.0, 493.88, 554.37, 659.25],
    // Warm driving D-Lydian chord progression for 124 BPM escalating melodic pulse (D012)
    padChordHz: [
      [146.83, 220.0, 277.18, 369.99], // Dmaj7
      [164.81, 246.94, 329.63, 415.3], // E6/D Lydian lift
      [185.0, 277.18, 369.99, 440.0], // F#m7
      [123.47, 185.0, 277.18, 369.99], // Bm9
    ],
    musicBpm: 124,
  },
] as const;

export function getDimensionPalette(id: 1 | 2): DimensionPalette {
  return id === 2 ? DIMENSIONS[1] : DIMENSIONS[0];
}
