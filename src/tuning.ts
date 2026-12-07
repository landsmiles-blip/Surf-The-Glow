/**
 * Single Source of Truth for Surf The Glow (Riftline) — Locked D001–D016.
 * Every physics, layout, audio, visual contrast, skin, realm, open-sky, and difficulty constant lives here.
 * Snapshotted automatically into every dev telemetry export.
 */

export type DimensionId = 1 | 2 | 3 | 4 | 5;
export type KishoStage = 1 | 2 | 3 | 4;
export type SkinId =
  | 'astral_ring'
  | 'cosmic_donut'
  | 'neon_tire'
  | 'prism_wheel'
  | 'star_halo'
  | 'wisp_aurora';

export interface SkinSpec {
  id: SkinId;
  name: string;
  cost: number;
  tagline: string;
  primaryColor: string;
  accentColor: string;
}

export interface DimensionAudioSpec {
  id: DimensionId;
  name: string;
  hazardFamilyLabel: string;
  /** Pentatonic/Lydian/Dorian frequencies in Hz for musical harmony */
  scaleHz: readonly number[];
  /** Warm ambient pad chord root frequencies (Hz, low-passed <= 900 Hz) */
  padChordHz: readonly (readonly number[])[];
  /** Procedural chill-trance soundtrack tempo (BPM) */
  musicBpm: number;
  /** 16-step melodic arpeggio indices */
  arpPattern: readonly number[];
  /** 64-step Stage-4 crescendo motif (-1 = rest) */
  crescendoMotif: readonly number[];
}

export type HazardMaterial =
  | 'cloud_block'
  | 'pastel_blade'
  | 'city_beam'
  | 'ice_crystal'
  | 'neon_prism';

export interface RealmPalette {
  levelId: number; // 1..20
  dimensionId: DimensionId;
  stage: KishoStage;
  name: string;
  subtitle: string;
  hazardMaterial: HazardMaterial;
  bgTop: string;
  bgMid1: string;
  bgMid2: string;
  bgBottom: string;
  ambientOuter: string;
  cloudTint: string;
  peakTop: string;
  peakBot: string;
  wispRgb: string;
  deckRgb: string;
  ribbonPrimary: string;
  ribbonGlow: string;
  ribbonShimmer: string;
  travelerCore: string;
  travelerRing: string;
  hazardFill: string;
  hazardRim: string;
  hazardAccent: string;
  hazardGlow: string;
  shardFill: string;
  shardRim: string;
  portalOuter: string;
  portalInner: string;
  telegraphColor: string;
}

export const TUNING = {
  // World & Units (C1.6, C2.1, D016–D019 Speed-Parity ~0.73 screen-widths/sec & 20–29s clean runs)
  WORLD_WIDTH: 625,
  WORLD_HEIGHT: 1000,
  TRAVELER_VIEWPORT_X: 145, // ~1.055s visible look-ahead (480u / 455 u/s)
  UNITS_PER_METER: 16, // 550m-800m = 8800-12800u -> ~20-29s clean runs (D019)
  LEVEL_LENGTH_M: 600, // Baseline reference length (levels vary 550m–800m on Sawtooth curve)
  LEVEL_LENGTH_MIN_M: 550,
  LEVEL_LENGTH_MAX_M: 800,
  BONUS_RIFT_LENGTH_M: 450, // Zero-death tension-release 3-row shard corridor (~16s)
  BONUS_RIFT_INTERVAL: 3, // Every 3rd level (L3, L6, L9, L12, L15, L18, L21...)
  RUNWAY_SAFE_M: 52, // Crisp ~1.8s action runway after first touch on L2+ (D017)
  ONBOARDING_SAFE_M: 75, // Level 1 ~2.6s onboarding zone (0–75m)
  PORTAL_WARP_DURATION_S: 0.45, // Unmissable full-height Light Curtain 0.45s prism-burst (D017)

  // Physics (C1 — D007, D022 True Momentum Surfing)
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  TRAVELER_RADIUS: 17,
  RIBBON_RADIUS: 3.5,
  BASE_VX: 460, // Organic momentum cruising baseline (D022)
  LAUNCH_START_VX: 340,
  LAUNCH_RAMP_DURATION_S: 0.9, // Crisp ramp from launch hover before full wave momentum
  SOFT_MIN_VX: 250, // Gentle forward-recovery nudge when idle/airborne below cruise
  MIN_VX: -480, // D023: allows genuine half-pipe backward roll down steep curves into curved troughs
  MAX_VX: 800, // D023: smoothness-driven speed & downhill surge ceiling
  VX_RECOVERY_ACCEL: 420, // u/s^2 gentle forward-recovery nudge
  VX_CRUISE_STIFFNESS: 0.85, // Gentle airborne cruise regulation so drawn curves govern speed
  VX_SURGE_DECAY_STIFFNESS: 0.22, // Smoothness surges linger cleanly through open-sky arcs
  CLIMB_WALL_STOP_NX: -0.990, // D023: ~82 deg near-vertical wall cutoff (<= ~80 deg climbs cleanly)
  WALL_REBOUND_RESTITUTION: 0.55, // Half-pipe rebound off >= 82 deg vertical walls
  SMOOTH_KINK_THRESHOLD_RAD: 0.78, // ~44.7 deg alternating corner kink boundary (absorbs normal curves, scrubs jagged zigzags)
  SMOOTH_SURF_ACCEL: 540, // D023: base tangential acceleration on smooth continuous curves
  CLIMB_DRIVE_ACCEL: 420, // D023: smooth uphill tangential climb drive up to ~80 deg
  UPHILL_BRAKE_FACTOR: 0.22, // Minimal uphill gravity drag so momentum climbs smoothly
  JAGGED_KINK_SCRUB_MAX: 0.42, // Proportional tangential speed scrub on bumpy/jagged lines
  ROLLBACK_FREE_DURATION_S: 1.8, // Unimpeded half-pipe roll-back window before anti-stall assist
  GRAVITY: 720, // Crisp athletic throw-and-catch arcs
  MAX_SPEED: 1400, // |v| <= 1400 u/s
  OPEN_SKY_MAX_Y: -1200, // Vertical open-sky stratosphere ceiling (zero ceiling death)
  OPEN_SKY_RETURN_GRAVITY: 4200, // Smooth progressive return pull above y = 0
  OPEN_SKY_UPWARD_DAMP: 2.8, // Controlled hang-time in upper sky
  CAMERA_VERTICAL_TRIGGER_Y: 340, // Smooth vertical camera pan when traveler climbs above y = 340u
  CAMERA_VERTICAL_MAX_UP_Y: -380, // Legacy upper bound reference
  CAMERA_VERTICAL_SMOOTH_RATE: 6.5, // Exponential vertical camera tracking rate (1/s)
  CAMERA_ZOOM_TRIGGER_Y: 340, // D022 altitude threshold starting bird's-eye zoom-out
  CAMERA_ZOOM_FULL_OUT_Y: -560, // Altitude where bird's-eye camera reaches CAMERA_MIN_ZOOM
  CAMERA_MIN_ZOOM: 0.52, // Source 34 hard floor keeping orb & clusters crisp on mobile
  CAMERA_ZOOM_SMOOTH_RATE: 4.2, // Smooth damped zoom interpolation rate (1/s)
  CAMERA_ANCHOR_X_FRAC: 0.22, // Traveler horizontal anchor across full-screen adaptive viewports
  STATIONARY_MIN_SHARE: 0.90, // D022: >= 90% stationary hazards per level
  NEAR_MISS_MARGIN_U: 28, // Edge-of-your-seat skim margin around hazards
  NEAR_MISS_BONUS_SHARDS: 2,
  LEVEL_CLEAR_BONUS_SHARDS: 8, // 10-min pacing: first skin unlock in ~2-3 min, second at Minute 6-7 (D019)
  FLOW_TRIGGER_CHARGE: 5, // Chains needed (near-miss / air-catch / lantern) to trigger silent Glow Flow halo
  FLOW_DURATION_S: 3.5,
  WISP_SKIN_UNLOCK_COUNT: 6, // Cumulative rescued Firefly Wisps to unlock Wisp Crown skin (~Minute 6-8)
  RIBBON_RESTITUTION: 0.24, // Cushioned catch (no unwanted pogo); throws come from flicks/ramps
  RESTITUTION_SPEED_THRESHOLD: 60,
  RIBBON_WHIP_TRANSFER_K: 0.56,
  RIBBON_WHIP_TRANSFER_MAX: 330,
  RIBBON_RAMP_LAUNCH_MAX: 185,
  FORWARD_ASSIST_K: 0.56, // Strong organic acceleration along smooth downward/rolling waves
  FORWARD_ASSIST_CAP: 520,
  RIBBON_MAX_AGE: 2.8, // s (D023 long sweeping curve persistence while keeping Class D H2′ safe)
  RIBBON_FADE_START: 2.1, // s
  RIBBON_FLASH_BEFORE_DEATH: 0.15, // 150ms warning flash before deletion
  RIBBON_SNAKE_MAX_ARC_U: 960, // D023: long sweeping continuous snake across mobile & 16:9 desktop
  MIN_SEGMENT_DIST: 7, // Tight agile vertex spacing
  SPAWN_CLEAR_MARGIN: 2,
  PLAYFIELD_CEILING_Y: 26, // Nominal corridor bound for D(L) / UI headroom
  PLAYFIELD_FLOOR_Y: 982,

  // Hazard, Magnetic Shard & Companion Geometry Ratios (Single Source of Truth — D019)
  L_SHARD_ARM_RATIO: 0.44,
  ORB_RADIUS_RATIO: 0.46,
  TWIN_PETAL_HALF_ANGLE_RAD: Math.PI / 6,
  STALACTITE_TIP_WIDTH_RATIO: 0.52,
  PENDULUM_ROD_HALF_WIDTH_U: 4,
  HAZARD_HITBOX_FORGIVENESS_U: 2,
  SHARD_RADIUS_U: 14,
  SHARD_MAGNET_RADIUS_U: 56, // Effortless magnetic shard vacuum
  LANTERN_RADIUS_U: 20, // Crystal Lantern glowing silhouette radius
  LANTERN_PICKUP_RADIUS_U: 48, // Touch/rescue pickup radius for Crystal Lanterns
  WISP_BONUS_SHARDS: 5, // Bonus shards awarded per rescued Firefly Wisp companion
  COMPACT_HAZARD_MIN_U: 58, // Compact visible obstacle silhouettes (D020)
  COMPACT_HAZARD_MAX_U: 84, // Hard cap <= 84u (~2.47x ball diameter) while maintaining >= 85% open sky (D021)

  // Difficulty Formula D(L) & Open-Sky Constants (Locked D014–D022)
  HANDCRAFTED_LEVEL_COUNT: 20,
  DIFFICULTY_TRAVELER_DIAMETER_U: 36, // Locked formula denominator constant
  MIN_CLEARANCE_RATIO: 2.65, // >= 2.65x forced corridors on L2–L20; ~3.8x on L1
  DIFFICULTY_DENSITY_MIN: 1.2,
  DIFFICULTY_DENSITY_MAX: 12.0, // Scaled for stationary cluster cadence + high-sky clusters
  DIFFICULTY_CLEARANCE_LOOSE: 6.5,
  DIFFICULTY_CLEARANCE_TIGHT: 2.65,
  DIFFICULTY_SLOPE_MIN: 0.10,
  DIFFICULTY_SLOPE_MAX: 0.65,
  DIFFICULTY_ENCOUNTER_CLUSTER_U: 165,
  HIGH_SKY_TRACK_Y: 220, // Main/high sky divider for anti-cheese clusters (D022)
  OPEN_SKY_MIN_FRAME_PCT: 0.85, // >= 85% open sky per frame
  OPEN_SKY_MIN_LEVEL_PCT: 0.85, // >= 85% open sky across full level
  MAX_SIGNATURE_SETPIECES_PER_LEVEL: 16, // Stationary compact clusters separated by wide flight pockets (D022)
  RIBBON_DROP_SHADOW_COLOR: 'rgba(8, 18, 32, 0.52)', // Crisp white separation across every sky (CR >= 7.0:1)
  MIDTONE_SKY_L_MIN: 0.04, // Crisp Blueprint Blue & Midnight Navy through Electric Sky Cyan (D022)
  MIDTONE_SKY_L_MAX: 0.28,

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
  STAGE_WIDE_ASPECT_THRESHOLD: 0.56,
  STAGE_HEIGHT_WIDTH_RATIO: 0.54,
  STAGE_SHORT_HEIGHT_THRESHOLD_PX: 460,
  STAGE_SHORT_HEIGHT_WIDTH_RATIO: 0.62,
  PAD_ACTIVE_WIDTH_FRACTION: 0.94,
  PAD_ACTIVE_HEIGHT_FRACTION: 0.88,
  PAD_MAP_REL_X_MIN: -45,
  PAD_MAP_REL_X_MAX: 465,
  PAD_MAP_Y_MIN: 44,
  PAD_MAP_Y_MAX: 956,
  MAX_DPR: 2,
  ENABLE_DIRECT_MOUSE_DRAW: false,

  // Retry Guard (§7.4) & Monetization Guards (D013)
  RETRY_ARM_DELAY_MS: 300,
  RETRY_LATENCY_BUDGET_MS: 150,
  INTERSTITIAL_MIN_RETRIES: 3, // Never trigger interstitial during first 3 retries
  REWARDED_MULTIPLIERS: [2, 3, 5, 4, 2] as readonly number[],

  // Cushion Acoustic Engine (C3)
  AUDIO_MASTER_GAIN: 0.501, // -6 dB headroom
  AUDIO_COMP_THRESHOLD_DB: -10,
  AUDIO_COMP_KNEE_DB: 0,
  AUDIO_COMP_RATIO: 20,
  AUDIO_COMP_ATTACK_S: 0.002,
  AUDIO_COMP_RELEASE_S: 0.1,
  AUDIO_CLIP_CEILING: 0.88,
  AUDIO_PAD_LOWPASS_HZ: 850,
  AUDIO_PINK_NOISE_DURATION_S: 2.0,
  AUDIO_PLUCK_MAX_VOICES: 6,
  AUDIO_PLUCK_COOLDOWN_MS: 70,
  AUDIO_PLUCK_SCALE_RESET_MS: 400,
  AUDIO_PLUCK_SPEED_THRESHOLD: 60,

  // Hazard Visual Gate (§6)
  HAZARD_RIM_WIDTH_U: 3,

  // Persistence (C4 — v3 Schema)
  SAVE_SCHEMA_VERSION: 3,
  SAVE_DEBOUNCE_MS: 2000,
  SAVE_MAX_BYTES: 16384, // < 16 KiB
} as const;

export const SKINS: readonly SkinSpec[] = [
  {
    id: 'astral_ring',
    name: 'Astral Ring',
    cost: 0,
    tagline: 'Pure luminous orbital core',
    primaryColor: '#FFFFFF',
    accentColor: '#9CEBFF',
  },
  {
    id: 'cosmic_donut',
    name: 'Cosmic Donut',
    cost: 100,
    tagline: 'Glazed nebula ring with star sprinkles',
    primaryColor: '#FFE8F6',
    accentColor: '#FF8AD4',
  },
  {
    id: 'neon_tire',
    name: 'Neon Tire',
    cost: 220,
    tagline: 'Turquoise cyber-tread turbine',
    primaryColor: '#E8FFFF',
    accentColor: '#4EFFCE',
  },
  {
    id: 'prism_wheel',
    name: 'Prism Wheel',
    cost: 360,
    tagline: '8-facet iridescent crystal spinner',
    primaryColor: '#FFF8E8',
    accentColor: '#FFD66E',
  },
  {
    id: 'star_halo',
    name: 'Star Halo',
    cost: 550,
    tagline: 'Celestial crown with orbiting motes',
    primaryColor: '#FFFFFF',
    accentColor: '#FFE082',
  },
  {
    id: 'wisp_aurora',
    name: 'Wisp Crown',
    cost: 0,
    tagline: 'Rescued Firefly Wisp sanctuary aura (6 Wisps)',
    primaryColor: '#FFFDF0',
    accentColor: '#FFE885',
  },
] as const;

export const DIMENSIONS: readonly DimensionAudioSpec[] = [
  {
    id: 1,
    name: 'Aether Mist',
    hazardFamilyLabel: 'Cloud-Lanterns & Monoliths',
    scaleHz: [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 587.33], // C Lydian
    padChordHz: [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 293.66, 369.99], // D6
      [164.81, 246.94, 329.63, 392.0], // Em7
      [110.0, 164.81, 246.94, 329.63], // Am9
    ],
    musicBpm: 118,
    arpPattern: [0, 4, 2, 7, 4, 6, 2, 5, 0, 4, 3, 7, 4, 6, 5, 4],
    crescendoMotif: [
      4, -1, -1, 6, -1, -1, 7, -1, -1, -1, 6, -1, 4, -1, 2, -1,
      3, -1, -1, 4, -1, -1, 7, -1, -1, -1, 5, -1, 4, -1, -1, -1,
      2, -1, -1, 4, -1, -1, 6, -1, -1, -1, 7, -1, 6, -1, 4, -1,
      5, -1, -1, 4, -1, -1, 6, -1, -1, -1, 7, -1, -1, -1, -1, -1,
    ],
  },
  {
    id: 2,
    name: 'Velvet Prism',
    hazardFamilyLabel: 'Crystal Crosses & Twin Petals',
    scaleHz: [293.66, 329.63, 369.99, 415.3, 440.0, 493.88, 554.37, 659.25], // D Lydian
    padChordHz: [
      [146.83, 220.0, 277.18, 369.99], // Dmaj7
      [164.81, 246.94, 329.63, 415.3], // E6
      [185.0, 277.18, 369.99, 440.0], // F#m7
      [123.47, 185.0, 277.18, 369.99], // Bm9
    ],
    musicBpm: 124,
    arpPattern: [0, 4, 6, 7, 3, 7, 4, 2, 0, 5, 6, 7, 4, 6, 7, 5],
    crescendoMotif: [
      4, -1, 6, -1, 7, -1, -1, 6, -1, 4, -1, -1, 2, -1, -1, -1,
      3, -1, 4, -1, 7, -1, -1, 5, -1, 4, -1, 3, 4, -1, -1, -1,
      2, -1, 4, -1, 6, -1, -1, 7, -1, 6, -1, 4, 5, -1, -1, -1,
      6, -1, 7, -1, 4, -1, 6, -1, 7, -1, -1, -1, -1, -1, -1, -1,
    ],
  },
  {
    id: 3,
    name: 'Umbral Spire',
    hazardFamilyLabel: 'Rift Stalactites & Pendulum Gates',
    scaleHz: [220.0, 246.94, 261.63, 293.66, 329.63, 369.99, 392.0, 440.0], // A Dorian
    padChordHz: [
      [110.0, 164.81, 196.0, 261.63], // Am7
      [146.83, 220.0, 261.63, 369.99], // D9/A
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [123.47, 164.81, 246.94, 293.66], // Em7/B
    ],
    musicBpm: 122,
    arpPattern: [0, 2, 4, 7, 5, 4, 2, 1, 0, 3, 5, 7, 6, 4, 3, 2],
    crescendoMotif: [
      7, -1, 5, -1, 4, -1, -1, 2, -1, 4, -1, 5, 7, -1, -1, -1,
      6, -1, 4, -1, 5, -1, -1, 7, -1, 5, -1, 4, 2, -1, -1, -1,
      0, -1, 2, -1, 4, -1, -1, 5, -1, 7, -1, 6, 4, -1, -1, -1,
      5, -1, 7, -1, 6, -1, 4, -1, 7, -1, -1, -1, -1, -1, -1, -1,
    ],
  },
  {
    id: 4,
    name: 'Solar Drift',
    hazardFamilyLabel: 'Shooting Comets & Pulse Rings',
    scaleHz: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25], // F Lydian / C Maj Pentatonic bright
    padChordHz: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
      [164.81, 246.94, 329.63, 392.0], // Em7
      [146.83, 220.0, 261.63, 349.23], // Dm9
    ],
    musicBpm: 126,
    arpPattern: [0, 2, 4, 5, 7, 5, 4, 3, 0, 3, 5, 6, 7, 6, 4, 2],
    crescendoMotif: [
      5, -1, 7, -1, 6, -1, -1, 4, -1, 5, -1, 7, 6, -1, -1, -1,
      4, -1, 5, -1, 7, -1, -1, 5, -1, 4, -1, 2, 4, -1, -1, -1,
      3, -1, 5, -1, 7, -1, -1, 6, -1, 5, -1, 4, 5, -1, -1, -1,
      7, -1, 6, -1, 5, -1, 7, -1, 7, -1, -1, -1, -1, -1, -1, -1,
    ],
  },
  {
    id: 5,
    name: 'Astral Crown',
    hazardFamilyLabel: 'Combined Dimension Mastery',
    scaleHz: [329.63, 369.99, 415.3, 466.16, 493.88, 554.37, 622.25, 739.99], // E Lydian Celestial
    padChordHz: [
      [164.81, 246.94, 311.13, 415.3], // Emaj7
      [185.0, 277.18, 369.99, 466.16], // F#6
      [207.65, 311.13, 415.3, 493.88], // G#m7
      [138.59, 207.65, 311.13, 415.3], // C#m9
    ],
    musicBpm: 128,
    arpPattern: [0, 4, 6, 7, 5, 7, 6, 3, 1, 4, 6, 7, 4, 6, 7, 5],
    crescendoMotif: [
      7, -1, 6, -1, 7, -1, 4, -1, 6, -1, 7, -1, 5, -1, 4, -1,
      3, -1, 5, -1, 7, -1, 6, -1, 4, -1, 6, -1, 7, -1, -1, -1,
      4, -1, 6, -1, 7, -1, 5, -1, 7, -1, 6, -1, 4, -1, 2, -1,
      5, -1, 7, -1, 6, -1, 7, -1, 7, -1, -1, -1, -1, -1, -1, -1,
    ],
  },
] as const;

export const BONUS_RIFT_AUDIO: DimensionAudioSpec = {
  id: 1,
  name: 'Bonus Rift',
  hazardFamilyLabel: 'Zero-Death Shard Tunnel',
  scaleHz: [261.63, 329.63, 392.0, 493.88, 523.25, 587.33, 659.25, 783.99],
  padChordHz: [
    [130.81, 196.0, 261.63, 329.63],
    [174.61, 220.0, 293.66, 349.23],
    [196.0, 246.94, 293.66, 392.0],
    [130.81, 196.0, 246.94, 329.63],
  ],
  musicBpm: 120,
  arpPattern: [0, 2, 4, 6, 7, 6, 4, 2, 0, 3, 5, 7, 6, 4, 2, 1],
  crescendoMotif: [
    4, -1, 6, -1, 7, -1, 4, -1, 6, -1, 7, -1, 4, -1, 2, -1,
    3, -1, 5, -1, 7, -1, 6, -1, 4, -1, 6, -1, 7, -1, -1, -1,
    4, -1, 6, -1, 7, -1, 4, -1, 6, -1, 7, -1, 4, -1, 2, -1,
    5, -1, 6, -1, 7, -1, 7, -1, 7, -1, -1, -1, -1, -1, -1, -1,
  ],
};

/**
 * 20 Crisp Shouting Complementary Realms Interleaved Level-to-Level (D022):
 *  - Zero muddy brown/drab tones: Blueprint Blue, Sage Green, Twilight Violet, Electric Sky Cyan,
 *    Berry Magenta, Midnight Navy, Emerald Jade, Royal Indigo, Rose Crimson, Cobalt Ocean, etc.
 *  - Every consecutive transition (L -> L+1, including L20 -> L1) jumps sky hue >= 60 deg
 *    and switches obstacle material (`cloud_block` / `pastel_blade` / `city_beam` / `ice_crystal` / `neon_prism`).
 *  - Shouting solid complementary obstacle colors (Bright Red, Deep Crimson, Neon Hot Pink, Electric Magenta)
 *    paired with shouting deep golden collectibles (`#FFD700` / `#FFB800`) and uniform `#FF4E5B` danger arrows.
 *  - Shadow-backed white orb & snake (`rgba(8,18,32,0.52)`) achieve >= 7.0:1 CR across every sky.
 */
export const REALMS: readonly RealmPalette[] = [
  // L1 — Blueprint Blue (215°) + Shouting Bright Red / White
  {
    levelId: 1, dimensionId: 1, stage: 1,
    name: 'Blueprint Sky', subtitle: 'Azure Draft', hazardMaterial: 'cloud_block',
    bgTop: '#1B56A8', bgMid1: '#2262B8', bgMid2: '#2A6EC6', bgBottom: '#337BD4', ambientOuter: '#0A2248', cloudTint: '#F2FAFF',
    peakTop: '#133F82', peakBot: '#1B529E', wispRgb: '214, 240, 255', deckRgb: '234, 248, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCE4FF', ribbonShimmer: '#F2FAFF',
    travelerCore: '#FFFFFF', travelerRing: '#BCE4FF',
    hazardFill: '#D91432', hazardRim: '#FFFFFF', hazardAccent: '#FF4D6D', hazardGlow: 'rgba(255, 77, 109, 0.44)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#9CE4FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L2 — Sage Green (149°, dH=66°) + Shouting Deep Crimson
  {
    levelId: 2, dimensionId: 2, stage: 2,
    name: 'Sage Canopy', subtitle: 'Emerald Drift', hazardMaterial: 'pastel_blade',
    bgTop: '#226844', bgMid1: '#29764E', bgMid2: '#318459', bgBottom: '#3B9365', ambientOuter: '#0C2B1B', cloudTint: '#F2FFF8',
    peakTop: '#184A30', peakBot: '#21613F', wispRgb: '214, 255, 232', deckRgb: '234, 255, 243',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BEFFE0', ribbonShimmer: '#F2FFF8',
    travelerCore: '#FFFFFF', travelerRing: '#BEFFE0',
    hazardFill: '#B8082A', hazardRim: '#FFFFFF', hazardAccent: '#FF3B66', hazardGlow: 'rgba(255, 59, 102, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#9EFFD0', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L3 — Twilight Violet (268°, dH=119°) + Shouting Electric Rose-Red
  {
    levelId: 3, dimensionId: 3, stage: 1,
    name: 'Twilight Violet', subtitle: 'Astral Spire', hazardMaterial: 'city_beam',
    bgTop: '#532985', bgMid1: '#603296', bgMid2: '#6E3DA8', bgBottom: '#7C4AB8', ambientOuter: '#1E0B38', cloudTint: '#F9F2FF',
    peakTop: '#3B1A63', peakBot: '#4C247D', wispRgb: '240, 222, 255', deckRgb: '248, 236, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#E4C4FF', ribbonShimmer: '#FAF2FF',
    travelerCore: '#FFFFFF', travelerRing: '#E4C4FF',
    hazardFill: '#DC1650', hazardRim: '#FFFFFF', hazardAccent: '#FF7AA4', hazardGlow: 'rgba(255, 92, 146, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#E4C4FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L4 — Electric Sky Cyan (194°, dH=74°) + Shouting Magenta
  {
    levelId: 4, dimensionId: 4, stage: 1,
    name: 'Electric Cyan', subtitle: 'Crystal Rush', hazardMaterial: 'ice_crystal',
    bgTop: '#0C6582', bgMid1: '#117494', bgMid2: '#1783A4', bgBottom: '#1D91B3', ambientOuter: '#052B3B', cloudTint: '#F0FCFF',
    peakTop: '#094E69', peakBot: '#0F6787', wispRgb: '212, 250, 255', deckRgb: '234, 252, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B0F2FF', ribbonShimmer: '#F0FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#B0F2FF',
    hazardFill: '#C80E8E', hazardRim: '#FFFFFF', hazardAccent: '#FF6AD5', hazardGlow: 'rgba(255, 106, 213, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#A4F0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L5 — Berry Magenta (320°, dH=126°) + Deep Neon Crimson
  {
    levelId: 5, dimensionId: 5, stage: 1,
    name: 'Berry Horizon', subtitle: 'Fuchsia Prism', hazardMaterial: 'neon_prism',
    bgTop: '#7E215E', bgMid1: '#8E296B', bgMid2: '#9E3279', bgBottom: '#AE3D87', ambientOuter: '#2B0820', cloudTint: '#FFF2FA',
    peakTop: '#591442', peakBot: '#731E57', wispRgb: '255, 220, 242', deckRgb: '255, 236, 248',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD0EE', ribbonShimmer: '#FFF4FA',
    travelerCore: '#FFFFFF', travelerRing: '#FFD0EE',
    hazardFill: '#D41236', hazardRim: '#FFFFFF', hazardAccent: '#FF668A', hazardGlow: 'rgba(255, 92, 128, 0.48)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#FFD4EE', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L6 — Midnight Navy (224°, dH=96°) + Neon Hot Pink
  {
    levelId: 6, dimensionId: 1, stage: 2,
    name: 'Midnight Navy', subtitle: 'Cobalt Currents', hazardMaterial: 'cloud_block',
    bgTop: '#1A3478', bgMid1: '#21408C', bgMid2: '#294CA0', bgBottom: '#325AB5', ambientOuter: '#081233', cloudTint: '#EEF4FF',
    peakTop: '#0F1F4D', peakBot: '#162B66', wispRgb: '214, 228, 255', deckRgb: '234, 241, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BED2FF', ribbonShimmer: '#F2F6FF',
    travelerCore: '#FFFFFF', travelerRing: '#BED2FF',
    hazardFill: '#E01474', hazardRim: '#FFFFFF', hazardAccent: '#FF72B8', hazardGlow: 'rgba(255, 86, 174, 0.48)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#B8CEFF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L7 — Emerald Meadow (145°, dH=79°) + Bright Red
  {
    levelId: 7, dimensionId: 2, stage: 3,
    name: 'Emerald Meadow', subtitle: 'Verdant Blades', hazardMaterial: 'pastel_blade',
    bgTop: '#1E6B3E', bgMid1: '#257A48', bgMid2: '#2D8953', bgBottom: '#36975E', ambientOuter: '#0A2917', cloudTint: '#F2FFF6',
    peakTop: '#144B2B', peakBot: '#1C6339', wispRgb: '214, 255, 226', deckRgb: '234, 255, 240',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BAFFD0', ribbonShimmer: '#F2FFF6',
    travelerCore: '#FFFFFF', travelerRing: '#BAFFD0',
    hazardFill: '#D41132', hazardRim: '#FFFFFF', hazardAccent: '#FF5E78', hazardGlow: 'rgba(255, 74, 102, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#A4FFC2', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L8 — Royal Indigo (245°, dH=100°) + Hot Pink-Crimson
  {
    levelId: 8, dimensionId: 3, stage: 2,
    name: 'Royal Indigo', subtitle: 'Skyline Pulse', hazardMaterial: 'city_beam',
    bgTop: '#39328C', bgMid1: '#433B9E', bgMid2: '#4E46B0', bgBottom: '#5A52C0', ambientOuter: '#14113D', cloudTint: '#F4F2FF',
    peakTop: '#262163', peakBot: '#332C82', wispRgb: '226, 222, 255', deckRgb: '240, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#CCC6FF', ribbonShimmer: '#F6F4FF',
    travelerCore: '#FFFFFF', travelerRing: '#CCC6FF',
    hazardFill: '#DB145E', hazardRim: '#FFFFFF', hazardAccent: '#FF7EB0', hazardGlow: 'rgba(255, 92, 156, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#C8C0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L9 — Crimson Dusk (336°, dH=91°) + Deep Electric Magenta / Navy Core
  {
    levelId: 9, dimensionId: 4, stage: 2,
    name: 'Crimson Dusk', subtitle: 'Ruby Crystals', hazardMaterial: 'ice_crystal',
    bgTop: '#7E2448', bgMid1: '#8E2C54', bgMid2: '#9E3560', bgBottom: '#AE406C', ambientOuter: '#2E0918', cloudTint: '#FFF2F6',
    peakTop: '#591632', peakBot: '#732042', wispRgb: '255, 222, 234', deckRgb: '255, 238, 244',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFCCE0', ribbonShimmer: '#FFF4F8',
    travelerCore: '#FFFFFF', travelerRing: '#FFCCE0',
    hazardFill: '#D40F38', hazardRim: '#FFFFFF', hazardAccent: '#FF6A88', hazardGlow: 'rgba(255, 82, 118, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#FFC6DC', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L10 — Cobalt Ocean (214°, dH=122°) + Bright Coral Red
  {
    levelId: 10, dimensionId: 5, stage: 2,
    name: 'Cobalt Ocean', subtitle: 'Pacific Prisms', hazardMaterial: 'neon_prism',
    bgTop: '#154D96', bgMid1: '#1C59AA', bgMid2: '#2466BE', bgBottom: '#2D74D0', ambientOuter: '#071F42', cloudTint: '#F0F8FF',
    peakTop: '#0E376E', peakBot: '#15498F', wispRgb: '214, 238, 255', deckRgb: '234, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B8E0FF', ribbonShimmer: '#F2F9FF',
    travelerCore: '#FFFFFF', travelerRing: '#B8E0FF',
    hazardFill: '#DC163E', hazardRim: '#FFFFFF', hazardAccent: '#FF6A88', hazardGlow: 'rgba(255, 82, 118, 0.48)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#AEE0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L11 — Mint-Forest Breeze (145°, dH=69°) + Deep Crimson
  {
    levelId: 11, dimensionId: 1, stage: 3,
    name: 'Forest Breeze', subtitle: 'Mint Clouds', hazardMaterial: 'cloud_block',
    bgTop: '#1B663B', bgMid1: '#227545', bgMid2: '#298450', bgBottom: '#31935B', ambientOuter: '#082615', cloudTint: '#F2FFF6',
    peakTop: '#124728', peakBot: '#195E36', wispRgb: '214, 255, 228', deckRgb: '234, 255, 241',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B8FFD2', ribbonShimmer: '#F2FFF6',
    travelerCore: '#FFFFFF', travelerRing: '#B8FFD2',
    hazardFill: '#B80B32', hazardRim: '#FFFFFF', hazardAccent: '#FF5277', hazardGlow: 'rgba(255, 82, 119, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#A4FFC6', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L12 — Amethyst Prism (271°, dH=126°) + Shouting Red
  {
    levelId: 12, dimensionId: 2, stage: 4,
    name: 'Amethyst Prism', subtitle: 'Violet Loom', hazardMaterial: 'pastel_blade',
    bgTop: '#5C2A8C', bgMid1: '#69339E', bgMid2: '#773DB0', bgBottom: '#8548C0', ambientOuter: '#200B38', cloudTint: '#FBF2FF',
    peakTop: '#401C63', peakBot: '#53277D', wispRgb: '242, 222, 255', deckRgb: '250, 236, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#E8C6FF', ribbonShimmer: '#FBF2FF',
    travelerCore: '#FFFFFF', travelerRing: '#E8C6FF',
    hazardFill: '#D91438', hazardRim: '#FFFFFF', hazardAccent: '#FF6E88', hazardGlow: 'rgba(255, 86, 116, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#E4BFFF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L13 — Arctic Turquoise (189°, dH=82°) + Deep Magenta
  {
    levelId: 13, dimensionId: 3, stage: 3,
    name: 'Arctic Lagoon', subtitle: 'Cyan Skyline', hazardMaterial: 'city_beam',
    bgTop: '#0E6B7A', bgMid1: '#137B8C', bgMid2: '#198B9E', bgBottom: '#209BB0', ambientOuter: '#052A33', cloudTint: '#F0FFFF',
    peakTop: '#094B57', peakBot: '#0F6373', wispRgb: '212, 252, 255', deckRgb: '234, 254, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B2FAFF', ribbonShimmer: '#F0FFFF',
    travelerCore: '#FFFFFF', travelerRing: '#B2FAFF',
    hazardFill: '#C40C72', hazardRim: '#FFFFFF', hazardAccent: '#FF66B8', hazardGlow: 'rgba(255, 102, 184, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#9CF5FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L14 — Velvet Orchid (302°, dH=113°) + Bright Red
  {
    levelId: 14, dimensionId: 4, stage: 3,
    name: 'Velvet Orchid', subtitle: 'Orchid Shards', hazardMaterial: 'ice_crystal',
    bgTop: '#752572', bgMid1: '#842E81', bgMid2: '#943790', bgBottom: '#A442A0', ambientOuter: '#290928', cloudTint: '#FFF2FF',
    peakTop: '#521750', peakBot: '#6B2168', wispRgb: '255, 222, 254', deckRgb: '255, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFC8FC', ribbonShimmer: '#FFF2FF',
    travelerCore: '#FFFFFF', travelerRing: '#FFC8FC',
    hazardFill: '#D8123C', hazardRim: '#FFFFFF', hazardAccent: '#FF6686', hazardGlow: 'rgba(255, 86, 122, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#FFC6FA', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L15 — Cerulean Sky (212°, dH=90°) + Neon Hot Pink
  {
    levelId: 15, dimensionId: 5, stage: 3,
    name: 'Cerulean Sky', subtitle: 'Zenith Prisms', hazardMaterial: 'neon_prism',
    bgTop: '#18508F', bgMid1: '#1F5CA3', bgMid2: '#2769B6', bgBottom: '#3077C8', ambientOuter: '#081F3D', cloudTint: '#F0F7FF',
    peakTop: '#103969', peakBot: '#184B87', wispRgb: '214, 236, 255', deckRgb: '234, 245, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCE0FF', ribbonShimmer: '#F0F7FF',
    travelerCore: '#FFFFFF', travelerRing: '#BCE0FF',
    hazardFill: '#E0147A', hazardRim: '#FFFFFF', hazardAccent: '#FF76B8', hazardGlow: 'rgba(255, 92, 174, 0.48)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#AEE0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L16 — Seafoam Emerald (150°, dH=62°) + Deep Crimson
  {
    levelId: 16, dimensionId: 1, stage: 4,
    name: 'Seafoam Crest', subtitle: 'Emerald Surf', hazardMaterial: 'cloud_block',
    bgTop: '#1C6944', bgMid1: '#23784E', bgMid2: '#2B8759', bgBottom: '#349665', ambientOuter: '#082919', cloudTint: '#F2FFF8',
    peakTop: '#134A2E', peakBot: '#1B613E', wispRgb: '214, 255, 234', deckRgb: '234, 255, 244',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B8FFE0', ribbonShimmer: '#F2FFF8',
    travelerCore: '#FFFFFF', travelerRing: '#B8FFE0',
    hazardFill: '#BA0B2E', hazardRim: '#FFFFFF', hazardAccent: '#FF4D6D', hazardGlow: 'rgba(255, 77, 109, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#9EFFD4', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L17 — Ultraviolet Dusk (262°, dH=112°) + Electric Hot Pink
  {
    levelId: 17, dimensionId: 2, stage: 4,
    name: 'Ultraviolet Dusk', subtitle: 'Prism Horizon', hazardMaterial: 'pastel_blade',
    bgTop: '#522E8E', bgMid1: '#5E379E', bgMid2: '#6B41B0', bgBottom: '#784CC0', ambientOuter: '#1D0D3B', cloudTint: '#F8F2FF',
    peakTop: '#391F66', peakBot: '#4A2982', wispRgb: '238, 222, 255', deckRgb: '247, 236, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#DEC2FF', ribbonShimmer: '#F9F2FF',
    travelerCore: '#FFFFFF', travelerRing: '#DEC2FF',
    hazardFill: '#D91463', hazardRim: '#FFFFFF', hazardAccent: '#FF78B0', hazardGlow: 'rgba(255, 92, 160, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#DAB8FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L18 — Neon Lagoon (192°, dH=70°) + Shouting Magenta
  {
    levelId: 18, dimensionId: 3, stage: 4,
    name: 'Neon Lagoon', subtitle: 'Lagoon Beams', hazardMaterial: 'city_beam',
    bgTop: '#0F6684', bgMid1: '#147696', bgMid2: '#1A86A8', bgBottom: '#2196BA', ambientOuter: '#052836', cloudTint: '#F0FCFF',
    peakTop: '#09475E', peakBot: '#0F607D', wispRgb: '212, 250, 255', deckRgb: '234, 252, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#AEF2FF', ribbonShimmer: '#F0FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#AEF2FF',
    hazardFill: '#CC107C', hazardRim: '#FFFFFF', hazardAccent: '#FF6EC2', hazardGlow: 'rgba(255, 110, 194, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#9EEFFF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L19 — Fuchsia Twilight (332°, dH=140°) + Deep Neon Red
  {
    levelId: 19, dimensionId: 4, stage: 4,
    name: 'Fuchsia Twilight', subtitle: 'Prism Crystals', hazardMaterial: 'ice_crystal',
    bgTop: '#7D214D', bgMid1: '#8E2959', bgMid2: '#9E3266', bgBottom: '#AE3D73', ambientOuter: '#2B081B', cloudTint: '#FFF2F8',
    peakTop: '#571535', peakBot: '#701E46', wispRgb: '255, 222, 238', deckRgb: '255, 238, 246',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFC8E2', ribbonShimmer: '#FFF2F8',
    travelerCore: '#FFFFFF', travelerRing: '#FFC8E2',
    hazardFill: '#D40F38', hazardRim: '#FFFFFF', hazardAccent: '#FF6688', hazardGlow: 'rgba(255, 86, 122, 0.46)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#FFC6E0', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L20 — Emerald Abyss (142°, dH=170°, wraparound dH to L1 = 73°) + Shouting Crimson
  {
    levelId: 20, dimensionId: 5, stage: 4,
    name: 'Emerald Zenith', subtitle: 'Jade Prisms', hazardMaterial: 'neon_prism',
    bgTop: '#1A6638', bgMid1: '#217542', bgMid2: '#28844D', bgBottom: '#309358', ambientOuter: '#072614', cloudTint: '#F2FFF6',
    peakTop: '#114726', peakBot: '#185E34', wispRgb: '214, 255, 228', deckRgb: '234, 255, 241',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BAFFD4', ribbonShimmer: '#F2FFF6',
    travelerCore: '#FFFFFF', travelerRing: '#BAFFD4',
    hazardFill: '#D41238', hazardRim: '#FFFFFF', hazardAccent: '#FF5E80', hazardGlow: 'rgba(255, 74, 114, 0.48)',
    shardFill: '#FFD700', shardRim: '#8C4F00', portalOuter: '#A4FFC6', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
] as const;

export const BONUS_RIFT_PALETTE: RealmPalette = {
  levelId: 0,
  dimensionId: 1,
  stage: 1,
  name: 'Golden Bonus Rift',
  subtitle: 'Zero-Death Shard Sanctuary',
  hazardMaterial: 'cloud_block',
  bgTop: '#1A5E8A',
  bgMid1: '#226C99',
  bgMid2: '#2A7AA8',
  bgBottom: '#3489B6',
  ambientOuter: '#072236',
  cloudTint: '#FFFDF0',
  peakTop: '#124466',
  peakBot: '#1A5880',
  wispRgb: '255, 246, 208',
  deckRgb: '255, 252, 232',
  ribbonPrimary: '#FFFFFF',
  ribbonGlow: '#FFF0A8',
  ribbonShimmer: '#FFFDF2',
  travelerCore: '#FFFFFF',
  travelerRing: '#FFF0A8',
  hazardFill: '#D91432',
  hazardRim: '#FFFFFF',
  hazardAccent: '#FF5E78',
  hazardGlow: 'rgba(255, 94, 120, 0.44)',
  shardFill: '#FFD700',
  shardRim: '#8C4F00',
  portalOuter: '#FFE885',
  portalInner: '#FFFFFF',
  telegraphColor: '#FF4E5B',
};

export function getDimensionAudioSpec(
  id: DimensionId,
  isBonusRift = false,
): DimensionAudioSpec {
  if (isBonusRift) return BONUS_RIFT_AUDIO;
  return DIMENSIONS[id - 1] ?? DIMENSIONS[0];
}

export function getDimensionPalette(
  levelOrDim: number,
  isBonusRift = false,
): RealmPalette {
  if (isBonusRift) return BONUS_RIFT_PALETTE;
  const idx = ((Math.max(1, Math.floor(levelOrDim)) - 1) % REALMS.length);
  return REALMS[idx] ?? REALMS[0];
}

export function getSkinSpec(skinId: string): SkinSpec {
  return SKINS.find((s) => s.id === skinId) ?? SKINS[0];
}
