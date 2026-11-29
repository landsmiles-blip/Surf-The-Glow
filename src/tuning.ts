/**
 * Single Source of Truth for Surf The Glow (Riftline) — Locked D001–D016.
 * Every physics, layout, audio, visual contrast, skin, realm, open-sky, and difficulty constant lives here.
 * Snapshotted automatically into every dev telemetry export.
 */

export type DimensionId = 1 | 2 | 3 | 4 | 5;
export type KishoStage = 1 | 2 | 3 | 4;
export type SkinId = 'astral_ring' | 'cosmic_donut' | 'neon_tire' | 'prism_wheel' | 'star_halo';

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
  // World & Units (C1.6, C2.1, D016)
  WORLD_WIDTH: 720,
  WORLD_HEIGHT: 1000,
  TRAVELER_VIEWPORT_X: 200, // ~1.82s look-ahead at BASE_VX = 285
  UNITS_PER_METER: 10, // 1m = 10u
  LEVEL_LENGTH_M: 600, // Baseline reference length (levels vary 550m–800m on Sawtooth curve)
  LEVEL_LENGTH_MIN_M: 550,
  LEVEL_LENGTH_MAX_M: 800,
  BONUS_RIFT_LENGTH_M: 450, // Zero-death tension-release shard tunnel
  BONUS_RIFT_INTERVAL: 3, // Every 3rd level (L3, L6, L9, L12, L15, L18, L21...)
  RUNWAY_SAFE_M: 52, // Crisp ~1.8s action runway after first touch on L2+ (D017)
  ONBOARDING_SAFE_M: 75, // Level 1 ~2.6s onboarding zone (0–75m)
  PORTAL_HEIGHT: 260,
  PORTAL_PULL_RADIUS: 65,
  PORTAL_WARP_DURATION_S: 0.6,

  // Physics (C1 — D007 constant across all Dimensions, D017 Draw-The-Line Throw-and-Catch + Speed Rush)
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  TRAVELER_RADIUS: 17,
  RIBBON_RADIUS: 3.5,
  BASE_VX: 285,
  LAUNCH_START_VX: 215,
  LAUNCH_RAMP_DURATION_S: 0.85, // Crisp 0.85s ramp 215 -> 285 u/s (zero slow crawl)
  MIN_VX: 205,
  MAX_VX: 430,
  VX_CRUISE_STIFFNESS: 0.90, // Preserve downhill & surf momentum bursts
  GRAVITY: 480, // Floaty readable air-throw parabola (D017)
  MAX_SPEED: 1400, // |v| <= 1400 u/s
  OPEN_SKY_MAX_Y: -220, // Soft-return open-sky altitude limit above top edge (D016/D017)
  OPEN_SKY_RETURN_GRAVITY: 1450, // Buoyant progressive return pull when y < 0
  OPEN_SKY_UPWARD_DAMP: 1.8, // Gentle upward damping above y = 0 for soaring hang-time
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
  RIBBON_SNAKE_MAX_ARC_U: 320, // Agile responsive Draw-The-Line snake ribbon
  MIN_SEGMENT_DIST: 10, // u
  SPAWN_CLEAR_MARGIN: 2,
  PLAYFIELD_CEILING_Y: 26, // Reference upper playfield frame margin (non-lethal under D016)
  PLAYFIELD_FLOOR_Y: 982,

  // Hazard & Collectible Geometry Ratios (Single Source of Truth for Solver + Renderer)
  L_SHARD_ARM_RATIO: 0.44,
  ORB_RADIUS_RATIO: 0.46,
  TWIN_PETAL_HALF_ANGLE_RAD: Math.PI / 6,
  STALACTITE_TIP_WIDTH_RATIO: 0.52,
  PENDULUM_ROD_HALF_WIDTH_U: 5,
  HAZARD_HITBOX_FORGIVENESS_U: 2,
  SHARD_RADIUS_U: 14,

  // Difficulty Formula D(L) & Open-Sky Constants (Locked D014 / D015 / D016)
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
  OPEN_SKY_MIN_FRAME_PCT: 0.80, // >= 80% open sky per 720x1000 frame (D016)
  OPEN_SKY_MIN_LEVEL_PCT: 0.85, // >= 85% open sky across full level (D016)
  MAX_SIGNATURE_SETPIECES_PER_LEVEL: 2, // Strict 1-2 large set-piece cap (D016)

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
  PAD_MAP_Y_MIN: 80,
  PAD_MAP_Y_MAX: 964,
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
 * Every sky gradient stop & hazardFill satisfies WCAG L <= 0.034 (CR(#FFFFFF) >= 12.5:1),
 * and every hazardRim satisfies CR >= 4.5:1 against all sky stops and hazardFill.
 */
export const REALMS: readonly RealmPalette[] = [
  // ================= DIMENSION 1: AETHER MIST (L1-4) =================
  {
    levelId: 1, dimensionId: 1, stage: 1,
    name: 'Aether Mist', subtitle: 'Twilight Currents',
    bgTop: '#040C1A', bgMid1: '#07172C', bgMid2: '#0A1E36', bgBottom: '#0C253D', ambientOuter: '#020711',
    peakTop: '#061528', peakBot: '#0B223B', wispRgb: '52, 174, 224', deckRgb: '24, 86, 138',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#78E4FF', ribbonShimmer: '#EAF6FF',
    travelerCore: '#FFFFFF', travelerRing: '#9CEBFF',
    hazardFill: '#0B1F3B', hazardRim: '#FFB085', hazardAccent: '#78E4FF', hazardGlow: 'rgba(116, 224, 255, 0.34)',
    shardFill: '#FFF5D1', shardRim: '#52D8FF', portalOuter: '#52D8FF', portalInner: '#FFF5D1', telegraphColor: '#FFB085',
  },
  {
    levelId: 2, dimensionId: 1, stage: 2,
    name: 'Abyssal Teal', subtitle: 'Moonlit Tide',
    bgTop: '#031018', bgMid1: '#061B26', bgMid2: '#082530', bgBottom: '#0B2F39', ambientOuter: '#02090F',
    peakTop: '#04171F', peakBot: '#092A33', wispRgb: '58, 212, 198', deckRgb: '18, 102, 104',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#70FFE0', ribbonShimmer: '#E6FFF9',
    travelerCore: '#FFFFFF', travelerRing: '#7FFFE4',
    hazardFill: '#08242C', hazardRim: '#FFC178', hazardAccent: '#70FFE0', hazardGlow: 'rgba(112, 255, 224, 0.32)',
    shardFill: '#FFF4C8', shardRim: '#62F5D8', portalOuter: '#62F5D8', portalInner: '#FFF6D8', telegraphColor: '#FFC178',
  },
  {
    levelId: 3, dimensionId: 1, stage: 3,
    name: 'Aurora Fjord', subtitle: 'Boreal Drift',
    bgTop: '#041214', bgMid1: '#071D20', bgMid2: '#0B262B', bgBottom: '#0E2E35', ambientOuter: '#020A0C',
    peakTop: '#05191C', peakBot: '#0B282E', wispRgb: '92, 232, 178', deckRgb: '22, 98, 92',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#82FFBE', ribbonShimmer: '#EBFFF4',
    travelerCore: '#FFFFFF', travelerRing: '#9EFFCD',
    hazardFill: '#0A2528', hazardRim: '#FF988A', hazardAccent: '#82FFBE', hazardGlow: 'rgba(130, 255, 190, 0.32)',
    shardFill: '#FFF7CE', shardRim: '#78FFBA', portalOuter: '#78FFBA', portalInner: '#FFF8DB', telegraphColor: '#FF988A',
  },
  {
    levelId: 4, dimensionId: 1, stage: 4,
    name: 'Midnight Lagoon', subtitle: 'Cobalt Tempest',
    bgTop: '#04091E', bgMid1: '#081232', bgMid2: '#0C1A42', bgBottom: '#10224E', ambientOuter: '#020512',
    peakTop: '#060F29', peakBot: '#0D1E46', wispRgb: '96, 172, 255', deckRgb: '28, 72, 152',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#8AC4FF', ribbonShimmer: '#EEF5FF',
    travelerCore: '#FFFFFF', travelerRing: '#A6D2FF',
    hazardFill: '#0C183D', hazardRim: '#FFBA7A', hazardAccent: '#8AC4FF', hazardGlow: 'rgba(138, 196, 255, 0.34)',
    shardFill: '#FFF5CC', shardRim: '#7CC0FF', portalOuter: '#7CC0FF', portalInner: '#FFF6D6', telegraphColor: '#FFBA7A',
  },

  // ================= DIMENSION 2: VELVET PRISM (L5-8) =================
  {
    levelId: 5, dimensionId: 2, stage: 1,
    name: 'Velvet Prism', subtitle: 'Astral Lattice',
    bgTop: '#0C061C', bgMid1: '#13092A', bgMid2: '#1B0D38', bgBottom: '#231144', ambientOuter: '#060311',
    peakTop: '#100722', peakBot: '#1D0E3A', wispRgb: '166, 98, 230', deckRgb: '92, 44, 154',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#E6A8FF', ribbonShimmer: '#F5ECFF',
    travelerCore: '#FFFFFF', travelerRing: '#E6A8FF',
    hazardFill: '#1C0D38', hazardRim: '#FF80B5', hazardAccent: '#E6A8FF', hazardGlow: 'rgba(230, 168, 255, 0.36)',
    shardFill: '#FFF4C2', shardRim: '#E6A8FF', portalOuter: '#E6A8FF', portalInner: '#FFF8E2', telegraphColor: '#FF80B5',
  },
  {
    levelId: 6, dimensionId: 2, stage: 2,
    name: 'Orchid Eclipse', subtitle: 'Amethyst Mirror',
    bgTop: '#14051A', bgMid1: '#1E0826', bgMid2: '#290D33', bgBottom: '#33113E', ambientOuter: '#0B020F',
    peakTop: '#18061F', peakBot: '#2B0E35', wispRgb: '214, 96, 208', deckRgb: '116, 38, 128',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFA6FA', ribbonShimmer: '#FFEFFF',
    travelerCore: '#FFFFFF', travelerRing: '#FFB5FB',
    hazardFill: '#240B2E', hazardRim: '#FFE082', hazardAccent: '#FFA6FA', hazardGlow: 'rgba(255, 166, 250, 0.34)',
    shardFill: '#FFF7D0', shardRim: '#FF9BF5', portalOuter: '#FF9BF5', portalInner: '#FFF9E0', telegraphColor: '#FFE082',
  },
  {
    levelId: 7, dimensionId: 2, stage: 3,
    name: 'Ultraviolet Loom', subtitle: 'Indigo Spinners',
    bgTop: '#080620', bgMid1: '#100B32', bgMid2: '#171144', bgBottom: '#1E1652', ambientOuter: '#040314',
    peakTop: '#0C0829', peakBot: '#181247', wispRgb: '132, 118, 255', deckRgb: '64, 52, 168',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#B8B0FF', ribbonShimmer: '#F1EFFF',
    travelerCore: '#FFFFFF', travelerRing: '#C8C2FF',
    hazardFill: '#14103E', hazardRim: '#7FFFD4', hazardAccent: '#B8B0FF', hazardGlow: 'rgba(184, 176, 255, 0.36)',
    shardFill: '#FFF5C4', shardRim: '#A89EFF', portalOuter: '#A89EFF', portalInner: '#FFF8DC', telegraphColor: '#7FFFD4',
  },
  {
    levelId: 8, dimensionId: 2, stage: 4,
    name: 'Magenta Lattice', subtitle: 'Royal Vortex',
    bgTop: '#1A0416', bgMid1: '#260721', bgMid2: '#330B2D', bgBottom: '#3E0F36', ambientOuter: '#0E020C',
    peakTop: '#1F051A', peakBot: '#340B2D', wispRgb: '238, 92, 178', deckRgb: '132, 34, 102',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FF9ED8', ribbonShimmer: '#FFEEF8',
    travelerCore: '#FFFFFF', travelerRing: '#FFB5E1',
    hazardFill: '#2C0A26', hazardRim: '#98F5FF', hazardAccent: '#FF9ED8', hazardGlow: 'rgba(255, 158, 216, 0.36)',
    shardFill: '#FFF7CE', shardRim: '#FF8FD2', portalOuter: '#FF8FD2', portalInner: '#FFF9E0', telegraphColor: '#98F5FF',
  },

  // ================= DIMENSION 3: UMBRAL SPIRE (L9-12) =================
  {
    levelId: 9, dimensionId: 3, stage: 1,
    name: 'Umbral Spire', subtitle: 'Hanging Chasm',
    bgTop: '#070B12', bgMid1: '#0D141F', bgMid2: '#131C2B', bgBottom: '#192536', ambientOuter: '#03060A',
    peakTop: '#090E17', peakBot: '#141E2D', wispRgb: '118, 168, 206', deckRgb: '48, 74, 108',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#9EE6FF', ribbonShimmer: '#EDF9FF',
    travelerCore: '#FFFFFF', travelerRing: '#B4ECFF',
    hazardFill: '#121A26', hazardRim: '#FF9E6D', hazardAccent: '#9EE6FF', hazardGlow: 'rgba(158, 230, 255, 0.32)',
    shardFill: '#FFF5CA', shardRim: '#8CE0FF', portalOuter: '#8CE0FF', portalInner: '#FFF8DB', telegraphColor: '#FF9E6D',
  },
  {
    levelId: 10, dimensionId: 3, stage: 2,
    name: 'Jade Cavern', subtitle: 'Echoing Vault',
    bgTop: '#04110E', bgMid1: '#081D18', bgMid2: '#0C2822', bgBottom: '#10332B', ambientOuter: '#020907',
    peakTop: '#061713', peakBot: '#0D2B24', wispRgb: '72, 208, 162', deckRgb: '24, 96, 76',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#7BFFCA', ribbonShimmer: '#EAFFF6',
    travelerCore: '#FFFFFF', travelerRing: '#96FFD5',
    hazardFill: '#0B241E', hazardRim: '#FFAD87', hazardAccent: '#7BFFCA', hazardGlow: 'rgba(123, 255, 202, 0.32)',
    shardFill: '#FFF7CE', shardRim: '#6CF5BC', portalOuter: '#6CF5BC', portalInner: '#FFF9DF', telegraphColor: '#FFAD87',
  },
  {
    levelId: 11, dimensionId: 3, stage: 3,
    name: 'Crimson Crypt', subtitle: 'Pendulum Rift',
    bgTop: '#16050A', bgMid1: '#230811', bgMid2: '#300C18', bgBottom: '#3B101F', ambientOuter: '#0B0205',
    peakTop: '#1B060D', peakBot: '#310C18', wispRgb: '222, 82, 118', deckRgb: '116, 30, 56',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FF9EB8', ribbonShimmer: '#FFEFF4',
    travelerCore: '#FFFFFF', travelerRing: '#FFB5CA',
    hazardFill: '#290A14', hazardRim: '#FFE17D', hazardAccent: '#FF9EB8', hazardGlow: 'rgba(255, 158, 184, 0.34)',
    shardFill: '#FFF7D2', shardRim: '#FF91AE', portalOuter: '#FF91AE', portalInner: '#FFF9E2', telegraphColor: '#FFE17D',
  },
  {
    levelId: 12, dimensionId: 3, stage: 4,
    name: 'Obsidian Abyss', subtitle: 'Iron Spire Gate',
    bgTop: '#080710', bgMid1: '#100E1F', bgMid2: '#18142C', bgBottom: '#201B38', ambientOuter: '#040309',
    peakTop: '#0B0A16', peakBot: '#18142D', wispRgb: '154, 138, 224', deckRgb: '68, 56, 128',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C4B5FF', ribbonShimmer: '#F3F0FF',
    travelerCore: '#FFFFFF', travelerRing: '#D2C7FF',
    hazardFill: '#151226', hazardRim: '#FF8E8E', hazardAccent: '#C4B5FF', hazardGlow: 'rgba(196, 181, 255, 0.34)',
    shardFill: '#FFF5CA', shardRim: '#B5A3FF', portalOuter: '#B5A3FF', portalInner: '#FFF8DC', telegraphColor: '#FF8E8E',
  },

  // ================= DIMENSION 4: SOLAR DRIFT (L13-16) =================
  {
    levelId: 13, dimensionId: 4, stage: 1,
    name: 'Solar Eclipse', subtitle: 'Amber Dusk',
    bgTop: '#170B04', bgMid1: '#231206', bgMid2: '#2F1809', bgBottom: '#3A1E0C', ambientOuter: '#0C0502',
    peakTop: '#1B0D04', peakBot: '#301909', wispRgb: '238, 148, 72', deckRgb: '124, 62, 22',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFC57A', ribbonShimmer: '#FFF6E8',
    travelerCore: '#FFFFFF', travelerRing: '#FFD599',
    hazardFill: '#291507', hazardRim: '#7EE8FF', hazardAccent: '#FFC57A', hazardGlow: 'rgba(255, 197, 122, 0.34)',
    shardFill: '#FFF9D6', shardRim: '#FFB964', portalOuter: '#FFB964', portalInner: '#FFFBEB', telegraphColor: '#7EE8FF',
  },
  {
    levelId: 14, dimensionId: 4, stage: 2,
    name: 'Corona Ember', subtitle: 'Comet Stream',
    bgTop: '#190704', bgMid1: '#260C07', bgMid2: '#33110A', bgBottom: '#3E160E', ambientOuter: '#0D0302',
    peakTop: '#1E0905', peakBot: '#34110A', wispRgb: '242, 112, 74', deckRgb: '128, 44, 24',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFA88A', ribbonShimmer: '#FFF0EB',
    travelerCore: '#FFFFFF', travelerRing: '#FFBEAA',
    hazardFill: '#2C0E08', hazardRim: '#9BFFB8', hazardAccent: '#FFA88A', hazardGlow: 'rgba(255, 168, 138, 0.34)',
    shardFill: '#FFF8D4', shardRim: '#FF9878', portalOuter: '#FF9878', portalInner: '#FFFBE6', telegraphColor: '#9BFFB8',
  },
  {
    levelId: 15, dimensionId: 4, stage: 3,
    name: 'Molten Horizon', subtitle: 'Solar Pulse',
    bgTop: '#180E03', bgMid1: '#241605', bgMid2: '#301E08', bgBottom: '#3B250B', ambientOuter: '#0D0701',
    peakTop: '#1C1104', peakBot: '#311E08', wispRgb: '234, 174, 64', deckRgb: '120, 78, 18',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FFD97A', ribbonShimmer: '#FFF9E8',
    travelerCore: '#FFFFFF', travelerRing: '#FFE39C',
    hazardFill: '#2A1A06', hazardRim: '#B0D0FF', hazardAccent: '#FFD97A', hazardGlow: 'rgba(255, 217, 122, 0.34)',
    shardFill: '#FFFBE0', shardRim: '#FFCF66', portalOuter: '#FFCF66', portalInner: '#FFFFEE', telegraphColor: '#B0D0FF',
  },
  {
    levelId: 16, dimensionId: 4, stage: 4,
    name: 'Crimson Flare', subtitle: 'Helios Zenith',
    bgTop: '#1B0408', bgMid1: '#29070D', bgMid2: '#360B13', bgBottom: '#420F18', ambientOuter: '#0E0204',
    peakTop: '#20050A', peakBot: '#370B13', wispRgb: '245, 92, 114', deckRgb: '132, 34, 48',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#FF9EAA', ribbonShimmer: '#FFEFF1',
    travelerCore: '#FFFFFF', travelerRing: '#FFB5BE',
    hazardFill: '#2E0910', hazardRim: '#FFE678', hazardAccent: '#FF9EAA', hazardGlow: 'rgba(255, 158, 170, 0.36)',
    shardFill: '#FFF9D8', shardRim: '#FF8D9C', portalOuter: '#FF8D9C', portalInner: '#FFFBE8', telegraphColor: '#FFE678',
  },

  // ================= DIMENSION 5: ASTRAL CROWN (L17-20) =================
  {
    levelId: 17, dimensionId: 5, stage: 1,
    name: 'Astral Crown', subtitle: 'Convergence Gate',
    bgTop: '#06081D', bgMid1: '#0C1030', bgMid2: '#131842', bgBottom: '#1A2050', ambientOuter: '#030410',
    peakTop: '#080C26', peakBot: '#141A44', wispRgb: '124, 156, 255', deckRgb: '48, 66, 154',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#9EB8FF', ribbonShimmer: '#EFF4FF',
    travelerCore: '#FFFFFF', travelerRing: '#B5C9FF',
    hazardFill: '#11163B', hazardRim: '#FFAD85', hazardAccent: '#9EB8FF', hazardGlow: 'rgba(158, 184, 255, 0.36)',
    shardFill: '#FFF7D0', shardRim: '#8FA9FF', portalOuter: '#8FA9FF', portalInner: '#FFF9E2', telegraphColor: '#FFAD85',
  },
  {
    levelId: 18, dimensionId: 5, stage: 2,
    name: 'Celestial Cobalt', subtitle: 'Starweaver Run',
    bgTop: '#040F1C', bgMid1: '#071B30', bgMid2: '#0B2642', bgBottom: '#0F3050', ambientOuter: '#020810',
    peakTop: '#051526', peakBot: '#0C2742', wispRgb: '78, 198, 255', deckRgb: '26, 94, 156',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#7FE0FF', ribbonShimmer: '#EBFAFF',
    travelerCore: '#FFFFFF', travelerRing: '#9CE9FF',
    hazardFill: '#0A2138', hazardRim: '#FF98BA', hazardAccent: '#7FE0FF', hazardGlow: 'rgba(127, 224, 255, 0.36)',
    shardFill: '#FFF8D4', shardRim: '#6AD8FF', portalOuter: '#6AD8FF', portalInner: '#FFF9E6', telegraphColor: '#FF98BA',
  },
  {
    levelId: 19, dimensionId: 5, stage: 3,
    name: 'Prism Zenith', subtitle: 'Aurora Spire',
    bgTop: '#10061E', bgMid1: '#190A30', bgMid2: '#230E42', bgBottom: '#2C1350', ambientOuter: '#080311',
    peakTop: '#140826', peakBot: '#240F42', wispRgb: '198, 114, 255', deckRgb: '92, 42, 152',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#DF9EFF', ribbonShimmer: '#F8EEFF',
    travelerCore: '#FFFFFF', travelerRing: '#E7B5FF',
    hazardFill: '#1D0C38', hazardRim: '#7DFFCE', hazardAccent: '#DF9EFF', hazardGlow: 'rgba(223, 158, 255, 0.36)',
    shardFill: '#FFF7CE', shardRim: '#D48EFF', portalOuter: '#D48EFF', portalInner: '#FFF9E0', telegraphColor: '#7DFFCE',
  },
  {
    levelId: 20, dimensionId: 5, stage: 4,
    name: 'Eternal Void', subtitle: 'Crown Apex',
    bgTop: '#05050E', bgMid1: '#0B0B1E', bgMid2: '#12122E', bgBottom: '#19193D', ambientOuter: '#020208',
    peakTop: '#070715', peakBot: '#131330', wispRgb: '188, 174, 255', deckRgb: '64, 56, 138',
    ribbonPrimary: '#FFFFFF', ribbonGlow: '#C8E6FF', ribbonShimmer: '#FFFFFF',
    travelerCore: '#FFFFFF', travelerRing: '#FFE485',
    hazardFill: '#10102A', hazardRim: '#FF85A1', hazardAccent: '#FFE485', hazardGlow: 'rgba(255, 228, 133, 0.38)',
    shardFill: '#FFF9D6', shardRim: '#FFE485', portalOuter: '#FFE485', portalInner: '#FFFFFF', telegraphColor: '#FF85A1',
  },
] as const;

export const BONUS_RIFT_PALETTE: RealmPalette = {
  levelId: 0,
  dimensionId: 1,
  stage: 1,
  name: 'Golden Bonus Rift',
  subtitle: 'Zero-Death Shard Sanctuary',
  bgTop: '#0E0A1C',
  bgMid1: '#17112B',
  bgMid2: '#20183A',
  bgBottom: '#281F46',
  ambientOuter: '#070511',
  peakTop: '#120D24',
  peakBot: '#21193B',
  wispRgb: '245, 200, 96',
  deckRgb: '116, 84, 34',
  ribbonPrimary: '#FFFFFF',
  ribbonGlow: '#FFE680',
  ribbonShimmer: '#FFFBE8',
  travelerCore: '#FFFFFF',
  travelerRing: '#FFE680',
  hazardFill: '#1C1433',
  hazardRim: '#FFE680',
  hazardAccent: '#78F0FF',
  hazardGlow: 'rgba(255, 230, 128, 0.36)',
  shardFill: '#FFF8CC',
  shardRim: '#FFD24C',
  portalOuter: '#FFD24C',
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
