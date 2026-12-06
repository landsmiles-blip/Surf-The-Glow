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

  // Physics (C1 — D007 constant across all Dimensions, D019 Speed-Parity)
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  TRAVELER_RADIUS: 17,
  RIBBON_RADIUS: 3.5,
  BASE_VX: 485, // 485 / 625 = 0.776 screen-widths/sec (~558.7 px/s on 720px display — D020)
  LAUNCH_START_VX: 355,
  LAUNCH_RAMP_DURATION_S: 1.0, // Crisp 1.0s ramp 355 -> 485 u/s after first touch
  MIN_VX: 400,
  MAX_VX: 660,
  VX_CRUISE_STIFFNESS: 2.1, // Brisk recovery back to cruise below 455 u/s
  VX_SURGE_DECAY_STIFFNESS: 0.55, // Gentle bleed above 455 u/s so downhill rushes linger
  GRAVITY: 720, // Crisp athletic throw-and-catch arcs at 455 u/s horizontal velocity
  MAX_SPEED: 1400, // |v| <= 1400 u/s
  OPEN_SKY_MAX_Y: -1200, // Vertical open-sky stratosphere ceiling (D017)
  OPEN_SKY_RETURN_GRAVITY: 4200, // Smooth progressive return pull above y = 0
  OPEN_SKY_UPWARD_DAMP: 2.8, // Controlled hang-time in upper sky without cheese exploit
  CAMERA_VERTICAL_TRIGGER_Y: 340, // Smooth vertical camera pan when traveler climbs above y = 340u
  CAMERA_VERTICAL_MAX_UP_Y: -380, // Tracks upward into starry stratosphere while keeping horizon in reach
  CAMERA_VERTICAL_SMOOTH_RATE: 6.5, // Exponential vertical camera tracking rate (1/s)
  // D018: 1:1 vertical pad-to-camera tracking (padShiftY = 1.0 * cameraY, no artificial -160u clamp)
  NEAR_MISS_MARGIN_U: 28, // Edge-of-your-seat skim margin around non-highAltitude hazards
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
  FORWARD_ASSIST_K: 0.30,
  FORWARD_ASSIST_CAP: 280,
  RIBBON_MAX_AGE: 1.55, // s (nimble quick-fading snake while keeping Class D H2′ safe)
  RIBBON_FADE_START: 0.95, // s
  RIBBON_FLASH_BEFORE_DEATH: 0.15, // 150ms warning flash before deletion
  RIBBON_SNAKE_MAX_ARC_U: 330, // Proportional agile snake length in 625u window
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
  SHARD_MAGNET_RADIUS_U: 56, // Effortless magnetic shard vacuum at 455 u/s
  LANTERN_RADIUS_U: 20, // Crystal Lantern glowing silhouette radius
  LANTERN_PICKUP_RADIUS_U: 48, // Touch/rescue pickup radius for Crystal Lanterns
  WISP_BONUS_SHARDS: 5, // Bonus shards awarded per rescued Firefly Wisp companion
  COMPACT_HAZARD_MIN_U: 58, // Compact visible obstacle silhouettes (D020)
  COMPACT_HAZARD_MAX_U: 84, // Hard cap <= 84u (~2.47x ball diameter) while maintaining >= 85% open sky (D021)

  // Difficulty Formula D(L) & Open-Sky Constants (Locked D014–D021)
  HANDCRAFTED_LEVEL_COUNT: 20,
  DIFFICULTY_TRAVELER_DIAMETER_U: 36, // Locked formula denominator constant
  MIN_CLEARANCE_RATIO: 2.65, // >= 2.65x (tight 2.7x–3.4x forced corridors on L2–L20; ~3.8x on L1 — D021)
  DIFFICULTY_DENSITY_MIN: 1.2,
  DIFFICULTY_DENSITY_MAX: 12.0, // Scaled for 2–3 simultaneous threats + full-sky hazards (D021)
  DIFFICULTY_CLEARANCE_LOOSE: 6.5,
  DIFFICULTY_CLEARANCE_TIGHT: 2.65,
  DIFFICULTY_SLOPE_MIN: 0.10,
  DIFFICULTY_SLOPE_MAX: 0.65,
  DIFFICULTY_ENCOUNTER_CLUSTER_U: 165,
  HIGH_SKY_TRACK_Y: 220, // Altitude threshold triggering telegraphed high-sky hunter projectiles (D021)
  OPEN_SKY_MIN_FRAME_PCT: 0.85, // >= 85% open sky per 625x1000 frame
  OPEN_SKY_MIN_LEVEL_PCT: 0.85, // >= 85% open sky across full level
  MAX_SIGNATURE_SETPIECES_PER_LEVEL: 1, // Strict <= 1 medium floating set-piece per level
  RIBBON_DROP_SHADOW_COLOR: 'rgba(8, 18, 32, 0.45)', // Crisp separation on all skies (CR >= 7.0:1)
  MIDTONE_SKY_L_MIN: 0.07, // Calming twilight-to-daylight range (D019)
  MIDTONE_SKY_L_MAX: 0.25,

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
 * 20 Distinct Atmospheric Realms across 5 World Identities, Interleaved Level-to-Level (D021):
 *  - Every consecutive pair (L -> L+1, including L20 -> L1) shifts sky hue by >= 62 deg (>= 60 deg)
 *    and switches obstacle material (`cloud_block` / `pastel_blade` / `city_beam` / `ice_crystal` / `neon_prism`).
 *  - L1-L5 immediately showcase all 5 visual worlds in sequence.
 *  - Uniform red danger arrow / telegraph beam (`telegraphColor: '#FF4E5B'`) across all 20 levels + Bonus Rift.
 *  - Shadow-backed white ribbon & Astral Ring achieve >= 7.0:1 CR across every sky.
 *  - Every obstacle satisfies max(CR(fill, sky), CR(rim, sky)) >= 3.0:1 and CR(rim, fill) >= 4.5:1.
 */
export const REALMS: readonly RealmPalette[] = [
  // L1 (old L1 — D1 Teal 193°, cloud_block)
  {
    levelId: 1, dimensionId: 1, stage: 1,
    name: 'Aether Mist', subtitle: 'Daylight Currents', hazardMaterial: 'cloud_block',
    bgTop: '#24677C', bgMid1: '#2D7487', bgMid2: '#378091', bgBottom: '#438B9D', ambientOuter: '#061422', cloudTint: '#F4FDFF',
    peakTop: '#1D4D60', peakBot: '#296778', wispRgb: '214, 248, 255', deckRgb: '234, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCEFFF', ribbonShimmer: '#F2FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#BCEFFF',
    hazardFill: '#FFF4E6', hazardRim: '#0C3D4D', hazardAccent: '#FF8A65', hazardGlow: 'rgba(255, 224, 178, 0.44)',
    shardFill: '#FFF8D6', shardRim: '#1E88A8', portalOuter: '#9CEBFF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L2 (old L6 — D2 Plum 272°, pastel_blade, dH=79°)
  {
    levelId: 2, dimensionId: 2, stage: 2,
    name: 'Orchid Eclipse', subtitle: 'Lilac Mist', hazardMaterial: 'pastel_blade',
    bgTop: '#634182', bgMid1: '#694787', bgMid2: '#765394', bgBottom: '#825F9F', ambientOuter: '#10061B', cloudTint: '#FDF2FF',
    peakTop: '#3A234E', peakBot: '#4F3268', wispRgb: '250, 224, 255', deckRgb: '252, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFCDFC', ribbonShimmer: '#FFF4FF',
    travelerCore: '#FFFFFF', travelerRing: '#FFCDFC',
    hazardFill: '#FDE8FF', hazardRim: '#3B1152', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(255, 206, 252, 0.46)',
    shardFill: '#FFF8D4', shardRim: '#9C46A6', portalOuter: '#FFD4FD', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L3 (old L13 — D4 Amber 29°, ice_crystal, dH=117°)
  {
    levelId: 3, dimensionId: 4, stage: 1,
    name: 'Solar Eclipse', subtitle: 'Canyon Dusk', hazardMaterial: 'ice_crystal',
    bgTop: '#6B4726', bgMid1: '#78522E', bgMid2: '#855E38', bgBottom: '#916A43', ambientOuter: '#170E04', cloudTint: '#FFF9EC',
    peakTop: '#493018', peakBot: '#614122', wispRgb: '255, 238, 206', deckRgb: '255, 246, 228',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFE7BD', ribbonShimmer: '#FFFBF2',
    travelerCore: '#FFFFFF', travelerRing: '#FFE7BD',
    hazardFill: '#D4FCFF', hazardRim: '#09344E', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(130, 246, 255, 0.48)',
    shardFill: '#FFFBE0', shardRim: '#A8621E', portalOuter: '#FFE6B0', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L4 (old L17 — D5 Cobalt 209°, neon_prism, dH=180°)
  {
    levelId: 4, dimensionId: 5, stage: 1,
    name: 'Astral Crown', subtitle: 'Aurora Zenith', hazardMaterial: 'neon_prism',
    bgTop: '#2E567C', bgMid1: '#376289', bgMid2: '#406E96', bgBottom: '#4A7AA1', ambientOuter: '#06101E', cloudTint: '#EEFCFF',
    peakTop: '#1D3954', peakBot: '#294E70', wispRgb: '214, 245, 255', deckRgb: '234, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C2EBFF', ribbonShimmer: '#F2FAFF',
    travelerCore: '#FFFFFF', travelerRing: '#C2EBFF',
    hazardFill: '#140B29', hazardRim: '#FFE478', hazardAccent: '#6CEBFF', hazardGlow: 'rgba(255, 228, 120, 0.46)',
    shardFill: '#FFF8D4', shardRim: '#2B689E', portalOuter: '#BCE8FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L5 (old L9 — D3 Rose City 332°, city_beam, dH=123°)
  {
    levelId: 5, dimensionId: 3, stage: 1,
    name: 'Umbral Spire', subtitle: 'Twilight Skyline', hazardMaterial: 'city_beam',
    bgTop: '#684455', bgMid1: '#6B4657', bgMid2: '#785263', bgBottom: '#845D6E', ambientOuter: '#14080E', cloudTint: '#FFF4F2',
    peakTop: '#3C222E', peakBot: '#543140', wispRgb: '255, 226, 224', deckRgb: '255, 240, 238',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D8F5FF', ribbonShimmer: '#FFF6F4',
    travelerCore: '#FFFFFF', travelerRing: '#D8F5FF',
    hazardFill: '#EDF9FF', hazardRim: '#112A42', hazardAccent: '#5CE1FF', hazardGlow: 'rgba(130, 234, 255, 0.44)',
    shardFill: '#FFF8D4', shardRim: '#B04A62', portalOuter: '#FFE2D8', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L6 (old L7 — D2 Periwinkle 235°, pastel_blade, dH=97°)
  {
    levelId: 6, dimensionId: 2, stage: 3,
    name: 'Ultraviolet Loom', subtitle: 'Periwinkle Loom', hazardMaterial: 'pastel_blade',
    bgTop: '#414785', bgMid1: '#4D5392', bgMid2: '#595F9E', bgBottom: '#656BA8', ambientOuter: '#08091C', cloudTint: '#F3F5FF',
    peakTop: '#282C58', peakBot: '#393E74', wispRgb: '226, 232, 255', deckRgb: '240, 243, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D2D8FF', ribbonShimmer: '#F4F6FF',
    travelerCore: '#FFFFFF', travelerRing: '#D2D8FF',
    hazardFill: '#ECEBFF', hazardRim: '#211859', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(218, 224, 255, 0.46)',
    shardFill: '#FFF6CE', shardRim: '#5858B8', portalOuter: '#D0D6FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L7 (old L11 — D3 Crimson 341°, city_beam, dH=106°)
  {
    levelId: 7, dimensionId: 3, stage: 3,
    name: 'Crimson Crypt', subtitle: 'Neon-Slate Dusk', hazardMaterial: 'city_beam',
    bgTop: '#714050', bgMid1: '#744252', bgMid2: '#814E5E', bgBottom: '#8D5A6A', ambientOuter: '#16070B', cloudTint: '#FFF3F4',
    peakTop: '#41202B', peakBot: '#5A2E3D', wispRgb: '255, 224, 228', deckRgb: '255, 240, 242',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD4DC', ribbonShimmer: '#FFF4F6',
    travelerCore: '#FFFFFF', travelerRing: '#FFD4DC',
    hazardFill: '#F2FAFF', hazardRim: '#162540', hazardAccent: '#6CE5FF', hazardGlow: 'rgba(140, 236, 255, 0.44)',
    shardFill: '#FFF8D6', shardRim: '#B54458', portalOuter: '#FFE0E6', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L8 (old L18 — D5 Boreal Teal 194°, neon_prism, dH=147°)
  {
    levelId: 8, dimensionId: 5, stage: 2,
    name: 'Celestial Cobalt', subtitle: 'Boreal Neon', hazardMaterial: 'neon_prism',
    bgTop: '#235969', bgMid1: '#2B6576', bgMid2: '#337182', bgBottom: '#3D7D8D', ambientOuter: '#05121A', cloudTint: '#EEFFFA',
    peakTop: '#173C48', peakBot: '#225362', wispRgb: '214, 255, 248', deckRgb: '232, 255, 251',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCF8FF', ribbonShimmer: '#F0FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#BCF8FF',
    hazardFill: '#110D28', hazardRim: '#FF9CE8', hazardAccent: '#66F5FF', hazardGlow: 'rgba(255, 156, 232, 0.46)',
    shardFill: '#FFF8D6', shardRim: '#1E7A8C', portalOuter: '#B8F6FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L9 (old L12 — D3 Midnight Violet 272°, city_beam, dH=78°)
  {
    levelId: 9, dimensionId: 3, stage: 4,
    name: 'Obsidian Abyss', subtitle: 'Midnight Towers', hazardMaterial: 'city_beam',
    bgTop: '#584669', bgMid1: '#594769', bgMid2: '#665375', bgBottom: '#725E82', ambientOuter: '#100818', cloudTint: '#F6F2FF',
    peakTop: '#31253B', peakBot: '#443552', wispRgb: '234, 224, 255', deckRgb: '246, 240, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D4EEFF', ribbonShimmer: '#F8FBFF',
    travelerCore: '#FFFFFF', travelerRing: '#D4EEFF',
    hazardFill: '#EEF9FF', hazardRim: '#122640', hazardAccent: '#73E8FF', hazardGlow: 'rgba(145, 235, 255, 0.44)',
    shardFill: '#FFF7D0', shardRim: '#6B4C9E', portalOuter: '#E4DEFF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L10 (old L4 — D1 Cerulean 205°, cloud_block, dH=67°)
  {
    levelId: 10, dimensionId: 1, stage: 4,
    name: 'Midnight Lagoon', subtitle: 'Cerulean Surf', hazardMaterial: 'cloud_block',
    bgTop: '#2E648E', bgMid1: '#37709A', bgMid2: '#417CA4', bgBottom: '#4C89AD', ambientOuter: '#061120', cloudTint: '#F2F9FF',
    peakTop: '#204564', peakBot: '#2D5E82', wispRgb: '220, 238, 255', deckRgb: '236, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C4E2FF', ribbonShimmer: '#F2F8FF',
    travelerCore: '#FFFFFF', travelerRing: '#C4E2FF',
    hazardFill: '#FFF1E3', hazardRim: '#103452', hazardAccent: '#FF8468', hazardGlow: 'rgba(255, 212, 184, 0.44)',
    shardFill: '#FFF7CE', shardRim: '#246EA8', portalOuter: '#AEE0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L11 (old L14 — D4 Terracotta 19°, ice_crystal, dH=174°)
  {
    levelId: 11, dimensionId: 4, stage: 2,
    name: 'Corona Ember', subtitle: 'Terracotta Ridge', hazardMaterial: 'ice_crystal',
    bgTop: '#73422B', bgMid1: '#814D34', bgMid2: '#8E593F', bgBottom: '#9A654A', ambientOuter: '#180B05', cloudTint: '#FFF6EE',
    peakTop: '#4B2A1A', peakBot: '#653A26', wispRgb: '255, 230, 210', deckRgb: '255, 242, 232',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFDFC4', ribbonShimmer: '#FFF8F2',
    travelerCore: '#FFFFFF', travelerRing: '#FFDFC4',
    hazardFill: '#D8FEFF', hazardRim: '#0B334D', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(140, 250, 255, 0.48)',
    shardFill: '#FFF9DA', shardRim: '#B0522A', portalOuter: '#FFE0C2', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L12 (old L20 — D5 Sapphire 205°, neon_prism, dH=174°)
  {
    levelId: 12, dimensionId: 5, stage: 4,
    name: 'Eternal Void', subtitle: 'Zenith Prisms', hazardMaterial: 'neon_prism',
    bgTop: '#2E5573', bgMid1: '#366180', bgMid2: '#3F6D8B', bgBottom: '#497995', ambientOuter: '#06111B', cloudTint: '#F0FCFF',
    peakTop: '#1E384D', peakBot: '#2A4F6A', wispRgb: '220, 246, 255', deckRgb: '236, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#CCF0FF', ribbonShimmer: '#FFFFFF',
    travelerCore: '#FFFFFF', travelerRing: '#FFF0B8',
    hazardFill: '#130924', hazardRim: '#FFE670', hazardAccent: '#FF85EA', hazardGlow: 'rgba(255, 230, 112, 0.48)',
    shardFill: '#FFF9D8', shardRim: '#2E6C92', portalOuter: '#FFEAA0', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L13 (old L15 — D4 Glacier Gold 37°, ice_crystal, dH=168°)
  {
    levelId: 13, dimensionId: 4, stage: 3,
    name: 'Molten Horizon', subtitle: 'Glacier Gold', hazardMaterial: 'ice_crystal',
    bgTop: '#644A20', bgMid1: '#725628', bgMid2: '#7F6232', bgBottom: '#8C6E3C', ambientOuter: '#160F04', cloudTint: '#FFFAEA',
    peakTop: '#453214', peakBot: '#5C441D', wispRgb: '255, 242, 198', deckRgb: '255, 248, 224',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFECBA', ribbonShimmer: '#FFFDF2',
    travelerCore: '#FFFFFF', travelerRing: '#FFECBA',
    hazardFill: '#D0FAFF', hazardRim: '#08324B', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(124, 244, 255, 0.48)',
    shardFill: '#FFFCE4', shardRim: '#9C6C1C', portalOuter: '#FFEBA8', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L14 (old L10 — D3 Harbor Dusk 222°, city_beam, dH=175°)
  {
    levelId: 14, dimensionId: 3, stage: 2,
    name: 'Jade Cavern', subtitle: 'Harbor Dusk', hazardMaterial: 'city_beam',
    bgTop: '#444F6B', bgMid1: '#4F5B78', bgMid2: '#5B6784', bgBottom: '#677390', ambientOuter: '#0B101D', cloudTint: '#F2F7FF',
    peakTop: '#2B3348', peakBot: '#3B4661', wispRgb: '220, 238, 255', deckRgb: '238, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C8FFF0', ribbonShimmer: '#F4FFFC',
    travelerCore: '#FFFFFF', travelerRing: '#C8FFF0',
    hazardFill: '#F0FAFF', hazardRim: '#0E263D', hazardAccent: '#56FFD4', hazardGlow: 'rgba(120, 246, 255, 0.44)',
    shardFill: '#FFF8D4', shardRim: '#326A9E', portalOuter: '#D8FFEE', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L15 (old L8 — D2 Magenta 300°, pastel_blade, dH=78°)
  {
    levelId: 15, dimensionId: 2, stage: 4,
    name: 'Magenta Lattice', subtitle: 'Rose-Violet Haze', hazardMaterial: 'pastel_blade',
    bgTop: '#6A3B6A', bgMid1: '#774677', bgMid2: '#845283', bgBottom: '#905E8E', ambientOuter: '#130616', cloudTint: '#FFF2FA',
    peakTop: '#422242', peakBot: '#5A315A', wispRgb: '255, 224, 245', deckRgb: '255, 238, 249',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD1EE', ribbonShimmer: '#FFF5FB',
    travelerCore: '#FFFFFF', travelerRing: '#FFD1EE',
    hazardFill: '#FFEBF8', hazardRim: '#420F40', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(255, 206, 238, 0.46)',
    shardFill: '#FFF7CE', shardRim: '#A8428A', portalOuter: '#FFD4EF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L16 (old L2 — D1 Seafoam 181°, cloud_block, dH=119°)
  {
    levelId: 16, dimensionId: 1, stage: 2,
    name: 'Abyssal Teal', subtitle: 'Seafoam Drift', hazardMaterial: 'cloud_block',
    bgTop: '#20696C', bgMid1: '#297677', bgMid2: '#328382', bgBottom: '#3E8E8C', ambientOuter: '#051519', cloudTint: '#F2FFFC',
    peakTop: '#1A5153', peakBot: '#25696A', wispRgb: '214, 255, 245', deckRgb: '232, 255, 249',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B4FFEC', ribbonShimmer: '#EEFFF9',
    travelerCore: '#FFFFFF', travelerRing: '#B4FFEC',
    hazardFill: '#FFEDE0', hazardRim: '#0B3E42', hazardAccent: '#FF7B59', hazardGlow: 'rgba(255, 210, 178, 0.42)',
    shardFill: '#FFF7CE', shardRim: '#1B8C84', portalOuter: '#98FFE7', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L17 (old L5 — D2 Lavender 250°, pastel_blade, dH=69°)
  {
    levelId: 17, dimensionId: 2, stage: 1,
    name: 'Velvet Prism', subtitle: 'Lavender Dusk', hazardMaterial: 'pastel_blade',
    bgTop: '#50448A', bgMid1: '#554A8F', bgMid2: '#61569A', bgBottom: '#6D62A6', ambientOuter: '#0B071C', cloudTint: '#F8F3FF',
    peakTop: '#322959', peakBot: '#433873', wispRgb: '238, 224, 255', deckRgb: '246, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#ECCFFF', ribbonShimmer: '#FBF4FF',
    travelerCore: '#FFFFFF', travelerRing: '#ECCFFF',
    hazardFill: '#F4E6FF', hazardRim: '#2C1254', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(244, 214, 255, 0.46)',
    shardFill: '#FFF6CE', shardRim: '#7548B8', portalOuter: '#F0D0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L18 (old L3 — D1 Lagoon Breeze 169°, cloud_block, dH=81°)
  {
    levelId: 18, dimensionId: 1, stage: 3,
    name: 'Aurora Fjord', subtitle: 'Lagoon Breeze', hazardMaterial: 'cloud_block',
    bgTop: '#256A5D', bgMid1: '#2D776A', bgMid2: '#368474', bgBottom: '#408E7F', ambientOuter: '#051412', cloudTint: '#F3FFF9',
    peakTop: '#1B4E44', peakBot: '#26685C', wispRgb: '216, 255, 236', deckRgb: '234, 255, 245',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BDFFDA', ribbonShimmer: '#F0FFF6',
    travelerCore: '#FFFFFF', travelerRing: '#BDFFDA',
    hazardFill: '#FFF6E9', hazardRim: '#0C3B34', hazardAccent: '#FFA270', hazardGlow: 'rgba(255, 224, 188, 0.42)',
    shardFill: '#FFF9D4', shardRim: '#1E8A6E', portalOuter: '#A4FFD0', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L19 (old L19 — D5 Violet Horizon 231°, neon_prism, dH=62°)
  {
    levelId: 19, dimensionId: 5, stage: 3,
    name: 'Prism Zenith', subtitle: 'Violet Horizon', hazardMaterial: 'neon_prism',
    bgTop: '#424B85', bgMid1: '#4D5792', bgMid2: '#58639E', bgBottom: '#6470A8', ambientOuter: '#080B1C', cloudTint: '#F2F6FF',
    peakTop: '#292F57', peakBot: '#394275', wispRgb: '226, 238, 255', deckRgb: '240, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D8E2FF', ribbonShimmer: '#F5F8FF',
    travelerCore: '#FFFFFF', travelerRing: '#D8E2FF',
    hazardFill: '#120A26', hazardRim: '#7FFFE0', hazardAccent: '#FF92F2', hazardGlow: 'rgba(127, 255, 224, 0.46)',
    shardFill: '#FFF8D4', shardRim: '#4E5BA8', portalOuter: '#DCF0FF', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
  // L20 (old L16 — D4 Saffron Peaks 12°, ice_crystal, dH=141°, wraparound dH to L1 = 179°)
  {
    levelId: 20, dimensionId: 4, stage: 4,
    name: 'Crimson Flare', subtitle: 'Saffron Peaks', hazardMaterial: 'ice_crystal',
    bgTop: '#763E30', bgMid1: '#84493A', bgMid2: '#915545', bgBottom: '#9C6150', ambientOuter: '#180906', cloudTint: '#FFF4F0',
    peakTop: '#4C261D', peakBot: '#66352A', wispRgb: '255, 228, 218', deckRgb: '255, 241, 236',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFDACB', ribbonShimmer: '#FFF6F2',
    travelerCore: '#FFFFFF', travelerRing: '#FFDACB',
    hazardFill: '#DAFEFF', hazardRim: '#0C314A', hazardAccent: '#FFFFFF', hazardGlow: 'rgba(145, 250, 255, 0.48)',
    shardFill: '#FFF9DC', shardRim: '#B34832', portalOuter: '#FFE2D4', portalInner: '#FFFFFF', telegraphColor: '#FF4E5B',
  },
] as const;

export const BONUS_RIFT_PALETTE: RealmPalette = {
  levelId: 0,
  dimensionId: 1,
  stage: 1,
  name: 'Golden Bonus Rift',
  subtitle: 'Zero-Death Shard Sanctuary',
  hazardMaterial: 'cloud_block',
  bgTop: '#2C6675',
  bgMid1: '#357481',
  bgMid2: '#3F808C',
  bgBottom: '#4B8B95',
  ambientOuter: '#06141B',
  cloudTint: '#FFFDF0',
  peakTop: '#214E5A',
  peakBot: '#2E6774',
  wispRgb: '255, 246, 208',
  deckRgb: '255, 252, 232',
  ribbonPrimary: '#FFFFFF',
  ribbonGlow: '#FFF0A8',
  ribbonShimmer: '#FFFDF2',
  travelerCore: '#FFFFFF',
  travelerRing: '#FFF0A8',
  hazardFill: '#FFF6E6',
  hazardRim: '#0C3D4D',
  hazardAccent: '#FFE07D',
  hazardGlow: 'rgba(255, 230, 128, 0.42)',
  shardFill: '#FFFBE0',
  shardRim: '#1E7E8E',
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
