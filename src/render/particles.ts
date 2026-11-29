/**
 * Pre-allocated zero-GC Particle, Bokeh Sparkle, Ripple & Popup Pool (D004, D008).
 * Handles contact sparks, shard pickup bursts, crash shatter fragments, celebratory confetti,
 * expanding shock rings, bottom-pad bokeh sparkles, floating score popups, and traveler wake.
 */

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  color: string;
  kind: 'spark' | 'shard' | 'fragment' | 'confetti';
  angle: number;
  vAngle: number;
  tilt: number;
  vTilt: number;
  space: 'world' | 'screen';
}

export interface ShockRing {
  active: boolean;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  startR: number;
  endR: number;
  color: string;
  lineWidth: number;
}

export interface PadSparkle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  radius: number;
  alpha: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  age: number;
  maxAge: number;
  text: string;
  color: string;
}

export interface TrailPoint {
  x: number;
  y: number;
  boost: number;
}

export interface RibbonStardust {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  color: string;
  twinklePhase: number;
  isCross: boolean;
}

const CONFETTI_COLORS = [
  '#3CE6FF',
  '#FF4D8D',
  '#FFD84D',
  '#53F28A',
  '#FF8A3C',
  '#B485FF',
] as const;

export class ParticlePool {
  readonly particles: Particle[];
  readonly rings: ShockRing[];
  readonly padSparkles: PadSparkle[];
  readonly floatingTexts: FloatingText[];
  readonly ribbonStardust: RibbonStardust[];
  readonly trail: TrailPoint[] = [];
  boostGlow = 0;

  private pCursor = 0;
  private rCursor = 0;
  private sCursor = 0;
  private fCursor = 0;
  private sdCursor = 0;
  private readonly maxTrail = 22;
  private readonly trailReserve: TrailPoint[];

  constructor(
    maxParticles = 180,
    maxRings = 20,
    maxPadSparkles = 72,
    maxFloatingTexts = 16,
    maxRibbonStardust = 90,
  ) {
    this.particles = Array.from({ length: maxParticles }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      maxAge: 0.4,
      size: 3,
      color: '#FFFFFF',
      kind: 'spark' as const,
      angle: 0,
      vAngle: 0,
      tilt: 0,
      vTilt: 0,
      space: 'world' as const,
    }));

    this.rings = Array.from({ length: maxRings }, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      maxAge: 0.35,
      startR: 10,
      endR: 60,
      color: '#FFFFFF',
      lineWidth: 2,
    }));

    this.padSparkles = Array.from({ length: maxPadSparkles }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      maxAge: 0.65,
      radius: 8,
      alpha: 0.7,
    }));

    this.floatingTexts = Array.from({ length: maxFloatingTexts }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -72,
      age: 0,
      maxAge: 0.72,
      text: '+1',
      color: '#FFFFFF',
    }));

    this.trailReserve = Array.from({ length: this.maxTrail }, () => ({
      x: 0,
      y: 0,
      boost: 0,
    }));

    this.ribbonStardust = Array.from({ length: maxRibbonStardust }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      maxAge: 0.8,
      size: 2,
      color: '#FFD670',
      twinklePhase: 0,
      isCross: false,
    }));
  }

  /** Reset all pooled visual effects for a fresh run. */
  reset(): void {
    for (const p of this.particles) p.active = false;
    for (const r of this.rings) r.active = false;
    for (const s of this.padSparkles) s.active = false;
    for (const f of this.floatingTexts) f.active = false;
    for (const sd of this.ribbonStardust) sd.active = false;
    while (this.trail.length > 0) {
      const pt = this.trail.pop();
      if (pt) this.trailReserve.push(pt);
    }
    this.sdCursor = 0;
    this.boostGlow = 0;
  }

  /** Push a traveler trail sample using the pre-allocated point reserve (zero GC). */
  pushTrail(x: number, y: number): void {
    let pt: TrailPoint;
    if (this.trail.length >= this.maxTrail) {
      pt = this.trail.shift()!;
    } else {
      pt = this.trailReserve.pop() ?? { x: 0, y: 0, boost: 0 };
    }
    pt.x = x;
    pt.y = y;
    pt.boost = this.boostGlow;
    this.trail.push(pt);
  }

  /** Trigger velocity-reactive emerald/cyan glow along the traveler wake. */
  triggerBoost(amount = 1): void {
    const clamped = Math.max(0, Math.min(1, amount));
    if (clamped > this.boostGlow) {
      this.boostGlow = clamped;
    }
  }

  spawnContactSparks(
    x: number,
    y: number,
    nx: number,
    ny: number,
    intensity: number,
    color: string,
  ): void {
    const count = Math.min(8, Math.max(3, Math.round(3 + intensity * 5)));
    const baseAngle = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const spd = 90 + Math.random() * 190 * (0.6 + intensity);
      this.emitParticle(
        x,
        y,
        Math.cos(baseAngle + spread) * spd,
        Math.sin(baseAngle + spread) * spd,
        0.22 + Math.random() * 0.18,
        2.5 + Math.random() * 2.5,
        color,
        'spark',
        'world',
      );
    }
    this.emitRing(x, y, 8, 28 + intensity * 24, 0.24, color, 2);
  }

  spawnShardBurst(x: number, y: number, primary: string, rim: string): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 85 + Math.random() * 170;
      this.emitParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        0.34 + Math.random() * 0.22,
        3.5 + Math.random() * 3,
        i % 2 === 0 ? primary : rim,
        'shard',
        'world',
      );
    }
    this.emitRing(x, y, 10, 62, 0.36, primary, 2.5);
  }

  spawnCrashShatter(x: number, y: number, coreColor: string, hazardRim: string): void {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const spd = 110 + Math.random() * 340;
      this.emitParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd - 40,
        0.45 + Math.random() * 0.35,
        4 + Math.random() * 5,
        i % 3 === 0 ? hazardRim : coreColor,
        'fragment',
        'world',
      );
    }
    this.emitRing(x, y, 14, 110, 0.38, hazardRim, 3.5);
    this.emitRing(x, y, 10, 74, 0.28, coreColor, 2.2);
  }

  spawnPortalBloom(x: number, y: number, outer: string, inner: string): void {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const spd = 120 + Math.random() * 260;
      this.emitParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        0.45 + Math.random() * 0.3,
        4 + Math.random() * 3.5,
        i % 2 === 0 ? inner : outer,
        'shard',
        'world',
      );
    }
    this.emitRing(x, y, 18, 165, 0.55, outer, 3.5);
  }

  /** Emit soft glowing bokeh white sparkles inside the bottom drawing pad. */
  spawnPadSparkle(padX: number, padY: number): void {
    const count = 3;
    for (let i = 0; i < count; i++) {
      const s = this.padSparkles[this.sCursor];
      this.sCursor = (this.sCursor + 1) % this.padSparkles.length;
      const angle = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 44;
      s.active = true;
      s.x = padX + Math.cos(angle) * dist;
      s.y = padY + Math.sin(angle) * dist;
      s.vx = Math.cos(angle) * (6 + Math.random() * 14);
      s.vy = Math.sin(angle) * (6 + Math.random() * 14) - 8;
      s.age = 0;
      s.maxAge = 0.45 + Math.random() * 0.42;
      s.radius = 5 + Math.random() * 7.5;
      s.alpha = 0.42 + Math.random() * 0.46;
    }
  }

  /** Emit subtle golden/cyan stardust shedding gently along the bioluminescent ribbon. */
  spawnRibbonStardust(worldX: number, worldY: number, color: string): void {
    if (this.ribbonStardust.length === 0) return;
    const sd = this.ribbonStardust[this.sdCursor];
    this.sdCursor = (this.sdCursor + 1) % this.ribbonStardust.length;
    const angle = Math.random() * Math.PI * 2;
    const offset = 2 + Math.random() * 11;
    sd.active = true;
    sd.x = worldX + Math.cos(angle) * offset;
    sd.y = worldY + Math.sin(angle) * offset;
    sd.vx = -14 + Math.cos(angle) * (8 + Math.random() * 18);
    sd.vy = Math.sin(angle) * (8 + Math.random() * 18) - 8;
    sd.age = 0;
    sd.maxAge = 0.55 + Math.random() * 0.55;
    sd.size = 1.6 + Math.random() * 2.6;
    sd.color = color;
    sd.twinklePhase = Math.random() * Math.PI * 2;
    sd.isCross = this.sdCursor % 3 === 0;
  }

  /** Spawn crisp animated score/pickup popup next to the Astral Ring in world units. */
  spawnFloatingText(
    worldX: number,
    worldY: number,
    text: string,
    color = '#FFFFFF',
  ): void {
    const f = this.floatingTexts[this.fCursor];
    this.fCursor = (this.fCursor + 1) % this.floatingTexts.length;
    f.active = true;
    f.x = worldX + 26;
    f.y = worldY - 8;
    f.vy = -76;
    f.age = 0;
    f.maxAge = 0.72;
    f.text = text;
    f.color = color;
  }

  /** Spawn screen-space celebratory confetti ribbons (CSS pixels). */
  spawnConfetti(screenX: number, screenY: number, count = 36): void {
    const clampedCount = Math.min(this.particles.length, Math.max(1, count));
    for (let i = 0; i < clampedCount; i++) {
      const a = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.1;
      const spd = 120 + Math.random() * 280;
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      this.emitParticle(
        screenX + (Math.random() - 0.5) * 32,
        screenY + (Math.random() - 0.5) * 18,
        Math.cos(a) * spd,
        Math.sin(a) * spd - 60,
        1.3 + Math.random() * 0.9,
        6.5 + Math.random() * 5,
        color,
        'confetti',
        'screen',
      );
    }
  }

  update(dt: number): void {
    if (this.boostGlow > 0) {
      this.boostGlow = Math.max(0, this.boostGlow - dt * 1.45);
    }

    const drag = Math.pow(0.92, dt * 60);
    const confettiDrag = Math.pow(0.96, dt * 60);

    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'fragment') {
        p.vy += 420 * dt;
      } else if (p.kind === 'confetti') {
        p.vy += 380 * dt;
        p.vx *= confettiDrag;
        p.vx += Math.sin(p.age * 9 + p.tilt) * 42 * dt;
        p.tilt += p.vTilt * dt;
      } else {
        p.vx *= drag;
        p.vy *= drag;
      }
      p.angle += p.vAngle * dt;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
      }
    }

    const sparkleDrag = Math.pow(0.94, dt * 60);
    for (const s of this.padSparkles) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= sparkleDrag;
      s.vy *= sparkleDrag;
    }

    for (const f of this.floatingTexts) {
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.maxAge) {
        f.active = false;
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.pow(0.95, dt * 60);
    }

    const stardustDrag = Math.pow(0.95, dt * 60);
    for (const sd of this.ribbonStardust) {
      if (!sd.active) continue;
      sd.age += dt;
      if (sd.age >= sd.maxAge) {
        sd.active = false;
        continue;
      }
      sd.x += sd.vx * dt;
      sd.y += sd.vy * dt + Math.sin(sd.age * 7 + sd.twinklePhase) * 6 * dt;
      sd.vx *= stardustDrag;
      sd.vy *= stardustDrag;
    }
  }

  private emitParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxAge: number,
    size: number,
    color: string,
    kind: Particle['kind'],
    space: Particle['space'],
  ): void {
    const p = this.particles[this.pCursor];
    this.pCursor = (this.pCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.age = 0;
    p.maxAge = maxAge;
    p.size = size;
    p.color = color;
    p.kind = kind;
    p.space = space;
    p.angle = Math.random() * Math.PI * 2;
    p.vAngle = (Math.random() - 0.5) * (kind === 'confetti' ? 8 : 10);
    p.tilt = Math.random() * Math.PI * 2;
    p.vTilt = (Math.random() - 0.5) * 14;
  }

  /** Spawn an expanding zero-GC luminous shock ring for air-catch / milestone / near-miss feedback. */
  spawnShockRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    color: string,
    lineWidth = 1.8,
    maxAge = 0.34,
  ): void {
    this.emitRing(x, y, startR, endR, maxAge, color, lineWidth);
  }

  private emitRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    maxAge: number,
    color: string,
    lineWidth: number,
  ): void {
    const r = this.rings[this.rCursor];
    this.rCursor = (this.rCursor + 1) % this.rings.length;
    r.active = true;
    r.x = x;
    r.y = y;
    r.age = 0;
    r.maxAge = maxAge;
    r.startR = startR;
    r.endR = endR;
    r.color = color;
    r.lineWidth = lineWidth;
  }
}
