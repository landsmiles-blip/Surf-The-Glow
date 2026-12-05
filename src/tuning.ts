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

export interface RealmPalette {
  levelId: number; // 1..20
  dimensionId: DimensionId;
  stage: KishoStage;
  name: string;
  subtitle: string;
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
  // World & Units (C1.6, C2.1, D016, D017)
  WORLD_WIDTH: 720,
  WORLD_HEIGHT: 1000,
  TRAVELER_VIEWPORT_X: 200, // ~1.82s look-ahead at BASE_VX = 285
  UNITS_PER_METER: 10, // 1m = 10u
  LEVEL_LENGTH_M: 600, // Baseline reference length (levels vary 550m–800m on Sawtooth curve)
  LEVEL_LENGTH_MIN_M: 550,
  LEVEL_LENGTH_MAX_M: 800,
  BONUS_RIFT_LENGTH_M: 450, // Zero-death tension-release 3-row shard corridor
  BONUS_RIFT_INTERVAL: 3, // Every 3rd level (L3, L6, L9, L12, L15, L18, L21...)
  RUNWAY_SAFE_M: 52, // Crisp ~1.8s action runway after first touch on L2+ (D017)
  ONBOARDING_SAFE_M: 75, // Level 1 ~2.6s onboarding zone (0–75m)
  PORTAL_WARP_DURATION_S: 0.45, // Unmissable full-height Light Curtain 0.45s prism-burst (D017)

  // Physics (C1 — D007 constant across all Dimensions, D017 Draw-The-Line Throw-and-Catch + Speed Rush)
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  TRAVELER_RADIUS: 17,
  RIBBON_RADIUS: 3.5,
  BASE_VX: 285,
  LAUNCH_START_VX: 215,
  LAUNCH_RAMP_DURATION_S: 1.0, // Crisp 1.0s ramp 215 -> 285 u/s after first touch (D018)
  MIN_VX: 235,
  MAX_VX: 440,
  VX_CRUISE_STIFFNESS: 2.1, // Brisk recovery back to cruise below 285 u/s (D018)
  VX_SURGE_DECAY_STIFFNESS: 0.55, // Gentle bleed above 285 u/s so downhill rushes linger (D018)
  GRAVITY: 480, // Floaty readable air-throw parabola (D017)
  MAX_SPEED: 1400, // |v| <= 1400 u/s
  OPEN_SKY_MAX_Y: -1200, // Vertical open-sky stratosphere ceiling (D017)
  OPEN_SKY_RETURN_GRAVITY: 1400, // Gentle progressive soft return gravity above y = 0 (D017)
  OPEN_SKY_UPWARD_DAMP: 1.4, // Buoyant hang-time in upper sky before returning
  CAMERA_VERTICAL_TRIGGER_Y: 340, // Smooth vertical camera pan when traveler climbs above y = 340u (D017.5)
  CAMERA_VERTICAL_MAX_UP_Y: -380, // Tracks upward into starry stratosphere while keeping horizon in reach (D017.5)
  CAMERA_VERTICAL_SMOOTH_RATE: 6.5, // Exponential vertical camera tracking rate (1/s)
  // D018: 1:1 vertical pad-to-camera tracking (padShiftY = 1.0 * cameraY, no artificial -160u clamp)
  NEAR_MISS_MARGIN_U: 28, // Edge-of-your-seat skim margin around non-highAltitude hazards (D017.5)
  NEAR_MISS_BONUS_SHARDS: 2,
  FLOW_TRIGGER_CHARGE: 5, // Chains needed (near-miss / air-catch / lantern) to trigger silent Glow Flow halo
  FLOW_DURATION_S: 3.5,
  WISP_SKIN_UNLOCK_COUNT: 10, // Cumulative rescued Firefly Wisps to unlock Wisp Crown skin
  RIBBON_RESTITUTION: 0.28, // Cushioned catch (no unwanted pogo); throws come from flicks/ramps (H2′ safe)
  RESTITUTION_SPEED_THRESHOLD: 60,
  RIBBON_WHIP_TRANSFER_K: 0.56,
  RIBBON_WHIP_TRANSFER_MAX: 300,
  RIBBON_RAMP_LAUNCH_MAX: 175,
  FORWARD_ASSIST_K: 0.28,
  FORWARD_ASSIST_CAP: 220,
  RIBBON_MAX_AGE: 1.55, // s (nimble quick-fading snake while keeping Class D H2′ safe)
  RIBBON_FADE_START: 0.95, // s
  RIBBON_FLASH_BEFORE_DEATH: 0.15, // 150ms warning flash before deletion
  RIBBON_SNAKE_MAX_ARC_U: 260, // Nimble sea-eel snake ribbon length (D018)
  MIN_SEGMENT_DIST: 6, // Tight agile vertex spacing for instant S-curves (D018)
  SPAWN_CLEAR_MARGIN: 2,
  PLAYFIELD_CEILING_Y: 26, // Nominal corridor bound for D(L) / UI headroom (no hard collision under D017)
  PLAYFIELD_FLOOR_Y: 982,

  // Hazard, Magnetic Shard & Companion Geometry Ratios (Single Source of Truth — D017)
  L_SHARD_ARM_RATIO: 0.44,
  ORB_RADIUS_RATIO: 0.46,
  TWIN_PETAL_HALF_ANGLE_RAD: Math.PI / 6,
  STALACTITE_TIP_WIDTH_RATIO: 0.52,
  PENDULUM_ROD_HALF_WIDTH_U: 4,
  HAZARD_HITBOX_FORGIVENESS_U: 2,
  SHARD_RADIUS_U: 14,
  SHARD_MAGNET_RADIUS_U: 54, // ~3.18x ball radius magnetic vacuum (D017)
  LANTERN_RADIUS_U: 20, // Crystal Lantern glowing silhouette radius (D017)
  LANTERN_PICKUP_RADIUS_U: 44, // Touch/rescue pickup radius for Crystal Lanterns
  WISP_BONUS_SHARDS: 5, // Bonus shards awarded per rescued Firefly Wisp companion
  COMPACT_HAZARD_MIN_U: 60, // ~1.8x ball diameter compact floating hazard floor
  COMPACT_HAZARD_MAX_U: 88, // ~2.6x ball diameter compact floating hazard ceiling

  // Difficulty Formula D(L) & Open-Sky Constants (Locked D014–D017)
  HANDCRAFTED_LEVEL_COUNT: 20,
  DIFFICULTY_TRAVELER_DIAMETER_U: 36, // Locked formula denominator constant
  MIN_CLEARANCE_RATIO: 3.2, // >= 3.2x (115.2u min vertical corridor)
  DIFFICULTY_DENSITY_MIN: 1.2,
  DIFFICULTY_DENSITY_MAX: 4.2,
  DIFFICULTY_CLEARANCE_LOOSE: 6.5,
  DIFFICULTY_CLEARANCE_TIGHT: 3.2,
  DIFFICULTY_SLOPE_MIN: 0.10,
  DIFFICULTY_SLOPE_MAX: 0.65,
  DIFFICULTY_ENCOUNTER_CLUSTER_U: 120,
  OPEN_SKY_MIN_FRAME_PCT: 0.85, // >= 85% open sky per 720x1000 frame (D017)
  OPEN_SKY_MIN_LEVEL_PCT: 0.85, // >= 85% open sky across full level (D017)
  MAX_SIGNATURE_SETPIECES_PER_LEVEL: 1, // Strict <= 1 medium floating set-piece per level (D017)
  RIBBON_DROP_SHADOW_COLOR: 'rgba(8, 18, 32, 0.45)', // Crisp mid-tone separation (D017)
  MIDTONE_SKY_L_MIN: 0.10, // Repeals L <= 0.034 (D017)
  MIDTONE_SKY_L_MAX: 0.24,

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
  PAD_MAP_REL_X_MIN: -50,
  PAD_MAP_REL_X_MAX: 518,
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
    cost: 30,
    tagline: 'Glazed nebula ring with star sprinkles',
    primaryColor: '#FFE8F6',
    accentColor: '#FF8AD4',
  },
  {
    id: 'neon_tire',
    name: 'Neon Tire',
    cost: 60,
    tagline: 'Turquoise cyber-tread turbine',
    primaryColor: '#E8FFFF',
    accentColor: '#4EFFCE',
  },
  {
    id: 'prism_wheel',
    name: 'Prism Wheel',
    cost: 100,
    tagline: '8-facet iridescent crystal spinner',
    primaryColor: '#FFF8E8',
    accentColor: '#FFD66E',
  },
  {
    id: 'star_halo',
    name: 'Star Halo',
    cost: 150,
    tagline: 'Celestial crown with orbiting motes',
    primaryColor: '#FFFFFF',
    accentColor: '#FFE082',
  },
  {
    id: 'wisp_aurora',
    name: 'Wisp Crown',
    cost: 0,
    tagline: 'Rescued Firefly Wisp sanctuary aura (10 Wisps)',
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
 * 20 Distinct Atmospheric Realms (4 Kishōtenketsu sub-realms per Dimension).
 * D017 Mid-Tone Skies (repeals L <= 0.034):
 *  - Every sky stop satisfies WCAG relative luminance L in [0.10, 0.24].
 *  - Paired with rgba(8, 18, 32, 0.45) drop-shadow behind the white snake ribbon & Astral Ring (CR >= 7.0:1).
 *  - Dark silhouette hazardFill (L <= 0.018) + high-luminance 3u hazardRim (CR >= 3.0:1 vs sky & >= 12.0:1 vs fill).
 */
export const REALMS: readonly RealmPalette[] = [
  // ================= DIMENSION 1: AETHER MIST — Luminous Ocean-Teal & Soft White Clouds (L1-4) =================
  {
    levelId: 1, dimensionId: 1, stage: 1,
    name: 'Aether Mist', subtitle: 'Daylight Currents',
    bgTop: '#24677C', bgMid1: '#2D7487', bgMid2: '#378091', bgBottom: '#438B9D', ambientOuter: '#061422', cloudTint: '#F4FDFF',
    peakTop: '#1D4D60', peakBot: '#296778', wispRgb: '214, 248, 255', deckRgb: '234, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCEFFF', ribbonShimmer: '#F2FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#BCEFFF',
    hazardFill: '#081829', hazardRim: '#FFF4C2', hazardAccent: '#78E4FF', hazardGlow: 'rgba(116, 224, 255, 0.36)',
    shardFill: '#FFF8D6', shardRim: '#1E88A8', portalOuter: '#9CEBFF', portalInner: '#FFFFFF', telegraphColor: '#FFE08A',
  },
  {
    levelId: 2, dimensionId: 1, stage: 2,
    name: 'Abyssal Teal', subtitle: 'Seafoam Drift',
    bgTop: '#20696C', bgMid1: '#297677', bgMid2: '#328382', bgBottom: '#3E8E8C', ambientOuter: '#051519', cloudTint: '#F2FFFC',
    peakTop: '#1A5153', peakBot: '#25696A', wispRgb: '214, 255, 245', deckRgb: '232, 255, 249',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B4FFEC', ribbonShimmer: '#EEFFF9',
    travelerCore: '#FFFFFF', travelerRing: '#B4FFEC',
    hazardFill: '#071B20', hazardRim: '#FFF1C6', hazardAccent: '#70FFE0', hazardGlow: 'rgba(112, 255, 224, 0.34)',
    shardFill: '#FFF7CE', shardRim: '#1B8C84', portalOuter: '#98FFE7', portalInner: '#FFFFFF', telegraphColor: '#FFD68A',
  },
  {
    levelId: 3, dimensionId: 1, stage: 3,
    name: 'Aurora Fjord', subtitle: 'Lagoon Breeze',
    bgTop: '#256A5D', bgMid1: '#2D776A', bgMid2: '#368474', bgBottom: '#408E7F', ambientOuter: '#051412', cloudTint: '#F3FFF9',
    peakTop: '#1B4E44', peakBot: '#26685C', wispRgb: '216, 255, 236', deckRgb: '234, 255, 245',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BDFFDA', ribbonShimmer: '#F0FFF6',
    travelerCore: '#FFFFFF', travelerRing: '#BDFFDA',
    hazardFill: '#081B18', hazardRim: '#FFEDE6', hazardAccent: '#82FFBE', hazardGlow: 'rgba(130, 255, 190, 0.34)',
    shardFill: '#FFF9D4', shardRim: '#1E8A6E', portalOuter: '#A4FFD0', portalInner: '#FFFFFF', telegraphColor: '#FFC4B4',
  },
  {
    levelId: 4, dimensionId: 1, stage: 4,
    name: 'Midnight Lagoon', subtitle: 'Cerulean Surf',
    bgTop: '#2E648E', bgMid1: '#37709A', bgMid2: '#417CA4', bgBottom: '#4C89AD', ambientOuter: '#061120', cloudTint: '#F2F9FF',
    peakTop: '#204564', peakBot: '#2D5E82', wispRgb: '220, 238, 255', deckRgb: '236, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C4E2FF', ribbonShimmer: '#F2F8FF',
    travelerCore: '#FFFFFF', travelerRing: '#C4E2FF',
    hazardFill: '#091529', hazardRim: '#FFF0C2', hazardAccent: '#8AC4FF', hazardGlow: 'rgba(138, 196, 255, 0.36)',
    shardFill: '#FFF7CE', shardRim: '#246EA8', portalOuter: '#AEE0FF', portalInner: '#FFFFFF', telegraphColor: '#FFD791',
  },

  // ================= DIMENSION 2: VELVET PRISM — Pastel Lavender Dusk (L5-8) =================
  {
    levelId: 5, dimensionId: 2, stage: 1,
    name: 'Velvet Prism', subtitle: 'Lavender Dusk',
    bgTop: '#6055A0', bgMid1: '#6C61AC', bgMid2: '#796DB6', bgBottom: '#8379BE', ambientOuter: '#0B071C', cloudTint: '#F8F3FF',
    peakTop: '#383160', peakBot: '#4C437A', wispRgb: '238, 224, 255', deckRgb: '246, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#ECCFFF', ribbonShimmer: '#FBF4FF',
    travelerCore: '#FFFFFF', travelerRing: '#ECCFFF',
    hazardFill: '#120A26', hazardRim: '#FFF2C8', hazardAccent: '#E6A8FF', hazardGlow: 'rgba(230, 168, 255, 0.36)',
    shardFill: '#FFF6CE', shardRim: '#7548B8', portalOuter: '#F0D0FF', portalInner: '#FFFFFF', telegraphColor: '#FFE08E',
  },
  {
    levelId: 6, dimensionId: 2, stage: 2,
    name: 'Orchid Eclipse', subtitle: 'Lilac Mist',
    bgTop: '#774E96', bgMid1: '#835AA3', bgMid2: '#8F67AC', bgBottom: '#9A72B5', ambientOuter: '#10061B', cloudTint: '#FDF2FF',
    peakTop: '#462D5A', peakBot: '#5E3E75', wispRgb: '250, 224, 255', deckRgb: '252, 238, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFCDFC', ribbonShimmer: '#FFF4FF',
    travelerCore: '#FFFFFF', travelerRing: '#FFCDFC',
    hazardFill: '#160922', hazardRim: '#FFF4C4', hazardAccent: '#FFA6FA', hazardGlow: 'rgba(255, 166, 250, 0.36)',
    shardFill: '#FFF8D4', shardRim: '#9C46A6', portalOuter: '#FFD4FD', portalInner: '#FFFFFF', telegraphColor: '#FFE68C',
  },
  {
    levelId: 7, dimensionId: 2, stage: 3,
    name: 'Ultraviolet Loom', subtitle: 'Periwinkle Loom',
    bgTop: '#5259A2', bgMid1: '#5F66AD', bgMid2: '#6B72B6', bgBottom: '#767DBC', ambientOuter: '#08091C', cloudTint: '#F3F5FF',
    peakTop: '#313564', peakBot: '#444982', wispRgb: '226, 232, 255', deckRgb: '240, 243, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D2D8FF', ribbonShimmer: '#F4F6FF',
    travelerCore: '#FFFFFF', travelerRing: '#D2D8FF',
    hazardFill: '#0E1028', hazardRim: '#D8FFF4', hazardAccent: '#B8B0FF', hazardGlow: 'rgba(184, 176, 255, 0.36)',
    shardFill: '#FFF6CE', shardRim: '#5858B8', portalOuter: '#D0D6FF', portalInner: '#FFFFFF', telegraphColor: '#B5FFE8',
  },
  {
    levelId: 8, dimensionId: 2, stage: 4,
    name: 'Magenta Lattice', subtitle: 'Rose-Violet Haze',
    bgTop: '#854A85', bgMid1: '#925691', bgMid2: '#9D639A', bgBottom: '#A76EA5', ambientOuter: '#130616', cloudTint: '#FFF2FA',
    peakTop: '#4E2A4E', peakBot: '#683B67', wispRgb: '255, 224, 245', deckRgb: '255, 238, 249',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD1EE', ribbonShimmer: '#FFF5FB',
    travelerCore: '#FFFFFF', travelerRing: '#FFD1EE',
    hazardFill: '#1B091D', hazardRim: '#DCF9FF', hazardAccent: '#FF9ED8', hazardGlow: 'rgba(255, 158, 216, 0.36)',
    shardFill: '#FFF7CE', shardRim: '#A8428A', portalOuter: '#FFD4EF', portalInner: '#FFFFFF', telegraphColor: '#C2F4FF',
  },

  // ================= DIMENSION 3: UMBRAL SPIRE — Soft Coral Dawn (L9-12) =================
  {
    levelId: 9, dimensionId: 3, stage: 1,
    name: 'Umbral Spire', subtitle: 'Coral Dawn',
    bgTop: '#884E61', bgMid1: '#965A6B', bgMid2: '#A36576', bgBottom: '#AC7181', ambientOuter: '#14080E', cloudTint: '#FFF4F2',
    peakTop: '#57303D', peakBot: '#734251', wispRgb: '255, 226, 224', deckRgb: '255, 240, 238',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD9CF', ribbonShimmer: '#FFF6F4',
    travelerCore: '#FFFFFF', travelerRing: '#FFD9CF',
    hazardFill: '#1D0C14', hazardRim: '#E2F8FF', hazardAccent: '#9EE6FF', hazardGlow: 'rgba(158, 230, 255, 0.34)',
    shardFill: '#FFF8D4', shardRim: '#B04A62', portalOuter: '#FFE2D8', portalInner: '#FFFFFF', telegraphColor: '#C4F2FF',
  },
  {
    levelId: 10, dimensionId: 3, stage: 2,
    name: 'Jade Cavern', subtitle: 'Blush Horizon',
    bgTop: '#884F58', bgMid1: '#965B63', bgMid2: '#A1676E', bgBottom: '#AA7378', ambientOuter: '#15080C', cloudTint: '#FFF5F1',
    peakTop: '#593239', peakBot: '#75444B', wispRgb: '255, 228, 222', deckRgb: '255, 242, 238',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFE0D4', ribbonShimmer: '#FFF7F4',
    travelerCore: '#FFFFFF', travelerRing: '#FFE0D4',
    hazardFill: '#1E0D11', hazardRim: '#DEFFF2', hazardAccent: '#7BFFCA', hazardGlow: 'rgba(123, 255, 202, 0.34)',
    shardFill: '#FFF8D4', shardRim: '#A84E5A', portalOuter: '#D8FFEE', portalInner: '#FFFFFF', telegraphColor: '#B8FFE4',
  },
  {
    levelId: 11, dimensionId: 3, stage: 3,
    name: 'Crimson Crypt', subtitle: 'Rose-Quartz Sky',
    bgTop: '#914957', bgMid1: '#9F5562', bgMid2: '#AB626D', bgBottom: '#B36E78', ambientOuter: '#16070B', cloudTint: '#FFF3F4',
    peakTop: '#5C2C35', peakBot: '#783D47', wispRgb: '255, 224, 228', deckRgb: '255, 240, 242',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD4DC', ribbonShimmer: '#FFF4F6',
    travelerCore: '#FFFFFF', travelerRing: '#FFD4DC',
    hazardFill: '#1F0A10', hazardRim: '#FFF4C6', hazardAccent: '#FF9EB8', hazardGlow: 'rgba(255, 158, 184, 0.34)',
    shardFill: '#FFF8D6', shardRim: '#B54458', portalOuter: '#FFE0E6', portalInner: '#FFFFFF', telegraphColor: '#FFE89A',
  },
  {
    levelId: 12, dimensionId: 3, stage: 4,
    name: 'Obsidian Abyss', subtitle: 'Peach-Rose Dawn',
    bgTop: '#815069', bgMid1: '#8D5D75', bgMid2: '#99697F', bgBottom: '#A37488', ambientOuter: '#140810', cloudTint: '#FFF4F8',
    peakTop: '#533243', peakBot: '#6E4559', wispRgb: '255, 226, 238', deckRgb: '255, 240, 246',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD6EA', ribbonShimmer: '#FFF5FA',
    travelerCore: '#FFFFFF', travelerRing: '#FFD6EA',
    hazardFill: '#1B0C16', hazardRim: '#E4F7FF', hazardAccent: '#C4B5FF', hazardGlow: 'rgba(196, 181, 255, 0.34)',
    shardFill: '#FFF7D0', shardRim: '#9E4B76', portalOuter: '#E4DEFF', portalInner: '#FFFFFF', telegraphColor: '#C7EEFF',
  },

  // ================= DIMENSION 4: SOLAR DRIFT — Warm Sunlit Amber (L13-16) =================
  {
    levelId: 13, dimensionId: 4, stage: 1,
    name: 'Solar Eclipse', subtitle: 'Warm Sunlit Amber',
    bgTop: '#80562C', bgMid1: '#8E6235', bgMid2: '#9B6E3F', bgBottom: '#A5794B', ambientOuter: '#170E04', cloudTint: '#FFF9EC',
    peakTop: '#5C3D1D', peakBot: '#785129', wispRgb: '255, 238, 206', deckRgb: '255, 246, 228',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFE7BD', ribbonShimmer: '#FFFBF2',
    travelerCore: '#FFFFFF', travelerRing: '#FFE7BD',
    hazardFill: '#1C1105', hazardRim: '#DCF9FF', hazardAccent: '#FFC57A', hazardGlow: 'rgba(255, 197, 122, 0.36)',
    shardFill: '#FFFBE0', shardRim: '#A8621E', portalOuter: '#FFE6B0', portalInner: '#FFFFFF', telegraphColor: '#B8F0FF',
  },
  {
    levelId: 14, dimensionId: 4, stage: 2,
    name: 'Corona Ember', subtitle: 'Terracotta Glow',
    bgTop: '#8B5134', bgMid1: '#995C3E', bgMid2: '#A46947', bgBottom: '#AE7553', ambientOuter: '#180B05', cloudTint: '#FFF6EE',
    peakTop: '#5E3520', peakBot: '#7A472D', wispRgb: '255, 230, 210', deckRgb: '255, 242, 232',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFDFC4', ribbonShimmer: '#FFF8F2',
    travelerCore: '#FFFFFF', travelerRing: '#FFDFC4',
    hazardFill: '#1E0D06', hazardRim: '#DEFFEA', hazardAccent: '#FFA88A', hazardGlow: 'rgba(255, 168, 138, 0.36)',
    shardFill: '#FFF9DA', shardRim: '#B0522A', portalOuter: '#FFE0C2', portalInner: '#FFFFFF', telegraphColor: '#BEFFD6',
  },
  {
    levelId: 15, dimensionId: 4, stage: 3,
    name: 'Molten Horizon', subtitle: 'Golden Ochre',
    bgTop: '#795A25', bgMid1: '#87652C', bgMid2: '#947236', bgBottom: '#9E7C41', ambientOuter: '#160F04', cloudTint: '#FFFAEA',
    peakTop: '#573F18', peakBot: '#735522', wispRgb: '255, 242, 198', deckRgb: '255, 248, 224',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFECBA', ribbonShimmer: '#FFFDF2',
    travelerCore: '#FFFFFF', travelerRing: '#FFECBA',
    hazardFill: '#1B1305', hazardRim: '#E6F2FF', hazardAccent: '#FFD97A', hazardGlow: 'rgba(255, 217, 122, 0.36)',
    shardFill: '#FFFCE4', shardRim: '#9C6C1C', portalOuter: '#FFEBA8', portalInner: '#FFFFFF', telegraphColor: '#C4DEFF',
  },
  {
    levelId: 16, dimensionId: 4, stage: 4,
    name: 'Crimson Flare', subtitle: 'Saffron Sunset',
    bgTop: '#904D3C', bgMid1: '#9E5947', bgMid2: '#A96552', bgBottom: '#B3715E', ambientOuter: '#180906', cloudTint: '#FFF4F0',
    peakTop: '#5F3025', peakBot: '#7B4234', wispRgb: '255, 228, 218', deckRgb: '255, 241, 236',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFDACB', ribbonShimmer: '#FFF6F2',
    travelerCore: '#FFFFFF', travelerRing: '#FFDACB',
    hazardFill: '#1F0B07', hazardRim: '#FFF5C4', hazardAccent: '#FF9EAA', hazardGlow: 'rgba(255, 158, 170, 0.36)',
    shardFill: '#FFF9DC', shardRim: '#B34832', portalOuter: '#FFE2D4', portalInner: '#FFFFFF', telegraphColor: '#FFEB96',
  },

  // ================= DIMENSION 5: ASTRAL CROWN — Aurora Twilight (L17-20) =================
  {
    levelId: 17, dimensionId: 5, stage: 1,
    name: 'Astral Crown', subtitle: 'Aurora Twilight',
    bgTop: '#32638D', bgMid1: '#3A7198', bgMid2: '#447DA0', bgBottom: '#4E88A8', ambientOuter: '#06101E', cloudTint: '#EEFCFF',
    peakTop: '#214260', peakBot: '#2E5B7D', wispRgb: '214, 245, 255', deckRgb: '234, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C2EBFF', ribbonShimmer: '#F2FAFF',
    travelerCore: '#FFFFFF', travelerRing: '#C2EBFF',
    hazardFill: '#091426', hazardRim: '#FFF0C6', hazardAccent: '#9EB8FF', hazardGlow: 'rgba(158, 184, 255, 0.36)',
    shardFill: '#FFF8D4', shardRim: '#2B689E', portalOuter: '#BCE8FF', portalInner: '#FFFFFF', telegraphColor: '#FFD699',
  },
  {
    levelId: 18, dimensionId: 5, stage: 2,
    name: 'Celestial Cobalt', subtitle: 'Boreal Mint',
    bgTop: '#266879', bgMid1: '#2D7486', bgMid2: '#368090', bgBottom: '#418C99', ambientOuter: '#05121A', cloudTint: '#EEFFFA',
    peakTop: '#1B4957', peakBot: '#266474', wispRgb: '214, 255, 248', deckRgb: '232, 255, 251',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#BCF8FF', ribbonShimmer: '#F0FCFF',
    travelerCore: '#FFFFFF', travelerRing: '#BCF8FF',
    hazardFill: '#081822', hazardRim: '#FFECF6', hazardAccent: '#7FE0FF', hazardGlow: 'rgba(127, 224, 255, 0.36)',
    shardFill: '#FFF8D6', shardRim: '#1E7A8C', portalOuter: '#B8F6FF', portalInner: '#FFFFFF', telegraphColor: '#FFC4DC',
  },
  {
    levelId: 19, dimensionId: 5, stage: 3,
    name: 'Prism Zenith', subtitle: 'Aurora Violet',
    bgTop: '#4F5B9A', bgMid1: '#5A68A6', bgMid2: '#6574AF', bgBottom: '#7080B4', ambientOuter: '#080B1C', cloudTint: '#F2F6FF',
    peakTop: '#333B66', peakBot: '#465184', wispRgb: '226, 238, 255', deckRgb: '240, 246, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#D8E2FF', ribbonShimmer: '#F5F8FF',
    travelerCore: '#FFFFFF', travelerRing: '#D8E2FF',
    hazardFill: '#0D1026', hazardRim: '#DCFFF2', hazardAccent: '#DF9EFF', hazardGlow: 'rgba(223, 158, 255, 0.36)',
    shardFill: '#FFF8D4', shardRim: '#4E5BA8', portalOuter: '#DCF0FF', portalInner: '#FFFFFF', telegraphColor: '#B8FFE8',
  },
  {
    levelId: 20, dimensionId: 5, stage: 4,
    name: 'Eternal Void', subtitle: 'Zenith Aurora',
    bgTop: '#346483', bgMid1: '#3D728F', bgMid2: '#467D98', bgBottom: '#5189A1', ambientOuter: '#06111B', cloudTint: '#F0FCFF',
    peakTop: '#23445B', peakBot: '#315D78', wispRgb: '220, 246, 255', deckRgb: '236, 250, 255',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#CCF0FF', ribbonShimmer: '#FFFFFF',
    travelerCore: '#FFFFFF', travelerRing: '#FFF0B8',
    hazardFill: '#091522', hazardRim: '#FFF4C2', hazardAccent: '#FFE485', hazardGlow: 'rgba(255, 228, 133, 0.38)',
    shardFill: '#FFF9D8', shardRim: '#2E6C92', portalOuter: '#FFEAA0', portalInner: '#FFFFFF', telegraphColor: '#FFE082',
  },
] as const;

export const BONUS_RIFT_PALETTE: RealmPalette = {
  levelId: 0,
  dimensionId: 1,
  stage: 1,
  name: 'Golden Bonus Rift',
  subtitle: 'Zero-Death Shard Sanctuary',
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
  hazardFill: '#091822',
  hazardRim: '#FFF3B8',
  hazardAccent: '#78F0FF',
  hazardGlow: 'rgba(255, 230, 128, 0.36)',
  shardFill: '#FFFBE0',
  shardRim: '#1E7E8E',
  portalOuter: '#FFE885',
  portalInner: '#FFFFFF',
  telegraphColor: '#FFE680',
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
