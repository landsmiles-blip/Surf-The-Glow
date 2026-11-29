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

export type HazardKind = 'monolith' | 'l_shard' | 'orb' | 'crystal_cross' | 'twin_petal';

export interface Hazard {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  /**
   * Shape dimensions (in world units u):
   * - monolith: width x height OBB
   * - l_shard: outer bounding box width x height (arm thickness = width * L_SHARD_ARM_RATIO)
   * - orb: circular projectile diameter (collider radius = width * ORB_RADIUS_RATIO)
   * - crystal_cross: armLength (width) x armThickness (height)
   * - twin_petal: bladeLength (width) x bladeThickness (height)
   */
  width: number;
  height: number;
  /** Optional horizontal/vertical velocity (u/s); negative vx for incoming orbs */
  vx: number;
  vy: number;
  baseY: number;
  oscAmp: number;
  oscFreq: number;
  oscPhase: number;
  /** Rotation angle and angular velocity (rad, rad/s) */
  angle: number;
  angularSpeed: number;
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
  enteredPortal: boolean;
  boundaryDeath: 'ceiling' | 'floor' | null;
}
