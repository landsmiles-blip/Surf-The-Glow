export interface Vec2 {
  x: number;
  y: number;
}

export interface RibbonSegment {
  id: number;
  strokeId: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Immutable geometric length in world units (used for sliding-window snake retraction) */
  len?: number;
  /** Immutable upward pointer velocity hint at commit time (<= 0, u/s) for whip-launch feel */
  whipVy?: number;
  age: number;
  /** Spawn guard (C1.2): ignored by physics until traveler clears r + ribbonR + margin */
  ghost: boolean;
  /** H1′ stroke utility telemetry */
  touched: boolean;
}

export interface ActiveStroke {
  id: number;
  /** Raw committed polyline points (immutable once pushed) */
  points: Vec2[];
  /** Current live arc length of active segments in world units (sliding-window snake cap) */
  arcLength: number;
  /** True while still accepting segments before pointerup */
  active: boolean;
  startedAtMs: number;
  padPts: Vec2[];
  worldPts: Vec2[];
  touchedByTraveler: boolean;
}

export interface TravelerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  prevX: number;
  prevY: number;
  /** Cosmetic spin angle in radians (omega = v_t / r) */
  angle: number;
  prevAngle: number;
  omega: number;
  /** Elastic squash-and-stretch visual state (D008) */
  squash: number; // positive = stretched along tangent / squashed along normal
  squashNormalAngle: number;
  grounded: boolean;
  lastContactTimeS: number;
}

export type HazardKind =
  | 'monolith'
  | 'l_shard'
  | 'orb'
  | 'crystal_cross'
  | 'twin_petal'
  | 'stalactite'
  | 'pendulum'
  | 'comet'
  | 'pulse_ring';

export interface Hazard {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  /**
   * Shape dimensions (in world units u):
   * - monolith: width x height OBB
   * - l_shard: outer bounding box width x height (arm thickness = width * L_SHARD_ARM_RATIO)
   * - orb / comet: circular projectile diameter (collider radius = width * ORB_RADIUS_RATIO)
   * - crystal_cross: armLength (width) x armThickness (height)
   * - twin_petal: bladeLength (width) x bladeThickness (height)
   * - stalactite: baseWidth (width) x spireHeight (height)
   * - pendulum: bobDiameter (width) x armLength (height), pivoted at (x, y)
   * - pulse_ring: baseDiameter (width), pulsing radius = (width * 0.5) * (1 + pulseAmp * sin(...))
   */
  width: number;
  height: number;
  /** Optional horizontal/vertical velocity (u/s); negative vx for incoming orbs/comets */
  vx: number;
  vy: number;
  baseY: number;
  oscAmp: number;
  oscFreq: number;
  oscPhase: number;
  /** Rotation angle and angular velocity (rad, rad/s) */
  angle: number;
  angularSpeed: number;
  /** Pendulum swing parameters (angle = baseAngle + sin(t*oscFreq + oscPhase)*swingAmp) */
  baseAngle?: number;
  swingAmp?: number;
  /** Pulse ring breathing parameters */
  pulseAmp?: number;
  liveRadius?: number;
  /** Nominal encounter X for D(L) geometry clustering (horizontal projectiles) */
  meetX?: number;
  /** Optional trigger X where horizontal projectiles launch toward meetX */
  launchTriggerX?: number;
  launched?: boolean;
  /** Anchor orientation for stalactites/pendulums */
  anchorTop?: boolean;
  /** Optional upper-stratosphere sentinel layer (D017 anti-cheese) */
  highAltitude?: boolean;
  /** D021: When true, locks onto traveler altitude band at launch if traveler.y < TUNING.HIGH_SKY_TRACK_Y */
  trackHighSky?: boolean;
  /** D021: Vertical offset (u) applied when altitude-tracking hunter launches */
  trackYOffset?: number;
  /** Fairness telegraph & H3′ telemetry */
  telegraphShownAtMs: number | null;
  firstVisibleAtMs: number | null;
  encounterCounted: boolean;
}

export interface ResonanceShard {
  id: string;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  pulsePhase: number;
}

export interface CrystalLantern {
  id: string;
  x: number;
  y: number;
  radius: number;
  rescued: boolean;
  pulsePhase: number;
  pocket: 'high' | 'low';
}

export interface FireflyWisp {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  orbitPhase: number;
  slotIndex: number;
  color: string;
}

export interface FlyingShard {
  id: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  t: number;
  duration: number;
  color: string;
  rim: string;
  value: number;
}

export interface PortalState {
  x: number;
  y: number;
  height: number;
  pullRadius: number;
  entered: boolean;
  warpProgress: number; // 0..1 over PORTAL_WARP_DURATION_S
}

export interface ContactEvent {
  normalSpeed: number;
  nx: number;
  ny: number;
  x: number;
  y: number;
  strokeId: number;
  bounced: boolean;
}

export interface StepResult {
  contact: ContactEvent | null;
  hitHazard: Hazard | null;
  collectedShards: ResonanceShard[];
  rescuedLanterns: CrystalLantern[];
  enteredPortal: boolean;
  boundaryDeath: 'ceiling' | 'floor' | null;
}
