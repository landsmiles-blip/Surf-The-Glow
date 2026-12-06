import {
  getDimensionPalette,
  TUNING,
  type DimensionId,
  type RealmPalette,
  type SkinId,
} from '../tuning.ts';
import type { LayoutMetrics, Rect } from '../layout/viewport.ts';
import { worldToScreen } from '../layout/viewport.ts';
import type {
  CrystalLantern,
  FireflyWisp,
  FlyingShard,
  Hazard,
  PortalState,
  ResonanceShard,
  RibbonSegment,
  TravelerState,
} from '../physics/types.ts';
import type { ParticlePool } from './particles.ts';

export interface PadInkSample {
  x: number;
  y: number;
  age: number;
}

export interface RenderState {
  levelNumber: number;
  dimensionId: DimensionId;
  isBonusRift: boolean;
  levelLengthM: number;
  equippedSkin: SkinId;
  realm?: RealmPalette;
  phase: 'ready' | 'playing' | 'warping' | 'dying' | 'dead' | 'complete';
  simTimeS: number;
  alpha: number; // Render interpolation alpha in [0, 1]
  cameraX: number;
  cameraY: number;
  shakeX: number;
  shakeY: number;
  traveler: TravelerState;
  segments: readonly RibbonSegment[];
  hazards: readonly Hazard[];
  shards: readonly ResonanceShard[];
  flyingShards?: readonly FlyingShard[];
  lanterns?: readonly CrystalLantern[];
  wisps?: readonly FireflyWisp[];
  pickupHaloPulse?: number;
  flowActiveS?: number;
  flowCharge?: number;
  portal: PortalState;
  particles: ParticlePool;
  padInk: readonly PadInkSample[];
  pbDistanceM: number;
  currentDistanceM: number;
  shardsCollected: number;
  totalShards: number;
  /** Mandatory playfield cursor echo (C2.5) */
  cursorEcho: { worldX: number; worldY: number; padX: number; padY: number; drawing: boolean } | null;
  /** Remaining ink fraction (0..1) for the active discrete calligraphic swoop */
  strokeInkRemaining: number;
  retryArmed: boolean;
  newRecord: boolean;
  /** Live Draw-The-Line airtime streak beside the traveler (D017) */
  airStreak: number;
}

type StageLayout = LayoutMetrics & { stage?: Rect };

interface SkyStar {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  twinkleRate: number;
  isFourPoint: boolean;
  tint: '#FFFFFF' | '#FFE7A3' | '#8BE4FF';
}

interface CloudWispInstance {
  x: number;
  yFrac: number;
  scale: number;
  speed: number;
  alpha: number;
  spriteIdx: number;
}

interface ChaikinPt {
  x: number;
  y: number;
  age: number;
}

interface SpinePoint {
  x: number;
  y: number;
  wx: number;
  halfW: number;
  glowHalfW: number;
  mistHalfW: number;
  arc: number;
  age: number;
  fade: number;
  flash: number;
}

interface BootSprites {
  bokehOrb: HTMLCanvasElement;
  goldBokehOrb: HTMLCanvasElement;
  cloudDeck: HTMLCanvasElement;
  peaks: HTMLCanvasElement;
  wisps: HTMLCanvasElement[];
}

function hexToRgbTuple(hex: string): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) return '255, 245, 209';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '255, 245, 209';
  return `${r}, ${g}, ${b}`;
}

function createOffscreenCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = hexA.startsWith('#') ? hexA.slice(1) : hexA;
  const b = hexB.startsWith('#') ? hexB.slice(1) : hexB;
  if (a.length !== 6 || b.length !== 6) return hexA;
  const ar = parseInt(a.slice(0, 2), 16);
  const ag = parseInt(a.slice(2, 4), 16);
  const ab = parseInt(a.slice(4, 6), 16);
  const br = parseInt(b.slice(0, 2), 16);
  const bg = parseInt(b.slice(2, 4), 16);
  const bb = parseInt(b.slice(4, 6), 16);
  const r = Math.round(ar + (br - ar) * c);
  const g = Math.round(ag + (bg - ag) * c);
  const bl = Math.round(ab + (bb - ab) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function drawSoftGaussianPuff(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rgbTop: string,
  rgbEdge: string,
  peakAlpha: number,
): void {
  const grad = ctx.createRadialGradient(x, y - r * 0.12, r * 0.05, x, y, r);
  grad.addColorStop(0, `rgba(${rgbTop}, ${peakAlpha.toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(${rgbTop}, ${(peakAlpha * 0.68).toFixed(3)})`);
  grad.addColorStop(0.78, `rgba(${rgbEdge}, ${(peakAlpha * 0.24).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${rgbEdge}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export class RiftlineRenderer {
  private readonly stars: SkyStar[] = [];
  private readonly wisps: CloudWispInstance[] = [];
  private sprites: BootSprites | null = null;
  private cachedSpriteRealmKey = '';

  // Reusable zero-GC scratch buffers for Chaikin relaxation, Catmull-Rom spine, and ribbon geometry
  private readonly strokeOrder: number[] = [];
  private readonly strokeBuckets = new Map<number, RibbonSegment[]>();
  private readonly strokeArrayPool: RibbonSegment[][] = [];
  private readonly chaikinBufA: ChaikinPt[] = [];
  private readonly chaikinBufB: ChaikinPt[] = [];
  private readonly spineBuf: SpinePoint[] = [];
  private readonly leftXBuf: number[] = [];
  private readonly leftYBuf: number[] = [];
  private readonly rightXBuf: number[] = [];
  private readonly rightYBuf: number[] = [];
  private readonly glowLeftXBuf: number[] = [];
  private readonly glowLeftYBuf: number[] = [];
  private readonly glowRightXBuf: number[] = [];
  private readonly glowRightYBuf: number[] = [];
  private readonly mistLeftXBuf: number[] = [];
  private readonly mistLeftYBuf: number[] = [];
  private readonly mistRightXBuf: number[] = [];
  private readonly mistRightYBuf: number[] = [];
  private readonly tanXBuf: number[] = [];
  private readonly tanYBuf: number[] = [];
  private readonly rgbCache = new Map<string, string>();
  private lastSparkledSegId = 0;
  private lastStardustSimTime = -1;
  private stardustCooldownS = 0;

  constructor() {
    let seed = 42069;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const starTints: readonly SkyStar['tint'][] = ['#FFFFFF', '#FFE7A3', '#8BE4FF'];
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: rand() * 1600,
        y: (0.03 + rand() * 0.78) * TUNING.WORLD_HEIGHT,
        size: 1.1 + rand() * 2.5,
        speed: 0.035 + rand() * 0.14,
        phase: rand() * Math.PI * 2,
        twinkleRate: 1.2 + rand() * 2.4,
        isFourPoint: i % 4 === 0,
        tint: starTints[i % 5 === 0 ? 1 : i % 5 === 2 ? 2 : 0],
      });
    }

    for (let i = 0; i < 6; i++) {
      this.wisps.push({
        x: (i * 290 + rand() * 110) % 1600,
        yFrac: 0.15 + (i % 3) * 0.21 + rand() * 0.06,
        scale: 0.85 + rand() * 0.55,
        speed: 0.055 + rand() * 0.075,
        alpha: 0.14 + rand() * 0.08, // Subtle velvety cosmic nebula wisps (<= 0.22)
        spriteIdx: i % 3,
      });
    }

    this.sprites = this.ensureRealmSprites(getDimensionPalette(1));
  }

  private getRgbTuple(hex: string): string {
    let cached = this.rgbCache.get(hex);
    if (!cached) {
      cached = hexToRgbTuple(hex);
      this.rgbCache.set(hex, cached);
    }
    return cached;
  }

  private ensureRealmSprites(palette: RealmPalette): BootSprites | null {
    const key = `${palette.levelId}_${palette.dimensionId}_${palette.bgTop}_${palette.cloudTint}`;
    if (this.sprites && this.cachedSpriteRealmKey === key) {
      return this.sprites;
    }

    const bokehOrb = this.sprites?.bokehOrb ?? createOffscreenCanvas(64, 64);
    const goldBokehOrb = this.sprites?.goldBokehOrb ?? createOffscreenCanvas(64, 64);
    const cloudDeck = this.sprites?.cloudDeck ?? createOffscreenCanvas(640, 240);
    const peaks = this.sprites?.peaks ?? createOffscreenCanvas(640, 340);
    const wisps = this.sprites?.wisps ?? [
      createOffscreenCanvas(320, 120)!,
      createOffscreenCanvas(320, 120)!,
      createOffscreenCanvas(320, 120)!,
    ];

    if (!bokehOrb || !goldBokehOrb || !cloudDeck || !peaks || wisps.some((w) => !w)) {
      return null;
    }

    if (!this.sprites) {
      const bctx = bokehOrb.getContext('2d')!;
      const g = bctx.createRadialGradient(32, 32, 1, 32, 32, 30);
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.28, 'rgba(255, 255, 255, 0.85)');
      g.addColorStop(0.58, 'rgba(155, 232, 255, 0.34)');
      g.addColorStop(0.85, 'rgba(82, 216, 255, 0.08)');
      g.addColorStop(1, 'rgba(82, 216, 255, 0)');
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, 64, 64);

      const gctx = goldBokehOrb.getContext('2d')!;
      const gg = gctx.createRadialGradient(32, 32, 1, 32, 32, 30);
      gg.addColorStop(0, 'rgba(255, 250, 224, 1)');
      gg.addColorStop(0.3, 'rgba(255, 228, 138, 0.78)');
      gg.addColorStop(0.62, 'rgba(255, 214, 112, 0.28)');
      gg.addColorStop(1, 'rgba(255, 214, 112, 0)');
      gctx.fillStyle = gg;
      gctx.fillRect(0, 0, 64, 64);
    }

    let s = 918273 + palette.levelId * 7919;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0xffffffff;
    };

    const cctx = cloudDeck.getContext('2d')!;
    cctx.clearRect(0, 0, 640, 240);
    const botRgb = this.getRgbTuple(palette.bgBottom);
    const cloudRgb = this.getRgbTuple(palette.cloudTint);
    for (let i = 0; i < 36; i++) {
      const cx = rnd() * 640;
      const crest =
        Math.sin((cx / 640) * Math.PI * 2) * 18 + Math.cos((cx / 640) * Math.PI * 4) * 12;
      const cy = 96 + crest + rnd() * 94;
      const r = 36 + rnd() * 54;
      const alpha = 0.28 + rnd() * 0.24;
      drawSoftGaussianPuff(cctx, cx, cy, r, '245, 250, 255', botRgb, alpha);
      if (cx - r < 0) drawSoftGaussianPuff(cctx, cx + 640, cy, r, '245, 250, 255', botRgb, alpha);
      if (cx + r > 640) drawSoftGaussianPuff(cctx, cx - 640, cy, r, '245, 250, 255', botRgb, alpha);
    }
    for (let i = 0; i < 34; i++) {
      const cx = rnd() * 640;
      const cy = 122 + rnd() * 82;
      const r = 24 + rnd() * 40;
      const alpha = 0.48 + rnd() * 0.32;
      drawSoftGaussianPuff(cctx, cx, cy, r, '255, 255, 255', cloudRgb, alpha);
      if (cx - r < 0) drawSoftGaussianPuff(cctx, cx + 640, cy, r, '255, 255, 255', cloudRgb, alpha);
      if (cx + r > 640) drawSoftGaussianPuff(cctx, cx - 640, cy, r, '255, 255, 255', cloudRgb, alpha);
    }
    const mistFloor = cctx.createLinearGradient(0, 152, 0, 240);
    mistFloor.addColorStop(0, 'rgba(255, 255, 255, 0)');
    mistFloor.addColorStop(1, 'rgba(255, 255, 255, 0.72)');
    cctx.fillStyle = mistFloor;
    cctx.fillRect(0, 152, 640, 88);

    const wispSpecs: Array<Array<[number, number, number]>> = [
      [[82, 64, 34], [132, 52, 42], [184, 58, 36], [232, 68, 28], [156, 66, 38]],
      [[76, 66, 30], [124, 54, 38], [174, 48, 42], [222, 60, 32], [148, 68, 34]],
      [[72, 64, 28], [116, 58, 34], [164, 50, 38], [212, 56, 34], [248, 66, 24]],
    ];
    wisps.forEach((canvas, idx) => {
      const wctx = canvas.getContext('2d')!;
      wctx.clearRect(0, 0, 320, 120);
      const puffs = wispSpecs[idx];
      for (const [px, py, pr] of puffs) {
        drawSoftGaussianPuff(wctx, px, py + 6, pr * 1.15, cloudRgb, botRgb, 0.34);
      }
      for (const [px, py, pr] of puffs) {
        drawSoftGaussianPuff(wctx, px, py - 2, pr, '255, 255, 255', cloudRgb, 0.28);
      }
    });

    const pctx = peaks.getContext('2d')!;
    pctx.clearRect(0, 0, 640, 340);
    this.bakeDimensionLandmarks(pctx, 640, 340, palette);

    this.cachedSpriteRealmKey = key;
    this.sprites = { bokehOrb, goldBokehOrb, cloudDeck, peaks, wisps };
    return this.sprites;
  }

  private bakeDimensionLandmarks(
    pctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    palette: RealmPalette,
  ): void {
    const grad = pctx.createLinearGradient(0, 34, 0, h);
    grad.addColorStop(0, palette.peakTop);
    grad.addColorStop(0.75, palette.peakBot);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    const rimRgb = this.getRgbTuple(palette.ribbonGlow);

    if (palette.dimensionId === 2) {
      // D2 Velvet Prism: Angular crystalline prism spires
      const spires: Array<[number, number, number]> = [
        [95, 76, 86],
        [255, 48, 108],
        [430, 88, 78],
        [565, 58, 96],
      ];
      for (const [cx, tipY, hw] of spires) {
        for (const offset of [0, -w, w]) {
          const x = cx + offset;
          pctx.save();
          pctx.globalAlpha = 0.68;
          pctx.fillStyle = grad;
          pctx.beginPath();
          pctx.moveTo(x - hw, h);
          pctx.lineTo(x - hw * 0.42, tipY + 62);
          pctx.lineTo(x, tipY);
          pctx.lineTo(x + hw * 0.48, tipY + 74);
          pctx.lineTo(x + hw, h);
          pctx.closePath();
          pctx.fill();

          pctx.globalAlpha = 0.2;
          pctx.fillStyle = `rgba(${rimRgb}, 0.25)`;
          pctx.beginPath();
          pctx.moveTo(x, tipY);
          pctx.lineTo(x + hw * 0.48, tipY + 74);
          pctx.lineTo(x + hw * 0.1, h);
          pctx.lineTo(x, tipY);
          pctx.closePath();
          pctx.fill();
          pctx.restore();
        }
      }
      return;
    }

    if (palette.dimensionId === 3) {
      // D3 Umbral Spire: jagged cavern stalagmites
      const spires: Array<[number, number, number]> = [
        [75, 118, 42],
        [185, 62, 54],
        [330, 96, 48],
        [475, 52, 58],
        [585, 110, 40],
      ];
      for (const [cx, tipY, hw] of spires) {
        for (const offset of [0, -w, w]) {
          const x = cx + offset;
          pctx.save();
          pctx.globalAlpha = 0.72;
          pctx.fillStyle = grad;
          pctx.beginPath();
          pctx.moveTo(x - hw, h);
          pctx.lineTo(x - hw * 0.45, h - (h - tipY) * 0.56);
          pctx.lineTo(x, tipY);
          pctx.lineTo(x + hw * 0.45, h - (h - tipY) * 0.56);
          pctx.lineTo(x + hw, h);
          pctx.closePath();
          pctx.fill();

          pctx.globalAlpha = 0.18;
          pctx.strokeStyle = palette.ribbonGlow;
          pctx.lineWidth = 1.5;
          pctx.beginPath();
          pctx.moveTo(x, tipY + 8);
          pctx.lineTo(x, h - 30);
          pctx.stroke();
          pctx.restore();
        }
      }
      return;
    }

    if (palette.dimensionId === 4) {
      // D4 Solar Drift: Eclipsed solar corona silhouette behind volcanic ridges
      pctx.save();
      const sunX = 320;
      const sunY = 178;
      const sunR = 112;
      const coronaGrad = pctx.createRadialGradient(sunX, sunY, sunR * 0.65, sunX, sunY, sunR * 1.65);
      coronaGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      coronaGrad.addColorStop(0.42, `rgba(${rimRgb}, 0.24)`);
      coronaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      pctx.fillStyle = coronaGrad;
      pctx.beginPath();
      pctx.arc(sunX, sunY, sunR * 1.65, 0, Math.PI * 2);
      pctx.fill();

      pctx.globalAlpha = 0.55;
      pctx.fillStyle = palette.bgTop;
      pctx.beginPath();
      pctx.arc(sunX, sunY, sunR * 0.85, 0, Math.PI * 2);
      pctx.fill();
      pctx.restore();
    }

    if (palette.dimensionId === 5) {
      // D5 Astral Crown: tall observatory monolith silhouettes + sacred orbital ring
      pctx.save();
      pctx.globalAlpha = 0.22;
      pctx.strokeStyle = palette.ribbonGlow;
      pctx.lineWidth = 1.5;
      pctx.beginPath();
      pctx.arc(320, 175, 118, 0, Math.PI * 2);
      pctx.stroke();
      pctx.beginPath();
      pctx.arc(320, 175, 86, 0, Math.PI * 2);
      pctx.stroke();
      pctx.restore();
    }

    // D1 Aether Mist (and horizon ridge base for D4/D5): smooth rounded mountain ridges
    const peaks: Array<[number, number, number, number, number, number]> = [
      [0, 340, 140, 62 + (palette.levelId % 3) * 8, 305, 340],
      [200, 340, 360, 40 + (palette.levelId % 4) * 6, 530, 340],
      [425, 340, 570, 82 + (palette.levelId % 2) * 10, 640, 250],
    ];
    for (const [x0, y0, px, py, x1, y1] of peaks) {
      for (const offset of [0, -w, w]) {
        const ax = x0 + offset;
        const tipX = px + offset;
        const bx = x1 + offset;
        const shoulderL = ax + (tipX - ax) * 0.72;
        const shoulderLY = y0 + (py - y0) * 0.78;
        const shoulderR = tipX + (bx - tipX) * 0.28;
        const shoulderRY = py + (y1 - py) * 0.22;

        pctx.save();
        pctx.globalAlpha = 0.62;
        pctx.fillStyle = grad;
        pctx.beginPath();
        pctx.moveTo(ax, y0);
        pctx.quadraticCurveTo(ax + (tipX - ax) * 0.45, y0 - (y0 - py) * 0.35, shoulderL, shoulderLY);
        pctx.quadraticCurveTo(tipX, py, shoulderR, shoulderRY);
        pctx.quadraticCurveTo(tipX + (bx - tipX) * 0.65, y1 - (y1 - py) * 0.32, bx, y1);
        pctx.lineTo(bx, h);
        pctx.lineTo(ax, h);
        pctx.closePath();
        pctx.fill();
        pctx.restore();
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const palette = state.realm ?? getDimensionPalette(state.levelNumber, state.isBonusRift);
    this.ensureRealmSprites(palette);
    const { viewportW, viewportH, playfield, worldScale } = layout;
    const stageRect = this.getStageRect(layout);

    // 1. Ambient Outer Backdrop & Atmospheric Desktop Pillarboxes
    this.drawAmbientBackdrop(ctx, viewportW, viewportH, stageRect, state, palette);

    // 2. Clipped Playfield (constant 720u x 1000u visible world)
    ctx.save();
    ctx.beginPath();
    ctx.rect(playfield.x, playfield.y, playfield.w, playfield.h);
    ctx.clip();

    this.drawSkyAndParallax(ctx, layout, state, palette);

    // Camera shake inside playfield world space
    ctx.save();
    ctx.translate(state.shakeX * worldScale, state.shakeY * worldScale);

    this.drawMilestoneLines(ctx, layout, state);

    if (state.levelNumber === 1 && !state.isBonusRift && state.currentDistanceM < TUNING.ONBOARDING_SAFE_M) {
      this.drawOnboardingWorldHint(ctx, layout, state);
    }

    this.drawPlayfieldBounds(ctx, layout, state.cameraY, palette.ribbonGlow);
    this.drawPortal(ctx, layout, state, palette);
    this.drawShards(ctx, layout, state, palette);
    this.drawFlyingShards(ctx, layout, state);
    this.drawLanterns(ctx, layout, state, palette);

    // Calligraphic Tapered Light Ribbon (raw physics segments rendered via Chaikin + Catmull-Rom + crisp dark drop-shadow)
    this.drawRibbons(ctx, layout, state, palette);

    // Compact floating high-contrast hazards
    this.drawHazards(ctx, layout, state, palette);

    // Velocity-reactive wake + Hollow Luminous Astral Ring + Rescued Firefly Wisps
    if (state.phase !== 'dead') {
      this.drawTravelerTrail(ctx, layout, state, palette);
      this.drawWisps(ctx, layout, state);
      this.drawTraveler(ctx, layout, state, palette);
    }

    // World-space particles, shock rings, and crisp +1 score popups
    this.drawParticles(ctx, layout, state);
    this.drawFloatingTexts(ctx, layout, state);

    // Mandatory playfield cursor echo (C2.5)
    if (state.cursorEcho && (state.phase === 'playing' || state.phase === 'ready')) {
      this.drawCursorEcho(ctx, layout, state, palette);
    }

    ctx.restore(); // end camera shake

    // Right-edge dynamic scaling warning chevrons + top-edge off-screen sky altitude chevron
    this.drawTelegraphs(ctx, layout, state, palette);
    this.drawOffscreenSkyChevron(ctx, layout, state, palette);
    if ((state.flowActiveS ?? 0) > 0 && state.phase === 'playing') {
      this.drawFlowSpeedlines(ctx, layout, state);
    }

    // Ready state atmospheric Dimension Title floating cleanly in upper open sky
    if (state.phase === 'ready') {
      this.drawReadySkyTitle(ctx, layout, state, palette);
    }

    // Portal warp luminous bloom
    if (state.phase === 'warping' && state.portal.warpProgress > 0) {
      const p = state.portal.warpProgress;
      ctx.fillStyle = `rgba(245, 252, 255, ${(Math.sin(p * Math.PI) * 0.78).toFixed(3)})`;
      ctx.fillRect(playfield.x, playfield.y, playfield.w, playfield.h);
    }

    // Bottom-Horizon Progress Bar (0m - 600m + Location Teardrop Pin + Golden PB Crown)
    this.drawProgressBar(ctx, layout, state, palette);

    ctx.restore(); // end playfield clip

    // Subtle luminous playfield frame sides (bottom edge has dimensional horizon strip)
    ctx.save();
    ctx.strokeStyle = palette.ribbonGlow;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(playfield.x + 0.75, playfield.y + 0.75, playfield.w - 1.5, playfield.h - 1.5);
    ctx.restore();

    // 3. Full-Width Bottom Pad + Bold Dimensional Horizon Bar
    this.drawPad(ctx, layout, stageRect, state, palette);

    // 4. Screen-space celebratory confetti (rendered above stage on fail/complete)
    this.drawScreenConfetti(ctx, stageRect, state);
  }

  private getStageRect(layout: LayoutMetrics): Rect {
    const maybe = (layout as StageLayout).stage;
    if (maybe) return maybe;
    const minX = Math.min(layout.playfield.x, layout.padSlot.x);
    const minY = Math.min(layout.playfield.y, layout.padSlot.y);
    const maxX = Math.max(
      layout.playfield.x + layout.playfield.w,
      layout.padSlot.x + layout.padSlot.w,
    );
    const maxY = Math.max(
      layout.playfield.y + layout.playfield.h,
      layout.padSlot.y + layout.padSlot.h,
    );
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  private drawAmbientBackdrop(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    stageRect: Rect,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const outerGrad = ctx.createLinearGradient(0, 0, 0, viewportH);
    outerGrad.addColorStop(0, palette.ambientOuter);
    outerGrad.addColorStop(0.5, palette.peakTop);
    outerGrad.addColorStop(1, palette.bgTop);
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, viewportW, viewportH);

    // Twinkling stars in outer desktop pillarboxes
    if (viewportW > stageRect.w + 24) {
      this.drawStarSet(
        ctx,
        { x: 0, y: 0, w: viewportW, h: viewportH * 0.82 },
        state.cameraX * 0.35,
        state.simTimeS,
        0.58,
      );

      // Subtle deep-silhouette astral peaks & dark nebula mist in desktop pillarboxes
      if (this.sprites) {
        const peakSprite = this.sprites.peaks;
        const deckSprite = this.sprites.cloudDeck;
        ctx.save();
        ctx.globalAlpha = 0.24;
        const tileW = peakSprite.width;
        const peakY = stageRect.y + stageRect.h * 0.72 - peakSprite.height * 0.85;
        const shift = ((state.cameraX * 0.04) % tileW + tileW) % tileW;
        for (let sx = -shift; sx < viewportW; sx += tileW) {
          ctx.drawImage(peakSprite, sx, peakY);
        }
        ctx.globalAlpha = 0.14;
        const deckY = stageRect.y + stageRect.h * 0.72 - deckSprite.height * 0.75;
        const dShift = ((state.cameraX * 0.08) % deckSprite.width + deckSprite.width) % deckSprite.width;
        for (let sx = -dShift; sx < viewportW; sx += deckSprite.width) {
          ctx.drawImage(deckSprite, sx, deckY);
        }
        ctx.restore();
      }

      // Subtle vertical stage rim lines separating active arcade cabinet from pillarboxes
      const edgeGrad = ctx.createLinearGradient(0, stageRect.y, 0, stageRect.y + stageRect.h);
      edgeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
      edgeGrad.addColorStop(0.68, palette.ribbonGlow);
      edgeGrad.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
      ctx.save();
      ctx.strokeStyle = edgeGrad;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(stageRect.x - 1, stageRect.y, stageRect.w + 2, stageRect.h);
      ctx.restore();
    }
  }

  private drawSkyAndParallax(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const { playfield, worldScale } = layout;
    const stratFrac = smoothstep(-state.cameraY / 680);

    // 1. D018 Clean 2-Color Vertical Sky Gradient (L = 0.10-0.24) transitioning smoothly to Starry Stratosphere
    const skyGrad = ctx.createLinearGradient(
      playfield.x,
      playfield.y,
      playfield.x,
      playfield.y + playfield.h,
    );
    skyGrad.addColorStop(0, lerpHexColor(palette.bgTop, '#040814', stratFrac * 0.94));
    skyGrad.addColorStop(1, lerpHexColor(palette.bgBottom, '#0D1934', stratFrac * 0.88));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(playfield.x, playfield.y, playfield.w, playfield.h);

    // 2. Crisp celestial starfield: subtle shimmer at low altitude, vivid starry cosmos in stratosphere
    const starAlpha = 0.18 + 0.80 * stratFrac;
    this.drawStarSet(ctx, playfield, state.cameraX, state.simTimeS, starAlpha, state.cameraY);

    // 3. Soft white horizon clouds & subtle drifting wisps (receding below in stratosphere; zero muddy peaks)
    if (this.sprites) {
      const horizonDrop = -state.cameraY * 0.42 * worldScale;
      this.drawDimensionLandmarks(
        ctx,
        playfield,
        state.cameraX,
        horizonDrop,
        worldScale,
        stratFrac,
        palette,
      );
      const wisps = this.sprites.wisps;
      const wrapSpan = playfield.w + 340 * worldScale;
      ctx.save();
      for (const w of this.wisps) {
        const sprite = wisps[w.spriteIdx];
        const sw = sprite.width * w.scale * worldScale * 0.82;
        const sh = sprite.height * w.scale * worldScale * 0.82;
        const rawX =
          ((w.x * worldScale - state.cameraX * w.speed * worldScale) % wrapSpan + wrapSpan) %
          wrapSpan;
        const sx = playfield.x + rawX - 180 * worldScale;
        const sy = playfield.y + playfield.h * w.yFrac + horizonDrop * 0.55;
        ctx.globalAlpha = Math.min(0.22, w.alpha * 1.1) * (1 - stratFrac * 0.55);
        ctx.drawImage(sprite, sx, sy, sw, sh);
      }

      // Lush soft white cumulus cloud bank along the bottom horizon
      const deck = this.sprites.cloudDeck;
      const deckScale = Math.max(0.55, playfield.w / 400);
      const deckW = deck.width * deckScale;
      const deckH = deck.height * deckScale;
      const deckY = playfield.y + playfield.h - deckH * 0.82 + horizonDrop;
      const deckShift = ((state.cameraX * 0.13 * worldScale) % deckW + deckW) % deckW;
      ctx.globalAlpha = 0.84 * (1 - stratFrac * 0.45);
      for (let sx = playfield.x - deckShift; sx < playfield.x + playfield.w; sx += deckW) {
        ctx.drawImage(deck, sx, deckY, deckW, deckH);
      }
      ctx.restore();
    }
  }

  /**
   * Subtle parallax environmental landmarks giving each Dimension (D1–D5) distinct visual identity (D019).
   */
  private drawDimensionLandmarks(
    ctx: CanvasRenderingContext2D,
    bounds: Rect,
    cameraX: number,
    horizonDrop: number,
    worldScale: number,
    stratFrac: number,
    palette: RealmPalette,
  ): void {
    const baseAlpha = Math.max(0.02, 0.26 * (1 - stratFrac * 0.78));
    const groundY = bounds.y + bounds.h + horizonDrop * 0.85;
    if (groundY < bounds.y - 40) return;

    ctx.save();
    const dim = palette.dimensionId;
    if (dim === 1) {
      // Floating sunlit sky-islands & gentle distant cloud-lanterns
      const span = 520 * worldScale;
      const shift = ((cameraX * 0.07 * worldScale) % span + span) % span;
      for (let x = bounds.x - shift - span; x < bounds.x + bounds.w + span; x += span * 0.5) {
        const idx = Math.round((x + shift) / (span * 0.5));
        const iy = bounds.y + bounds.h * (0.48 + ((idx * 17) % 5) * 0.055) + horizonDrop * 0.6;
        const iw = (48 + ((idx * 13) % 3) * 16) * worldScale;
        ctx.globalAlpha = baseAlpha * 0.85;
        ctx.fillStyle = palette.cloudTint;
        ctx.beginPath();
        ctx.ellipse(x, iy, iw * 0.5, iw * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.peakBot;
        ctx.beginPath();
        ctx.moveTo(x - iw * 0.36, iy + 2);
        ctx.lineTo(x + iw * 0.36, iy + 2);
        ctx.lineTo(x, iy + iw * 0.28);
        ctx.closePath();
        ctx.fill();
      }
    } else if (dim === 2) {
      // Distant pastel amethyst spires & temple arches
      const span = 220 * worldScale;
      const shift = ((cameraX * 0.065 * worldScale) % span + span) % span;
      ctx.fillStyle = palette.peakTop;
      for (let k = -1; k * span - shift < bounds.w + span; k++) {
        const bx = bounds.x + k * span - shift;
        const h1 = (110 + ((k * 31) & 63)) * worldScale;
        const w1 = 36 * worldScale;
        ctx.globalAlpha = baseAlpha * 0.95;
        ctx.beginPath();
        ctx.moveTo(bx, groundY);
        ctx.lineTo(bx + w1 * 0.5, groundY - h1);
        ctx.lineTo(bx + w1, groundY);
        ctx.closePath();
        ctx.fill();
      }
    } else if (dim === 3) {
      // Crisp twilight minimalist cityscape skyline + tiny warm window lights
      const step = 46 * worldScale;
      const shift = ((cameraX * 0.08 * worldScale) % (step * 10) + step * 10) % (step * 10);
      for (let k = -2; k < 24; k++) {
        const sx = bounds.x + k * step - shift;
        if (sx > bounds.x + bounds.w + step || sx + step < bounds.x - step) continue;
        const seed = Math.abs((k + 99) * 2654435761) >>> 0;
        const bh = (85 + (seed % 145)) * worldScale;
        const bw = step * 0.84;
        ctx.globalAlpha = baseAlpha * 1.05;
        ctx.fillStyle = palette.peakTop;
        ctx.fillRect(sx, groundY - bh, bw, bh + 40);
        // Subtle warm/cyan penthouse beacon dots
        if (seed % 3 !== 0) {
          ctx.fillStyle = seed % 2 === 0 ? '#FFE699' : palette.hazardAccent;
          ctx.globalAlpha = baseAlpha * 1.45;
          for (let row = 0; row < 3; row++) {
            ctx.fillRect(sx + bw * 0.25, groundY - bh + (12 + row * 16) * worldScale, 3 * worldScale, 3 * worldScale);
            ctx.fillRect(sx + bw * 0.62, groundY - bh + (12 + row * 16) * worldScale, 3 * worldScale, 3 * worldScale);
          }
        }
      }
    } else if (dim === 4) {
      // Layered dusk canyon mountain ridges
      const step = 140 * worldScale;
      const shift = ((cameraX * 0.06 * worldScale) % (step * 6) + step * 6) % (step * 6);
      ctx.globalAlpha = baseAlpha * 1.05;
      ctx.fillStyle = palette.peakTop;
      ctx.beginPath();
      ctx.moveTo(bounds.x - 20, groundY + 40);
      for (let k = -1; k <= 10; k++) {
        const px = bounds.x + k * step - shift;
        const ph = (115 + ((Math.abs(k * 53) + palette.levelId * 19) % 110)) * worldScale;
        ctx.lineTo(px, groundY - ph);
        ctx.lineTo(px + step * 0.55, groundY - ph * 0.42);
      }
      ctx.lineTo(bounds.x + bounds.w + 40, groundY + 40);
      ctx.closePath();
      ctx.fill();
    } else {
      // D5: Distant celestial monolith ring arches & vertical horizon light beams
      const span = 280 * worldScale;
      const shift = ((cameraX * 0.075 * worldScale) % span + span) % span;
      for (let k = -1; k * span - shift < bounds.w + span; k++) {
        const cx = bounds.x + k * span - shift + span * 0.5;
        ctx.globalAlpha = baseAlpha * 0.85;
        ctx.strokeStyle = palette.hazardRim;
        ctx.lineWidth = Math.max(1.5, 2.5 * worldScale);
        ctx.beginPath();
        ctx.arc(cx, groundY - 68 * worldScale, 58 * worldScale, Math.PI, Math.PI * 2);
        ctx.stroke();

        const beamGrad = ctx.createLinearGradient(cx, groundY - 220 * worldScale, cx, groundY);
        beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        beamGrad.addColorStop(1, palette.hazardAccent);
        ctx.fillStyle = beamGrad;
        ctx.globalAlpha = baseAlpha * 0.5;
        ctx.fillRect(cx - 4 * worldScale, groundY - 210 * worldScale, 8 * worldScale, 210 * worldScale);
      }
    }
    ctx.restore();
  }

  private drawStarSet(
    ctx: CanvasRenderingContext2D,
    bounds: Rect,
    cameraX: number,
    simTimeS: number,
    alphaScale: number,
    cameraY = 0,
  ): void {
    ctx.save();
    for (const st of this.stars) {
      const wx = ((st.x - cameraX * st.speed) % 1600 + 1600) % 1600;
      const sx = bounds.x + (wx / 1600) * bounds.w;
      const wy = ((st.y - cameraY * st.speed * 0.55) % TUNING.WORLD_HEIGHT + TUNING.WORLD_HEIGHT) % TUNING.WORLD_HEIGHT;
      const sy = bounds.y + (wy / TUNING.WORLD_HEIGHT) * bounds.h;
      const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(simTimeS * st.twinkleRate + st.phase));
      ctx.globalAlpha = twinkle * alphaScale;
      ctx.fillStyle = st.tint;
      if (st.isFourPoint) {
        const r = st.size * (1.28 + twinkle * 0.72);
        const c = r * 0.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.quadraticCurveTo(sx + c, sy - c, sx + r, sy);
        ctx.quadraticCurveTo(sx + c, sy + c, sx, sy + r);
        ctx.quadraticCurveTo(sx - c, sy + c, sx - r, sy);
        ctx.quadraticCurveTo(sx - c, sy - c, sx, sy - r);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, st.size * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawMilestoneLines(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    // D017.5: Vertical 100m dashed bars removed for uncluttered sky flow (horizon bar shows distance cleanly)
    void ctx;
    void layout;
    void state;
  }

  private drawPlayfieldBounds(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    cameraY: number,
    glow: string,
  ): void {
    // D016/D017 Open-Sky: no top ceiling barrier line; retain subtle lower horizon safety line only
    const botY = layout.playfield.y + (TUNING.PLAYFIELD_FLOOR_Y - cameraY) * layout.worldScale;
    ctx.save();
    ctx.strokeStyle = glow;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(layout.playfield.x, botY);
    ctx.lineTo(layout.playfield.x + layout.playfield.w, botY);
    ctx.stroke();
    ctx.restore();
  }

  private drawOnboardingWorldHint(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const baseWX = Math.max(220, state.traveler.x + 110);
    if (baseWX > 1420) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    const p1 = worldToScreen(baseWX, 620, state.cameraX, layout, state.cameraY);
    const p2 = worldToScreen(baseWX + 240, 500, state.cameraX, layout, state.cameraY);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  }

  private ensureChaikinPt(buf: ChaikinPt[], idx: number): ChaikinPt {
    let pt = buf[idx];
    if (!pt) {
      pt = { x: 0, y: 0, age: 0 };
      buf[idx] = pt;
    }
    return pt;
  }

  private ensureSpinePt(buf: SpinePoint[], idx: number): SpinePoint {
    let pt = buf[idx];
    if (!pt) {
      pt = {
        x: 0,
        y: 0,
        wx: 0,
        halfW: 1,
        glowHalfW: 1,
        mistHalfW: 2,
        arc: 0,
        age: 0,
        fade: 1,
        flash: 1,
      };
      buf[idx] = pt;
    }
    return pt;
  }

  /**
   * Single open-curve Chaikin corner-cutting relaxation pass with pinned endpoints.
   * Turns jagged player hand bends into fluid Image-2 S-curves (render-only).
   */
  private chaikinRelaxPass(
    src: readonly ChaikinPt[],
    srcLen: number,
    dst: ChaikinPt[],
  ): number {
    if (srcLen < 3) {
      for (let i = 0; i < srcLen; i++) {
        const d = this.ensureChaikinPt(dst, i);
        d.x = src[i].x;
        d.y = src[i].y;
        d.age = src[i].age;
      }
      return srcLen;
    }

    let out = 0;
    // Pin start endpoint
    {
      const d = this.ensureChaikinPt(dst, out++);
      d.x = src[0].x;
      d.y = src[0].y;
      d.age = src[0].age;
    }
    // First leg: 0.25*P0 + 0.75*P1
    {
      const d = this.ensureChaikinPt(dst, out++);
      d.x = src[0].x * 0.25 + src[1].x * 0.75;
      d.y = src[0].y * 0.25 + src[1].y * 0.75;
      d.age = src[0].age * 0.25 + src[1].age * 0.75;
    }
    // Interior edges: Q_i (0.75/0.25) and R_i (0.25/0.75)
    for (let i = 1; i < srcLen - 2; i++) {
      const a = src[i];
      const b = src[i + 1];
      const q = this.ensureChaikinPt(dst, out++);
      q.x = a.x * 0.75 + b.x * 0.25;
      q.y = a.y * 0.75 + b.y * 0.25;
      q.age = a.age * 0.75 + b.age * 0.25;

      const r = this.ensureChaikinPt(dst, out++);
      r.x = a.x * 0.25 + b.x * 0.75;
      r.y = a.y * 0.25 + b.y * 0.75;
      r.age = a.age * 0.25 + b.age * 0.75;
    }
    // Last leg: 0.75*P_{L-2} + 0.25*P_{L-1}
    {
      const a = src[srcLen - 2];
      const b = src[srcLen - 1];
      const d = this.ensureChaikinPt(dst, out++);
      d.x = a.x * 0.75 + b.x * 0.25;
      d.y = a.y * 0.75 + b.y * 0.25;
      d.age = a.age * 0.75 + b.age * 0.25;
    }
    // Pin end endpoint
    {
      const last = src[srcLen - 1];
      const d = this.ensureChaikinPt(dst, out++);
      d.x = last.x;
      d.y = last.y;
      d.age = last.age;
    }
    return out;
  }

  /**
   * Calligraphic "Sea-Eel" Bioluminescent Ribbon (render-only, Image 1-4 + A1):
   * 1. 2-pass Chaikin corner-cutting relaxation before Catmull-Rom sampling -> zero sharp kinks.
   * 2. Double-pointed sea-eel taper: 0.18x tail -> 1.35x glow / 1.0x physics core -> 0.22x head.
   * 3. 3-layer river look: 2.8x mist swirl halo + 1.35x warm golden-cream body + 1.0x luminous core.
   * 4. Golden/cyan stardust shedding & spine micro-stardust.
   */
  private drawRibbons(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    if (state.simTimeS < this.lastStardustSimTime) {
      this.lastSparkledSegId = 0;
      this.lastStardustSimTime = state.simTimeS;
      this.stardustCooldownS = 0;
    }

    if (state.segments.length === 0) {
      if (state.simTimeS > this.lastStardustSimTime) {
        this.lastStardustSimTime = state.simTimeS;
      }
      return;
    }

    // Subtle pooled golden/cyan stardust shedding along active ribbon segments
    const dtS =
      state.simTimeS > this.lastStardustSimTime
        ? Math.min(0.05, state.simTimeS - this.lastStardustSimTime)
        : 0;
    const canEmitStardust =
      state.phase === 'playing' &&
      dtS > 0 &&
      typeof state.particles.spawnRibbonStardust === 'function';
    if (canEmitStardust) {
      let maxSegId = this.lastSparkledSegId;
      for (let i = 0; i < state.segments.length; i++) {
        const seg = state.segments[i];
        if (seg.id > this.lastSparkledSegId) {
          if (seg.id > maxSegId) maxSegId = seg.id;
          if (seg.id % 2 === 0) {
            const c = seg.id % 4 === 0 ? palette.ribbonGlow : palette.ribbonShimmer;
            state.particles.spawnRibbonStardust(
              (seg.ax + seg.bx) * 0.5,
              (seg.ay + seg.by) * 0.5,
              c,
            );
          }
        }
      }
      this.lastSparkledSegId = maxSegId;

      this.stardustCooldownS -= dtS;
      if (this.stardustCooldownS <= 0 && state.segments.length > 0) {
        const pickIdx = Math.floor(state.simTimeS * 29) % state.segments.length;
        const pick = state.segments[pickIdx];
        if (pick && pick.age < TUNING.RIBBON_FADE_START) {
          const c = pickIdx % 2 === 0 ? palette.ribbonShimmer : palette.ribbonGlow;
          state.particles.spawnRibbonStardust(
            (pick.ax + pick.bx) * 0.5,
            (pick.ay + pick.by) * 0.5,
            c,
          );
        }
        this.stardustCooldownS = 0.045;
      }
    }
    if (dtS > 0) {
      this.lastStardustSimTime = state.simTimeS;
    }

    // Recycle stroke buckets without per-frame array allocation
    for (let i = 0; i < this.strokeOrder.length; i++) {
      const id = this.strokeOrder[i];
      const arr = this.strokeBuckets.get(id);
      if (arr) {
        arr.length = 0;
        this.strokeArrayPool.push(arr);
        this.strokeBuckets.delete(id);
      }
    }
    this.strokeOrder.length = 0;

    for (let i = 0; i < state.segments.length; i++) {
      const seg = state.segments[i];
      let arr = this.strokeBuckets.get(seg.strokeId);
      if (!arr) {
        arr = this.strokeArrayPool.pop() ?? [];
        this.strokeBuckets.set(seg.strokeId, arr);
        this.strokeOrder.push(seg.strokeId);
      }
      arr.push(seg);
    }

    const physicsHalf = Math.max(1.4, TUNING.RIBBON_RADIUS * layout.worldScale);

    ctx.save();
    for (let b = 0; b < this.strokeOrder.length; b++) {
      const strokeId = this.strokeOrder[b];
      const segs = this.strokeBuckets.get(strokeId);
      if (!segs || segs.length === 0) continue;
      const n = segs.length;

      let idx = 0;
      while (idx < n) {
        if (segs[idx].ghost) {
          // Dashed translucent preview for ghost-until-clear segments (also Chaikin-smoothed!)
          let end = idx + 1;
          while (end < n && segs[end].ghost) end++;

          const runCount = end - idx;
          const rawLen = runCount + 1;
          const pStart = worldToScreen(segs[idx].ax, segs[idx].ay, state.cameraX, layout, state.cameraY);
          const v0 = this.ensureChaikinPt(this.chaikinBufA, 0);
          v0.x = pStart.x;
          v0.y = pStart.y;
          v0.age = segs[idx].age;
          for (let j = 0; j < runCount; j++) {
            const ps = worldToScreen(segs[idx + j].bx, segs[idx + j].by, state.cameraX, layout, state.cameraY);
            const v = this.ensureChaikinPt(this.chaikinBufA, j + 1);
            v.x = ps.x;
            v.y = ps.y;
            v.age = segs[idx + j].age;
          }

          const c1Len = this.chaikinRelaxPass(this.chaikinBufA, rawLen, this.chaikinBufB);
          const c2Len = this.chaikinRelaxPass(this.chaikinBufB, c1Len, this.chaikinBufA);

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.setLineDash([5, 6]);
          ctx.strokeStyle = palette.ribbonGlow;
          ctx.globalAlpha = 0.38;
          ctx.lineWidth = Math.max(1.5, physicsHalf * 1.45);
          ctx.beginPath();
          ctx.moveTo(this.chaikinBufA[0].x, this.chaikinBufA[0].y);
          for (let k = 0; k < c2Len - 1; k++) {
            const p0 = this.chaikinBufA[Math.max(0, k - 1)];
            const p1 = this.chaikinBufA[k];
            const p2 = this.chaikinBufA[k + 1];
            const p3 = this.chaikinBufA[Math.min(c2Len - 1, k + 2)];
            ctx.bezierCurveTo(
              p1.x + (p2.x - p0.x) / 6,
              p1.y + (p2.y - p0.y) / 6,
              p2.x - (p3.x - p1.x) / 6,
              p2.y - (p3.y - p1.y) / 6,
              p2.x,
              p2.y,
            );
          }
          ctx.stroke();
          ctx.restore();

          idx = end;
          continue;
        }

        // Contiguous non-ghost run
        let end = idx + 1;
        while (end < n && !segs[end].ghost) end++;

        const runCount = end - idx;

        // Populate screen polyline with micro-jitter decimation (>= 8px) before 2-pass Chaikin
        const firstScreen = worldToScreen(segs[idx].ax, segs[idx].ay, state.cameraX, layout, state.cameraY);
        const rv0 = this.ensureChaikinPt(this.chaikinBufA, 0);
        rv0.x = firstScreen.x;
        rv0.y = firstScreen.y;
        rv0.age = segs[idx].age;
        let filteredLen = 1;

        for (let j = 1; j < runCount; j++) {
          const ps = worldToScreen(segs[idx + j].ax, segs[idx + j].ay, state.cameraX, layout, state.cameraY);
          const prevKept = this.chaikinBufA[filteredLen - 1];
          if (Math.hypot(ps.x - prevKept.x, ps.y - prevKept.y) >= 8.5) {
            const rv = this.ensureChaikinPt(this.chaikinBufA, filteredLen++);
            rv.x = ps.x;
            rv.y = ps.y;
            rv.age = (segs[idx + j - 1].age + segs[idx + j].age) * 0.5;
          }
        }
        const lastScreen = worldToScreen(segs[end - 1].bx, segs[end - 1].by, state.cameraX, layout, state.cameraY);
        const prevKeptEnd = this.chaikinBufA[filteredLen - 1];
        if (
          filteredLen >= 2 &&
          Math.hypot(lastScreen.x - prevKeptEnd.x, lastScreen.y - prevKeptEnd.y) < 4
        ) {
          prevKeptEnd.x = lastScreen.x;
          prevKeptEnd.y = lastScreen.y;
          prevKeptEnd.age = segs[end - 1].age;
        } else {
          const rvLast = this.ensureChaikinPt(this.chaikinBufA, filteredLen++);
          rvLast.x = lastScreen.x;
          rvLast.y = lastScreen.y;
          rvLast.age = segs[end - 1].age;
        }

        // Light [0.25, 0.5, 0.25] spatial relaxation on interior vertices removes pointer staircases
        if (filteredLen >= 4) {
          for (let i = 1; i < filteredLen - 1; i++) {
            const pPrev = this.chaikinBufA[i - 1];
            const pCurr = this.chaikinBufA[i];
            const pNext = this.chaikinBufA[i + 1];
            const d = this.ensureChaikinPt(this.chaikinBufB, i);
            d.x = pPrev.x * 0.25 + pCurr.x * 0.5 + pNext.x * 0.25;
            d.y = pPrev.y * 0.25 + pCurr.y * 0.5 + pNext.y * 0.25;
            d.age = pCurr.age;
          }
          for (let i = 1; i < filteredLen - 1; i++) {
            const s = this.chaikinBufB[i];
            const d = this.chaikinBufA[i];
            d.x = s.x;
            d.y = s.y;
          }
        }

        // 2-pass Chaikin corner-cutting relaxation -> silky Image-2 S-curves
        const c1Len = this.chaikinRelaxPass(this.chaikinBufA, filteredLen, this.chaikinBufB);
        const c2Len = this.chaikinRelaxPass(this.chaikinBufB, c1Len, this.chaikinBufA);

        // Catmull-Rom sampling (gentle /8 tangent prevents overshoot ringing) into spineBuf
        let spineLen = 0;
        const SUB = c2Len < 4 ? 4 : 2;
        let accumArc = 0;

        for (let k = 0; k < c2Len - 1; k++) {
          const p0 = this.chaikinBufA[Math.max(0, k - 1)];
          const p1 = this.chaikinBufA[k];
          const p2 = this.chaikinBufA[k + 1];
          const p3 = this.chaikinBufA[Math.min(c2Len - 1, k + 2)];

          const cp1x = p1.x + (p2.x - p0.x) / 8;
          const cp1y = p1.y + (p2.y - p0.y) / 8;
          const cp2x = p2.x - (p3.x - p1.x) / 8;
          const cp2y = p2.y - (p3.y - p1.y) / 8;

          const steps = k === c2Len - 2 ? SUB : SUB - 1;
          for (let s = 0; s <= steps; s++) {
            const t = s / SUB;
            const mt = 1 - t;
            const x =
              mt * mt * mt * p1.x +
              3 * mt * mt * t * cp1x +
              3 * mt * t * t * cp2x +
              t * t * t * p2.x;
            const y =
              mt * mt * mt * p1.y +
              3 * mt * mt * t * cp1y +
              3 * mt * t * t * cp2y +
              t * t * t * p2.y;

            if (spineLen > 0) {
              const prev = this.spineBuf[spineLen - 1];
              const stepDist = Math.hypot(x - prev.x, y - prev.y);
              if (stepDist < 0.45 && !(k === c2Len - 2 && s === steps)) {
                continue;
              }
              accumArc += stepDist;
            }

            const segAge = p1.age + (p2.age - p1.age) * t;
            let fade = 1;
            if (segAge > TUNING.RIBBON_FADE_START) {
              fade = Math.max(
                0,
                1 -
                  (segAge - TUNING.RIBBON_FADE_START) /
                    (TUNING.RIBBON_MAX_AGE - TUNING.RIBBON_FADE_START),
              );
            }
            const rem = TUNING.RIBBON_MAX_AGE - segAge;
            let flash = 1;
            if (rem <= TUNING.RIBBON_FLASH_BEFORE_DEATH && rem > 0) {
              flash = 0.5 + 0.5 * Math.sin(state.simTimeS * 54);
            }

            const sp = this.ensureSpinePt(this.spineBuf, spineLen++);
            sp.x = x;
            sp.y = y;
            sp.wx = state.cameraX + (x - layout.playfield.x) / layout.worldScale;
            sp.arc = accumArc;
            sp.age = segAge;
            sp.fade = fade;
            sp.flash = flash;
          }
        }

        // Apply arc-length-normalized Image-3 double-pointed "sea-eel" width profile
        // with world-anchored ripple modulation so surface ripples visibly rush past like trees from a train!
        if (spineLen >= 2) {
          const totalArc = Math.max(1, this.spineBuf[spineLen - 1].arc);
          for (let i = 0; i < spineLen; i++) {
            const sp = this.spineBuf[i];
            const u = sp.arc / totalArc;
            const tailScale = 0.18 + 0.82 * smoothstep(u / 0.24);
            const tipScale = 0.22 + 0.78 * smoothstep((1 - u) / 0.22);
            const coreTaper = Math.min(tailScale, tipScale);
            const bellySwell = 1.0 + 0.35 * Math.sin(Math.PI * Math.pow(u, 0.88));
            const fadeScale = 0.28 + 0.72 * sp.fade;
            const swirlPulse = 0.9 + 0.1 * Math.sin(sp.wx * 0.048 + strokeId * 1.7);

            sp.halfW = physicsHalf * coreTaper * fadeScale;
            sp.glowHalfW = physicsHalf * coreTaper * bellySwell * fadeScale;
            sp.mistHalfW =
              physicsHalf * 2.8 * (0.3 + 0.7 * coreTaper) * fadeScale * swirlPulse;
          }

          this.drawTaperedSpine(
            ctx,
            spineLen,
            strokeId,
            state.simTimeS,
            palette,
            idx === 0,
            end === n,
          );
        }

        idx = end;
      }
    }
    ctx.restore();
  }

  private fillRibbonEnvelope(
    ctx: CanvasRenderingContext2D,
    lx: readonly number[],
    ly: readonly number[],
    rx: readonly number[],
    ry: readonly number[],
    m: number,
    from: number,
    to: number,
    fill: string | CanvasGradient,
    alpha: number,
    hasTailTip: boolean,
    hasHeadTip: boolean,
    tailExtMult: number,
    headExtMult: number,
    useJointDiscs: boolean,
  ): void {
    if (to <= from) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();

    if (from === 0 && hasTailTip) {
      const first = this.spineBuf[0];
      const tailExt = Math.max(2.2, first.halfW * tailExtMult);
      ctx.moveTo(
        first.x - this.tanXBuf[0] * tailExt,
        first.y - this.tanYBuf[0] * tailExt,
      );
      ctx.lineTo(lx[0], ly[0]);
    } else {
      ctx.moveTo(lx[from], ly[from]);
    }

    for (let i = from + 1; i <= to; i++) {
      ctx.lineTo(lx[i], ly[i]);
    }

    if (to === m - 1 && hasHeadTip) {
      const last = this.spineBuf[to];
      const tipExt = Math.max(2.6, last.halfW * headExtMult);
      ctx.lineTo(
        last.x + this.tanXBuf[to] * tipExt,
        last.y + this.tanYBuf[to] * tipExt,
      );
    }

    for (let i = to; i >= from; i--) {
      ctx.lineTo(rx[i], ry[i]);
    }
    ctx.closePath();
    ctx.fill();

    if (useJointDiscs) {
      for (let i = from + 1; i < to; i++) {
        const dot =
          this.tanXBuf[i - 1] * this.tanXBuf[i] + this.tanYBuf[i - 1] * this.tanYBuf[i];
        if (dot < 0.72) {
          const hw = Math.hypot(lx[i] - rx[i], ly[i] - ry[i]) * 0.5;
          ctx.beginPath();
          ctx.arc(this.spineBuf[i].x, this.spineBuf[i].y, hw, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawTaperedSpine(
    ctx: CanvasRenderingContext2D,
    m: number,
    strokeId: number,
    simTimeS: number,
    palette: RealmPalette,
    hasSharpTail: boolean,
    hasSharpHead: boolean,
  ): void {
    for (let i = 0; i < m; i++) {
      const pPrev = this.spineBuf[Math.max(0, i - 1)];
      const pNext = this.spineBuf[Math.min(m - 1, i + 1)];
      let tx = pNext.x - pPrev.x;
      let ty = pNext.y - pPrev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      this.tanXBuf[i] = tx;
      this.tanYBuf[i] = ty;

      const sp = this.spineBuf[i];
      const endTaper =
        (i === 0 && hasSharpTail) || (i === m - 1 && hasSharpHead) ? 0.38 : 1;
      const hw = sp.halfW * endTaper;
      const gw = sp.glowHalfW * endTaper;
      const mw = sp.mistHalfW * (endTaper < 1 ? 0.52 : 1);
      const nx = -ty;
      const ny = tx;

      this.leftXBuf[i] = sp.x + nx * hw;
      this.leftYBuf[i] = sp.y + ny * hw;
      this.rightXBuf[i] = sp.x - nx * hw;
      this.rightYBuf[i] = sp.y - ny * hw;

      this.glowLeftXBuf[i] = sp.x + nx * gw;
      this.glowLeftYBuf[i] = sp.y + ny * gw;
      this.glowRightXBuf[i] = sp.x - nx * gw;
      this.glowRightYBuf[i] = sp.y - ny * gw;

      this.mistLeftXBuf[i] = sp.x + nx * mw;
      this.mistLeftYBuf[i] = sp.y + ny * mw;
      this.mistRightXBuf[i] = sp.x - nx * mw;
      this.mistRightYBuf[i] = sp.y - ny * mw;
    }

    let split = 0;
    while (split < m - 1 && this.spineBuf[split].age > TUNING.RIBBON_FADE_START) {
      split++;
    }

    const mistRgb = this.getRgbTuple(palette.ribbonGlow);
    const shimmerRgb = this.getRgbTuple(palette.ribbonShimmer);
    const coreRgb = this.getRgbTuple(palette.ribbonPrimary);

    // Layer 0 (D017): Crisp dark drop-shadow behind pure white ribbon on mid-tone skies (rgba(8,18,32,0.45))
    ctx.save();
    ctx.translate(0, 2);
    this.fillRibbonEnvelope(
      ctx,
      this.glowLeftXBuf,
      this.glowLeftYBuf,
      this.glowRightXBuf,
      this.glowRightYBuf,
      m,
      0,
      m - 1,
      TUNING.RIBBON_DROP_SHADOW_COLOR,
      1,
      hasSharpTail,
      hasSharpHead,
      2.4,
      2.7,
      true,
    );
    ctx.restore();

    // Layer 1: Pure luminous white soft outer bloom (D012)
    if (split > 0) {
      const pStart = this.spineBuf[0];
      const pEnd = this.spineBuf[split];
      const grad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
      const a0 = Math.max(0.01, pStart.fade * (0.4 + 0.6 * pStart.flash) * 0.14);
      const a1 = Math.max(0.04, pEnd.fade * (0.4 + 0.6 * pEnd.flash) * 0.16);
      grad.addColorStop(0, `rgba(255, 255, 255, ${a0.toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 255, 255, ${a1.toFixed(3)})`);
      this.fillRibbonEnvelope(
        ctx,
        this.mistLeftXBuf,
        this.mistLeftYBuf,
        this.mistRightXBuf,
        this.mistRightYBuf,
        m,
        0,
        split,
        grad,
        1,
        hasSharpTail,
        split === m - 1 && hasSharpHead,
        2.6,
        2.9,
        false,
      );
    }
    if (split < m - 1) {
      this.fillRibbonEnvelope(
        ctx,
        this.mistLeftXBuf,
        this.mistLeftYBuf,
        this.mistRightXBuf,
        this.mistRightYBuf,
        m,
        split,
        m - 1,
        '#FFFFFF',
        0.16,
        split === 0 && hasSharpTail,
        hasSharpHead,
        2.6,
        2.9,
        false,
      );
    }

    // Layer 2: Luminous pure-white inner aura (1.35x belly)
    if (split > 0) {
      const pStart = this.spineBuf[0];
      const pEnd = this.spineBuf[split];
      const grad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
      const a0 = Math.max(0.03, pStart.fade * (0.35 + 0.65 * pStart.flash) * 0.45);
      const a1 = Math.max(0.08, pEnd.fade * (0.35 + 0.65 * pEnd.flash) * 0.48);
      grad.addColorStop(0, `rgba(255, 255, 255, ${a0.toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 255, 255, ${a1.toFixed(3)})`);
      this.fillRibbonEnvelope(
        ctx,
        this.glowLeftXBuf,
        this.glowLeftYBuf,
        this.glowRightXBuf,
        this.glowRightYBuf,
        m,
        0,
        split,
        grad,
        1,
        hasSharpTail,
        split === m - 1 && hasSharpHead,
        2.4,
        2.7,
        true,
      );
    }
    if (split < m - 1) {
      this.fillRibbonEnvelope(
        ctx,
        this.glowLeftXBuf,
        this.glowLeftYBuf,
        this.glowRightXBuf,
        this.glowRightYBuf,
        m,
        split,
        m - 1,
        '#FFFFFF',
        0.48,
        split === 0 && hasSharpTail,
        hasSharpHead,
        2.4,
        2.7,
        true,
      );
    }

    // Layer 3: Pure luminous white energy beam core (1.0x = exact 7u physics collider)
    if (split > 0) {
      const pStart = this.spineBuf[0];
      const pEnd = this.spineBuf[split];
      const tailGrad = ctx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
      const startAlpha = Math.max(0.05, pStart.fade * (0.35 + 0.65 * pStart.flash) * 0.96);
      const endAlpha = Math.max(0.15, pEnd.fade * (0.35 + 0.65 * pEnd.flash) * 0.99);
      tailGrad.addColorStop(0, `rgba(255, 255, 255, ${startAlpha.toFixed(3)})`);
      tailGrad.addColorStop(1, `rgba(255, 255, 255, ${endAlpha.toFixed(3)})`);
      this.fillRibbonEnvelope(
        ctx,
        this.leftXBuf,
        this.leftYBuf,
        this.rightXBuf,
        this.rightYBuf,
        m,
        0,
        split,
        tailGrad,
        1,
        hasSharpTail,
        split === m - 1 && hasSharpHead,
        2.3,
        2.6,
        true,
      );
    }
    if (split < m - 1) {
      this.fillRibbonEnvelope(
        ctx,
        this.leftXBuf,
        this.leftYBuf,
        this.rightXBuf,
        this.rightYBuf,
        m,
        split,
        m - 1,
        '#FFFFFF',
        1.0,
        split === 0 && hasSharpTail,
        hasSharpHead,
        2.3,
        2.6,
        true,
      );
    }

    // Subtle pure-white world-anchored motion glints (bolted to fixed worldX so the white beam rushes past cleanly!)
    ctx.save();
    let lastGlintCell = -999999;
    for (let i = 2; i < m - 2; i++) {
      const sp = this.spineBuf[i];
      if (sp.fade < 0.16) continue;
      const glintCell = Math.floor(sp.wx / 84);
      if (glintCell !== lastGlintCell) {
        lastGlintCell = glintCell;
        const seed = Math.abs(glintCell * 2654435761 + strokeId * 199) >>> 0;
        const h1 = (seed % 97) / 97;
        const h2 = ((seed >>> 7) % 89) / 89;
        const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(simTimeS * 4.4 + h1 * 12));
        const nx = -this.tanYBuf[i];
        const ny = this.tanXBuf[i];
        const side = h2 > 0.5 ? 1 : -1;
        const dist = sp.mistHalfW * (0.78 + h1 * 0.85);
        const sx = sp.x + nx * side * dist;
        const sy = sp.y + ny * side * dist;
        const r = 1.5 + h2 * 1.9;
        const c = r * 0.22;
        ctx.globalAlpha = sp.fade * twinkle * 0.7;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.quadraticCurveTo(sx + c, sy - c, sx + r, sy);
        ctx.quadraticCurveTo(sx + c, sy + c, sx, sy + r);
        ctx.quadraticCurveTo(sx - c, sy + c, sx - r, sy);
        ctx.quadraticCurveTo(sx - c, sy - c, sx, sy - r);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    void mistRgb;
    void shimmerRgb;
    void coreRgb;
  }

  private drawCuteEyes(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    eyeSep: number,
    eyeR: number,
    lookX: number,
    lookY: number,
    blink: boolean,
    eyeColor: string,
    cheekColor: string,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);

    // Soft cute cheek blush dots
    ctx.fillStyle = cheekColor;
    ctx.globalAlpha = 0.42;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(side * (eyeSep + eyeR * 0.65), eyeR * 0.85, eyeR * 0.7, eyeR * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    if (blink) {
      // Adorable sleepy/happy curved crescent eyes
      ctx.strokeStyle = eyeColor;
      ctx.lineWidth = Math.max(1.4, eyeR * 0.55);
      ctx.lineCap = 'round';
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.arc(side * eyeSep, 0, eyeR * 0.9, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
      }
    } else {
      for (const side of [-1, 1] as const) {
        const ex = side * eyeSep;
        ctx.fillStyle = eyeColor;
        ctx.beginPath();
        ctx.ellipse(ex, 0, eyeR * 0.95, eyeR * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle dark pupil looking slightly toward traveler + white sparkle highlight
        ctx.fillStyle = '#0D1020';
        ctx.beginPath();
        ctx.arc(ex + lookX * eyeR * 0.28, lookY * eyeR * 0.25, eyeR * 0.44, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - eyeR * 0.28, -eyeR * 0.34, Math.max(0.8, eyeR * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Draw all 5 theme-blended bioluminescent world sculptures/creatures:
   * - Harmonized directly into each Dimension's midnight sapphire (D1) or royal amethyst (D2)
   *   palette as luminous crystalline/architectural world art (echoing the reference video's
   *   integrated visual enhancement) while strictly preserving exact solver.ts colliders and
   *   >= 6:1 luminous 3u hazard rims (Rule 6).
   */
  private drawHazards(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const rimPx = Math.max(2, TUNING.HAZARD_RIM_WIDTH_U * layout.worldScale);
    const pulse = 0.85 + 0.15 * Math.sin(state.simTimeS * 4.2);
    const mat = palette.hazardMaterial;

    for (const h of state.hazards) {
      if (h.x < state.cameraX - 240 || h.x > state.cameraX + TUNING.WORLD_WIDTH + 240) {
        continue;
      }
      const pos = worldToScreen(h.x, h.y, state.cameraX, layout, state.cameraY);
      const w = h.width * layout.worldScale;
      const ht = h.height * layout.worldScale;
      const kind = h.kind;
      const blink = mat === 'cloud_block' && Math.sin(state.simTimeS * 2.1 + h.oscPhase * 1.7) > 0.94;
      const accRgb = this.getRgbTuple(palette.hazardAccent);
      const rimRgb = this.getRgbTuple(palette.hazardRim);

      ctx.save();
      ctx.translate(pos.x, pos.y);
      if (kind !== 'pendulum') {
        ctx.rotate(h.angle);
      }

      // Soft ambient dimensional aura + Dimension-specific obstacle material fill + crisp rim (D019)
      ctx.shadowColor = palette.hazardGlow;
      ctx.shadowBlur = mat === 'neon_prism' ? 14 * pulse : 9 * pulse;
      ctx.fillStyle = palette.hazardFill;
      ctx.strokeStyle = palette.hazardRim;
      ctx.lineWidth = rimPx;
      ctx.lineJoin = mat === 'pastel_blade' || mat === 'ice_crystal' || mat === 'neon_prism' ? 'miter' : 'round';

      switch (kind) {
        case 'monolith': {
          const hw = w * 0.5;
          const hh = ht * 0.5;
          const cornerR =
            mat === 'cloud_block'
              ? Math.min(w, ht) * 0.42
              : mat === 'city_beam' || mat === 'neon_prism'
                ? Math.min(w, ht) * 0.12
                : Math.min(w, ht) * 0.26;

          const bodyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
          if (mat === 'neon_prism') {
            bodyGrad.addColorStop(0, palette.hazardFill);
            bodyGrad.addColorStop(0.55, palette.ambientOuter);
            bodyGrad.addColorStop(1, palette.hazardFill);
          } else {
            bodyGrad.addColorStop(0, '#FFFFFF');
            bodyGrad.addColorStop(0.45, palette.hazardFill);
            bodyGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardAccent, 0.22));
          }
          ctx.fillStyle = bodyGrad;

          ctx.beginPath();
          if (mat === 'ice_crystal') {
            // Faceted crystal slab
            const bevel = Math.min(hw, hh) * 0.32;
            ctx.moveTo(-hw + bevel, -hh);
            ctx.lineTo(hw - bevel, -hh);
            ctx.lineTo(hw, -hh + bevel);
            ctx.lineTo(hw, hh - bevel);
            ctx.lineTo(hw - bevel, hh);
            ctx.lineTo(-hw + bevel, hh);
            ctx.lineTo(-hw, hh - bevel);
            ctx.lineTo(-hw, -hh + bevel);
            ctx.closePath();
          } else {
            ctx.roundRect(-hw, -hh, w, ht, cornerR);
          }
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;

          if (mat === 'cloud_block') {
            // Soft warm coral pillow inner highlight + playful D1 eyes
            ctx.fillStyle = `rgba(${accRgb}, 0.26)`;
            ctx.beginPath();
            ctx.roundRect(-hw + rimPx * 1.1, -hh + rimPx * 1.1, w - rimPx * 2.2, (ht - rimPx * 2.2) * 0.55, cornerR * 0.72);
            ctx.fill();

            const heartY = ht >= w ? -hh * 0.1 : 0;
            const minDim = Math.min(w, ht);
            this.drawCuteEyes(
              ctx,
              0,
              heartY,
              Math.max(4, minDim * 0.19),
              Math.max(2, minDim * 0.082),
              -0.35,
              0,
              blink || (ht > w * 2.2 && Math.sin(state.simTimeS * 1.4 + h.oscPhase) > 0.25),
              '#103D4F',
              palette.hazardAccent,
            );
          } else if (mat === 'city_beam') {
            // Sleek architectural beam core stripes & glowing beacon slot
            ctx.strokeStyle = palette.hazardAccent;
            ctx.lineWidth = Math.max(1.5, rimPx * 0.52);
            ctx.beginPath();
            ctx.moveTo(0, -hh * 0.65);
            ctx.lineTo(0, hh * 0.65);
            ctx.stroke();
            ctx.fillStyle = palette.hazardAccent;
            ctx.fillRect(-hw * 0.38, -hh * 0.72, w * 0.38, Math.max(3, ht * 0.08));
          } else if (mat === 'ice_crystal') {
            // Specular glacier bevel & diamond rune
            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.beginPath();
            ctx.moveTo(-hw * 0.75, -hh * 0.78);
            ctx.lineTo(0, -hh * 0.78);
            ctx.lineTo(-hw * 0.2, hh * 0.72);
            ctx.lineTo(-hw * 0.75, hh * 0.45);
            ctx.closePath();
            ctx.fill();
          } else if (mat === 'neon_prism') {
            // Double wireframe neon prism
            ctx.strokeStyle = palette.hazardAccent;
            ctx.lineWidth = Math.max(1.3, rimPx * 0.48);
            ctx.beginPath();
            ctx.roundRect(-hw * 0.62, -hh * 0.68, w * 0.62, ht * 0.68, 3);
            ctx.stroke();
            const dR = Math.max(4, Math.min(w, ht) * 0.22);
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.moveTo(0, -dR);
            ctx.lineTo(dR * 0.7, 0);
            ctx.lineTo(0, dR);
            ctx.lineTo(-dR * 0.7, 0);
            ctx.closePath();
            ctx.fill();
          } else {
            // Pastel blade geometric origami split
            ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
            ctx.beginPath();
            ctx.moveTo(-hw * 0.72, -hh * 0.72);
            ctx.lineTo(hw * 0.72, -hh * 0.72);
            ctx.lineTo(-hw * 0.72, hh * 0.72);
            ctx.closePath();
            ctx.fill();
          }
          break;
        }

        case 'l_shard': {
          // D1 Bioluminescent Reef-Jelly Crest: translucent sapphire-aqua glass L-sculpture
          // with shimmering internal cyan veins, luminous moon-coral rim, & drifting tendrils
          const hw = w * 0.5;
          const hh = ht * 0.5;
          const arm = Math.max(
            10 * layout.worldScale,
            Math.min(Math.min(w, ht) * 0.85, w * TUNING.L_SHARD_ARM_RATIO),
          );
          const rad = Math.min(arm * 0.36, 11 * layout.worldScale);

          const jellyGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
          if (mat === 'neon_prism') {
            jellyGrad.addColorStop(0, palette.hazardFill);
            jellyGrad.addColorStop(0.55, palette.ambientOuter);
            jellyGrad.addColorStop(1, palette.hazardFill);
          } else {
            jellyGrad.addColorStop(0, '#FFFFFF');
            jellyGrad.addColorStop(0.5, palette.hazardFill);
            jellyGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardAccent, 0.24));
          }
          ctx.fillStyle = jellyGrad;

          ctx.beginPath();
          ctx.moveTo(-hw + rad, -hh);
          ctx.arcTo(-hw + arm, -hh, -hw + arm, hh - arm, rad);
          ctx.arcTo(-hw + arm, hh - arm, hw, hh - arm, rad * 0.65);
          ctx.arcTo(hw, hh - arm, hw, hh, rad);
          ctx.arcTo(hw, hh, -hw, hh, rad);
          ctx.arcTo(-hw, hh, -hw, -hh, rad);
          ctx.arcTo(-hw, -hh, -hw + arm, -hh, rad);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;

          // Internal bioluminescent aquamarine reef glow along spine
          ctx.strokeStyle = 'rgba(122, 232, 255, 0.32)';
          ctx.lineWidth = Math.max(1.2, rimPx * 0.48);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-hw + arm * 0.5, -hh + arm * 0.45);
          ctx.lineTo(-hw + arm * 0.5, hh - arm * 0.5);
          ctx.lineTo(hw - arm * 0.4, hh - arm * 0.5);
          ctx.stroke();

          // Soft bioluminescent dome glow at head lobe
          const lobeX = -hw + arm * 0.5;
          const lobeY = -hh + arm * 0.55;
          const domeGrad = ctx.createRadialGradient(lobeX, lobeY, 1, lobeX, lobeY, arm * 0.78);
          domeGrad.addColorStop(0, 'rgba(255, 232, 178, 0.34)');
          domeGrad.addColorStop(0.55, 'rgba(116, 224, 255, 0.16)');
          domeGrad.addColorStop(1, 'rgba(116, 224, 255, 0)');
          ctx.fillStyle = domeGrad;
          ctx.beginPath();
          ctx.arc(lobeX, lobeY, arm * 0.78, 0, Math.PI * 2);
          ctx.fill();

          if (mat === 'cloud_block') {
            ctx.save();
            ctx.translate(lobeX, lobeY + arm * 0.06);
            if (Math.cos(h.angle) < 0) {
              ctx.rotate(Math.PI);
            }
            this.drawCuteEyes(
              ctx,
              0,
              0,
              Math.max(4, arm * 0.19),
              Math.max(2.1, arm * 0.088),
              -0.3,
              0,
              blink,
              '#103D4F',
              palette.hazardAccent,
            );
            ctx.restore();
          }

          // 3 gently sine-waving non-lethal bioluminescent aqua tendrils below foot
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = palette.ribbonGlow;
          ctx.lineWidth = Math.max(1.1, rimPx * 0.42);
          ctx.lineCap = 'round';
          for (let tIdx = 0; tIdx < 3; tIdx++) {
            const tx = -hw + arm * 0.4 + tIdx * ((w - arm * 0.8) * 0.45);
            const wave = Math.sin(state.simTimeS * 4.6 + h.oscPhase + tIdx * 1.4) * 5 * layout.worldScale;
            const tendrilLen = (11 + (tIdx % 2) * 4) * layout.worldScale;
            ctx.beginPath();
            ctx.moveTo(tx, hh + 1);
            ctx.quadraticCurveTo(
              tx + wave,
              hh + tendrilLen * 0.55,
              tx - wave * 0.6,
              hh + tendrilLen,
            );
            ctx.stroke();
          }
          ctx.restore();
          break;
        }

        case 'orb': {
          const r = Math.max(8, w * TUNING.ORB_RADIUS_RATIO + 1 * layout.worldScale);
          const tailDir = h.vx > 20 ? -1 : 1;
          const faceDir = -tailDir;

          ctx.save();
          ctx.rotate(-h.angle);
          const tailLen = r * 2.65;
          const tailGrad = ctx.createLinearGradient(0, 0, tailDir * tailLen, 0);
          tailGrad.addColorStop(0, palette.hazardRim);
          tailGrad.addColorStop(0.42, palette.ribbonGlow);
          tailGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.globalAlpha = 0.38 * pulse;
          ctx.fillStyle = tailGrad;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.72);
          ctx.lineTo(tailDir * tailLen, 0);
          ctx.lineTo(0, r * 0.72);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          const orbGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
          if (mat === 'neon_prism') {
            orbGrad.addColorStop(0, palette.hazardFill);
            orbGrad.addColorStop(0.65, palette.ambientOuter);
            orbGrad.addColorStop(1, palette.hazardFill);
          } else {
            orbGrad.addColorStop(0, '#FFFFFF');
            orbGrad.addColorStop(0.62, palette.hazardFill);
            orbGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardAccent, 0.25));
          }
          ctx.fillStyle = orbGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.fillStyle = mat === 'neon_prism' ? palette.hazardAccent : 'rgba(255, 255, 255, 0.45)';
          ctx.beginPath();
          ctx.arc(faceDir * r * 0.18, -r * 0.26, r * 0.34, 0, Math.PI * 2);
          ctx.fill();

          if (mat === 'cloud_block') {
            ctx.save();
            ctx.rotate(-h.angle);
            this.drawCuteEyes(
              ctx,
              faceDir * r * 0.24,
              -r * 0.04,
              Math.max(3, r * 0.27),
              Math.max(1.9, r * 0.18),
              faceDir * 0.45,
              0,
              blink,
              '#103D4F',
              palette.hazardAccent,
            );
            ctx.restore();
          }
          break;
        }

        case 'comet': {
          const r = Math.max(9, w * TUNING.ORB_RADIUS_RATIO + 1.5 * layout.worldScale);
          const tailDir = h.vx > 20 ? -1 : 1;
          const faceDir = -tailDir;

          // Blazing dual-tone plasma comet wake (high speed readability, zero googly eyes)
          ctx.save();
          ctx.rotate(-h.angle);
          const tailLen = r * 4.4;
          const outerTail = ctx.createLinearGradient(0, 0, tailDir * tailLen, 0);
          outerTail.addColorStop(0, palette.hazardRim);
          outerTail.addColorStop(0.35, palette.hazardAccent);
          outerTail.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.globalAlpha = 0.62 * pulse;
          ctx.fillStyle = outerTail;
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.05);
          ctx.lineTo(tailDir * tailLen, 0);
          ctx.lineTo(0, r * 1.05);
          ctx.closePath();
          ctx.fill();

          ctx.globalAlpha = 0.72;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.4, rimPx * 0.65);
          ctx.beginPath();
          ctx.moveTo(tailDir * r * 0.4, -r * 0.42);
          ctx.lineTo(tailDir * tailLen * 0.78, -r * 0.1);
          ctx.moveTo(tailDir * r * 0.4, r * 0.42);
          ctx.lineTo(tailDir * tailLen * 0.78, r * 0.1);
          ctx.stroke();

          // White-hot leading bow shock arc
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.8, rimPx * 0.8);
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.24, faceDir > 0 ? -0.95 : Math.PI - 0.95, faceDir > 0 ? 0.95 : Math.PI + 0.95);
          ctx.stroke();
          ctx.restore();

          const coreGrad = ctx.createRadialGradient(faceDir * r * 0.25, 0, r * 0.1, 0, 0, r);
          if (mat === 'neon_prism') {
            coreGrad.addColorStop(0, palette.hazardFill);
            coreGrad.addColorStop(0.58, palette.ambientOuter);
            coreGrad.addColorStop(1, palette.hazardFill);
          } else {
            coreGrad.addColorStop(0, '#FFFFFF');
            coreGrad.addColorStop(0.58, palette.hazardFill);
            coreGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardRim, 0.2));
          }
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          // Faceted fiery core diamond inside the meteor head
          ctx.fillStyle = palette.hazardAccent;
          ctx.beginPath();
          ctx.moveTo(faceDir * r * 0.56, 0);
          ctx.lineTo(0, -r * 0.42);
          ctx.lineTo(-faceDir * r * 0.46, 0);
          ctx.lineTo(0, r * 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(faceDir * r * 0.16, 0, Math.max(2, r * 0.2), 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case 'stalactite': {
          // D3 Faceted Obsidian Crystal Spire (geometric runes, zero googly eyes)
          const dir = h.anchorTop === false ? -1 : 1;
          const hw = w * 0.5;
          const tipW = hw * TUNING.STALACTITE_TIP_WIDTH_RATIO;
          const midY = dir * ht * 0.54;
          const tipY = dir * ht;

          const spireGrad = ctx.createLinearGradient(-hw, 0, hw, tipY);
          if (mat === 'neon_prism') {
            spireGrad.addColorStop(0, palette.ambientOuter);
            spireGrad.addColorStop(0.55, palette.hazardFill);
            spireGrad.addColorStop(1, palette.ambientOuter);
          } else {
            spireGrad.addColorStop(0, '#FFFFFF');
            spireGrad.addColorStop(0.55, palette.hazardFill);
            spireGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardRim, 0.24));
          }
          ctx.fillStyle = spireGrad;

          ctx.beginPath();
          ctx.moveTo(-hw, 0);
          ctx.lineTo(hw, 0);
          ctx.lineTo(hw * 0.78, midY);
          ctx.lineTo(tipW * 0.42, tipY - dir * 4);
          ctx.lineTo(0, tipY);
          ctx.lineTo(-tipW * 0.42, tipY - dir * 4);
          ctx.lineTo(-hw * 0.78, midY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          // Left specular crystal bevel sheen
          ctx.fillStyle = mat === 'neon_prism' ? `rgba(${accRgb}, 0.22)` : 'rgba(255, 255, 255, 0.48)';
          ctx.beginPath();
          ctx.moveTo(-hw * 0.85, 0);
          ctx.lineTo(0, 0);
          ctx.lineTo(0, tipY);
          ctx.lineTo(-tipW * 0.42, tipY - dir * 4);
          ctx.lineTo(-hw * 0.74, midY);
          ctx.closePath();
          ctx.fill();

          // Luminous etched rune conduit & crystal diamond node
          ctx.strokeStyle = palette.hazardAccent;
          ctx.globalAlpha = 0.78;
          ctx.lineWidth = Math.max(1.3, rimPx * 0.48);
          ctx.beginPath();
          ctx.moveTo(0, dir * 10);
          ctx.lineTo(0, tipY - dir * 12);
          ctx.stroke();

          const runeY = dir * ht * 0.34;
          const runeR = Math.max(4, hw * 0.3);
          ctx.fillStyle = palette.hazardAccent;
          ctx.beginPath();
          ctx.moveTo(0, runeY - runeR * 1.3);
          ctx.lineTo(runeR * 0.7, runeY);
          ctx.lineTo(0, runeY + runeR * 1.3);
          ctx.lineTo(-runeR * 0.7, runeY);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }

        case 'pendulum': {
          // D3 Ornate Astral Censer Pendulum (segmented energy chain + faceted prism bob)
          const dir = h.anchorTop === false ? -1 : 1;
          const bx = Math.sin(h.angle) * ht;
          const by = dir * Math.cos(h.angle) * ht;
          const bobR = w * 0.5;

          ctx.shadowBlur = 0;
          const swingAmp = h.swingAmp ?? 0.45;
          ctx.save();
          ctx.globalAlpha = 0.24;
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = Math.max(1.2, rimPx * 0.4);
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          const a0 = dir > 0 ? Math.PI * 0.5 - swingAmp : -Math.PI * 0.5 - swingAmp;
          const a1 = dir > 0 ? Math.PI * 0.5 + swingAmp : -Math.PI * 0.5 + swingAmp;
          ctx.arc(0, 0, ht, a0, a1);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // Luminous segmented energy chain
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = Math.max(2.5, TUNING.PENDULUM_ROD_HALF_WIDTH_U * 1.45 * layout.worldScale);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(bx, by);
          ctx.stroke();

          ctx.fillStyle = palette.hazardAccent;
          for (let k = 1; k <= 3; k++) {
            const f = k * 0.22;
            ctx.beginPath();
            ctx.arc(bx * f, by * f, Math.max(2, bobR * 0.14), 0, Math.PI * 2);
            ctx.fill();
          }

          // Diamond anchor crystal
          const pivR = Math.max(5, bobR * 0.36);
          ctx.fillStyle = palette.hazardAccent;
          ctx.beginPath();
          ctx.moveTo(0, -pivR);
          ctx.lineTo(pivR, 0);
          ctx.lineTo(0, pivR);
          ctx.lineTo(-pivR, 0);
          ctx.closePath();
          ctx.fill();

          // Faceted octagonal censer bob with bright 3u rim & inner crystal star
          ctx.shadowColor = palette.ribbonGlow;
          ctx.shadowBlur = 13 * pulse;
          ctx.fillStyle = palette.hazardFill;
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = rimPx;
          ctx.beginPath();
          for (let v = 0; v < 8; v++) {
            const va = h.angle + (v * Math.PI) / 4;
            const px = bx + Math.cos(va) * bobR;
            const py = by + Math.sin(va) * bobR;
            if (v === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.strokeStyle = palette.hazardAccent;
          ctx.lineWidth = Math.max(1.4, rimPx * 0.45);
          ctx.beginPath();
          ctx.arc(bx, by, bobR * 0.54, 0, Math.PI * 2);
          ctx.stroke();

          const coreR = Math.max(3.5, bobR * 0.32);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(bx, by - coreR);
          ctx.lineTo(bx + coreR, by);
          ctx.lineTo(bx, by + coreR);
          ctx.lineTo(bx - coreR, by);
          ctx.closePath();
          ctx.fill();
          break;
        }

        case 'pulse_ring': {
          // D4 Solar Eclipse Corona Ring (dramatic eclipsed core + golden corona + rotating solar flares)
          const baseR = w * 0.5;
          const liveR = (h.liveRadius ?? h.width * 0.5) * layout.worldScale;
          const maxR = baseR * (1 + (h.pulseAmp ?? 0));

          // Dashed outer max-expansion fairness ring
          ctx.shadowBlur = 0;
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = Math.max(1.2, rimPx * 0.42);
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, maxR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // Soft luminous corona bloom around rim
          const haloGrad = ctx.createRadialGradient(0, 0, liveR * 0.72, 0, 0, liveR * 1.24);
          haloGrad.addColorStop(0, `rgba(${rimRgb}, 0)`);
          haloGrad.addColorStop(0.55, `rgba(${accRgb}, 0.28)`);
          haloGrad.addColorStop(1, `rgba(${rimRgb}, 0)`);
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(0, 0, liveR * 1.24, 0, Math.PI * 2);
          ctx.fill();

          // Dimension-specific pulse core + crisp rim
          ctx.shadowColor = palette.hazardRim;
          ctx.shadowBlur = 14 * pulse;
          const eGrad = ctx.createRadialGradient(0, 0, liveR * 0.1, 0, 0, liveR);
          if (mat === 'neon_prism') {
            eGrad.addColorStop(0, palette.ambientOuter);
            eGrad.addColorStop(0.7, palette.hazardFill);
            eGrad.addColorStop(1, palette.ambientOuter);
          } else {
            eGrad.addColorStop(0, '#FFFFFF');
            eGrad.addColorStop(0.65, palette.hazardFill);
            eGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardRim, 0.22));
          }
          ctx.fillStyle = eGrad;
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = rimPx;
          ctx.beginPath();
          ctx.arc(0, 0, liveR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          // Bright inner corona ring
          ctx.strokeStyle = palette.hazardAccent;
          ctx.lineWidth = Math.max(1.6, rimPx * 0.5);
          ctx.beginPath();
          ctx.arc(0, 0, liveR * 0.64, 0, Math.PI * 2);
          ctx.stroke();

          // 4 rotating curved solar flare arcs
          ctx.strokeStyle = palette.hazardAccent;
          ctx.lineWidth = Math.max(1.6, rimPx * 0.55);
          ctx.lineCap = 'round';
          for (let f = 0; f < 4; f++) {
            const a0 = state.simTimeS * 1.6 + h.oscPhase + (f * Math.PI) / 2;
            ctx.beginPath();
            ctx.arc(0, 0, liveR * 0.84, a0, a0 + 0.58);
            ctx.stroke();
          }

          // Crisp center star glint
          const glintR = Math.max(4, liveR * 0.16);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(0, -glintR);
          ctx.lineTo(glintR * 0.5, 0);
          ctx.lineTo(0, glintR);
          ctx.lineTo(-glintR * 0.5, 0);
          ctx.closePath();
          ctx.fill();
          break;
        }

        case 'twin_petal': {
          // D2 Bi-Color Geometric Astral Moth / Twin-Leaf Sculpture (inspired by reference purple world!)
          // Alternating iridescent royal-amethyst & moonlight-lilac/pearl crystal wings + orchid-blossom 3u rim
          const halfLen = w * 0.5;
          const halfThick = ht * 0.5;
          const spread = TUNING.TWIN_PETAL_HALF_ANGLE_RAD;
          const flutter = Math.sin(state.simTimeS * 8.2 + h.oscPhase) * 0.08;
          const angles = [-spread + flutter, spread - flutter];

          for (let bIdx = 0; bIdx < angles.length; bIdx++) {
            const bladeAngle = angles[bIdx];
            ctx.save();
            ctx.rotate(bladeAngle);

          const wingGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
          if (mat === 'neon_prism') {
            wingGrad.addColorStop(0, palette.hazardFill);
            wingGrad.addColorStop(0.5, palette.ambientOuter);
            wingGrad.addColorStop(1, palette.hazardFill);
          } else {
            wingGrad.addColorStop(0, '#FFFFFF');
            wingGrad.addColorStop(0.5, palette.hazardFill);
            wingGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardRim, 0.16));
          }
            ctx.fillStyle = wingGrad;

            ctx.beginPath();
            ctx.moveTo(-halfLen, 0);
            ctx.quadraticCurveTo(-halfLen * 0.42, -halfThick * 1.18, 0, -halfThick * 0.92);
            ctx.quadraticCurveTo(halfLen * 0.42, -halfThick * 1.18, halfLen, 0);
            ctx.quadraticCurveTo(halfLen * 0.42, halfThick * 1.18, 0, halfThick * 0.92);
            ctx.quadraticCurveTo(-halfLen * 0.42, halfThick * 1.18, -halfLen, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Luminous bi-color inner petal inlay (echoing reference video's sculptural lavender + pearl leaf!)
            ctx.shadowBlur = 0;
            ctx.fillStyle = bIdx === 0 ? 'rgba(218, 172, 255, 0.24)' : 'rgba(240, 232, 198, 0.22)';
            ctx.beginPath();
            ctx.moveTo(0, -halfThick * 0.65);
            ctx.quadraticCurveTo(halfLen * 0.45, -halfThick * 0.72, halfLen * 0.76, 0);
            ctx.lineTo(0, 0);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = 'rgba(235, 196, 255, 0.36)';
            ctx.lineWidth = Math.max(1, rimPx * 0.4);
            ctx.beginPath();
            ctx.moveTo(-halfLen * 0.76, 0);
            ctx.lineTo(halfLen * 0.76, 0);
            ctx.stroke();

            ctx.fillStyle = 'rgba(255, 228, 152, 0.72)';
            ctx.beginPath();
            ctx.arc(halfLen * 0.54, 0, Math.max(1.5, halfThick * 0.22), 0, Math.PI * 2);
            ctx.arc(-halfLen * 0.54, 0, Math.max(1.5, halfThick * 0.22), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Amethyst jewel moth body + cute upright eyes + delicate curly lilac antennae
          ctx.shadowBlur = 0;
          ctx.save();
          ctx.rotate(-h.angle);
          const coreR = Math.max(6, halfThick * 0.78);
          ctx.fillStyle = palette.hazardFill;
          ctx.strokeStyle = palette.hazardRim;
          ctx.lineWidth = Math.max(1.8, rimPx * 0.8);
          ctx.beginPath();
          ctx.ellipse(0, 0, coreR * 0.95, coreR * 1.18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.strokeStyle = palette.ribbonGlow;
          ctx.lineWidth = Math.max(1, rimPx * 0.42);
          ctx.lineCap = 'round';
          for (const aSide of [-1, 1] as const) {
            ctx.beginPath();
            ctx.moveTo(aSide * coreR * 0.35, -coreR * 1.05);
            ctx.quadraticCurveTo(
              aSide * coreR * 1.1,
              -coreR * 1.95,
              aSide * coreR * 1.5,
              -coreR * 1.55,
            );
            ctx.stroke();
          }
          ctx.restore();

          if (mat === 'cloud_block') {
            this.drawCuteEyes(
              ctx,
              0,
              -coreR * 0.08,
              Math.max(2.6, coreR * 0.38),
              Math.max(1.6, coreR * 0.24),
              -0.3,
              0,
              blink,
              '#103D4F',
              palette.hazardAccent,
            );
          } else {
            const gR = Math.max(3, coreR * 0.48);
            ctx.fillStyle = palette.hazardAccent;
            ctx.beginPath();
            ctx.moveTo(0, -gR);
            ctx.lineTo(gR, 0);
            ctx.lineTo(0, gR);
            ctx.lineTo(-gR, 0);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          break;
        }

        case 'crystal_cross':
        default: {
          // D2 Spinning Astral Crystal Pinwheel / Origami Star-Windmill (echoing reference video!)
          const halfLen = w * 0.5;
          const halfThick = ht * 0.5;
          const tip = halfThick * 0.85;

          const pinGrad = ctx.createRadialGradient(0, 0, halfThick * 0.4, 0, 0, halfLen);
          if (mat === 'neon_prism') {
            pinGrad.addColorStop(0, palette.hazardFill);
            pinGrad.addColorStop(0.55, palette.ambientOuter);
            pinGrad.addColorStop(1, palette.hazardFill);
          } else {
            pinGrad.addColorStop(0, '#FFFFFF');
            pinGrad.addColorStop(0.65, palette.hazardFill);
            pinGrad.addColorStop(1, lerpHexColor(palette.hazardFill, palette.hazardRim, 0.15));
          }
          ctx.fillStyle = pinGrad;

          ctx.beginPath();
          for (let arm = 0; arm < 4; arm++) {
            const a = (arm * Math.PI) / 2;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const px = (lx: number, ly: number) => lx * ca - ly * sa;
            const py = (lx: number, ly: number) => lx * sa + ly * ca;

            if (arm === 0) {
              ctx.moveTo(px(halfThick, -halfThick), py(halfThick, -halfThick));
            } else {
              ctx.lineTo(px(halfThick, -halfThick), py(halfThick, -halfThick));
            }
            ctx.lineTo(px(halfLen - tip, -halfThick), py(halfLen - tip, -halfThick));
            ctx.lineTo(px(halfLen, 0), py(halfLen, 0));
            ctx.lineTo(px(halfLen - tip, halfThick), py(halfLen - tip, halfThick));
            ctx.lineTo(px(halfThick, halfThick), py(halfThick, halfThick));
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          // Faceted frosted-lilac crystal half-blade sheen (creates authentic spinning origami prism light!)
          ctx.fillStyle = 'rgba(230, 190, 255, 0.22)';
          for (let arm = 0; arm < 4; arm++) {
            const a = (arm * Math.PI) / 2;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const px = (lx: number, ly: number) => lx * ca - ly * sa;
            const py = (lx: number, ly: number) => lx * sa + ly * ca;
            ctx.beginPath();
            ctx.moveTo(px(halfThick, 0), py(halfThick, 0));
            ctx.lineTo(px(halfThick, -halfThick * 0.85), py(halfThick, -halfThick * 0.85));
            ctx.lineTo(px(halfLen - tip, -halfThick * 0.85), py(halfLen - tip, -halfThick * 0.85));
            ctx.lineTo(px(halfLen * 0.94, 0), py(halfLen * 0.94, 0));
            ctx.closePath();
            ctx.fill();
          }

          // Origami crease ribs
          ctx.strokeStyle = 'rgba(255, 240, 200, 0.34)';
          ctx.lineWidth = Math.max(1, rimPx * 0.38);
          const ribInner = halfThick * 1.08;
          ctx.beginPath();
          ctx.moveTo(-halfLen * 0.84, 0);
          ctx.lineTo(-ribInner, 0);
          ctx.moveTo(ribInner, 0);
          ctx.lineTo(halfLen * 0.84, 0);
          ctx.moveTo(0, -halfLen * 0.84);
          ctx.lineTo(0, -ribInner);
          ctx.moveTo(0, ribInner);
          ctx.lineTo(0, halfLen * 0.84);
          ctx.stroke();

          const starGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, halfThick * 1.65);
          starGlow.addColorStop(0, 'rgba(255, 224, 140, 0.44)');
          starGlow.addColorStop(0.55, 'rgba(230, 168, 255, 0.16)');
          starGlow.addColorStop(1, 'rgba(230, 168, 255, 0)');
          ctx.fillStyle = starGlow;
          ctx.beginPath();
          ctx.arc(0, 0, halfThick * 1.65, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.rotate(-h.angle);
          if (mat === 'cloud_block') {
            this.drawCuteEyes(
              ctx,
              0,
              0,
              Math.max(4, halfThick * 0.48),
              Math.max(2.2, halfThick * 0.3),
              0,
              0,
              blink,
              '#103D4F',
              palette.hazardAccent,
            );
          } else {
            const hubR = Math.max(3.5, halfThick * 0.65);
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = palette.hazardRim;
            ctx.lineWidth = Math.max(1.4, rimPx * 0.55);
            ctx.beginPath();
            ctx.arc(0, 0, hubR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
          break;
        }
      }

      ctx.restore();
    }
  }

  private drawShards(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    for (const s of state.shards) {
      if (s.collected) continue;
      if (s.x < state.cameraX - 40 || s.x > state.cameraX + TUNING.WORLD_WIDTH + 40) {
        continue;
      }
      const pos = worldToScreen(s.x, s.y, state.cameraX, layout, state.cameraY);
      const r =
        s.radius * layout.worldScale * (0.92 + 0.1 * Math.sin(state.simTimeS * 5 + s.pulsePhase));
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(state.simTimeS * 1.4 + s.pulsePhase);
      ctx.shadowColor = 'rgba(8, 18, 32, 0.45)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = palette.shardFill;
      ctx.strokeStyle = palette.shardRim;
      ctx.lineWidth = Math.max(1.5, 2 * layout.worldScale);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.72, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.72, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal glint
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.45);
      ctx.lineTo(r * 0.3, 0);
      ctx.lineTo(0, r * 0.45);
      ctx.lineTo(-r * 0.3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Original Glowing Crystal Lanterns (D017): faceted floating astral prism housing a tiny glowing Firefly Wisp.
   */
  private drawLanterns(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const lanterns = state.lanterns;
    if (!lanterns || lanterns.length === 0) return;

    for (const l of lanterns) {
      if (l.rescued) continue;
      if (l.x < state.cameraX - 80 || l.x > state.cameraX + TUNING.WORLD_WIDTH + 80) {
        continue;
      }
      const bobY = Math.sin(state.simTimeS * 3.1 + l.pulsePhase) * 6;
      const pos = worldToScreen(l.x, l.y + bobY, state.cameraX, layout, state.cameraY);
      const r = l.radius * layout.worldScale;
      const pulse = 0.8 + 0.2 * Math.sin(state.simTimeS * 5.2 + l.pulsePhase);

      ctx.save();
      ctx.translate(pos.x, pos.y);

      // Inviting rescue halo beacon
      ctx.strokeStyle = 'rgba(255, 240, 160, 0.36)';
      ctx.lineWidth = Math.max(1.2, 1.5 * layout.worldScale);
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.45 + 0.14 * pulse), 0, Math.PI * 2);
      ctx.stroke();

      // Translucent crystal lantern diamond shell with crisp dark-teal rim
      const shellGrad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      shellGrad.addColorStop(0, 'rgba(255, 250, 210, 0.55)');
      shellGrad.addColorStop(0.65, 'rgba(130, 238, 255, 0.24)');
      shellGrad.addColorStop(1, 'rgba(8, 22, 38, 0.65)');
      ctx.shadowColor = 'rgba(8, 18, 32, 0.45)';
      ctx.shadowBlur = 9;
      ctx.fillStyle = shellGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.8, 2.4 * layout.worldScale);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(r * 0.88, -r * 0.18);
      ctx.lineTo(r * 0.68, r * 0.85);
      ctx.lineTo(0, r * 1.12);
      ctx.lineTo(-r * 0.68, r * 0.85);
      ctx.lineTo(-r * 0.88, -r * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal lattice facets
      ctx.shadowBlur = 0;
      ctx.strokeStyle = palette.ribbonGlow;
      ctx.lineWidth = Math.max(1, 1.2 * layout.worldScale);
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(0, r * 1.12);
      ctx.moveTo(-r * 0.88, -r * 0.18);
      ctx.lineTo(r * 0.88, -r * 0.18);
      ctx.stroke();

      // Tiny trapped Firefly Wisp glowing inside
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#FFE885';
      ctx.beginPath();
      ctx.arc(0, r * 0.05, Math.max(2.6, r * 0.28 * pulse), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, r * 0.05, Math.max(1.4, r * 0.14), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Freed Firefly Wisp Companions orbiting alongside the traveler to the finish curtain (D017).
   */
  private drawWisps(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const wisps = state.wisps;
    if (!wisps || wisps.length === 0) return;

    for (const w of wisps) {
      const pos = worldToScreen(w.x, w.y, state.cameraX, layout, state.cameraY);
      const r = 6.5 * layout.worldScale;
      const flutter = Math.sin(state.simTimeS * 22 + w.orbitPhase) * 0.45;

      ctx.save();
      ctx.translate(pos.x, pos.y);

      // Soft drop-shadow + halo
      ctx.fillStyle = TUNING.RIBBON_DROP_SHADOW_COLOR;
      ctx.beginPath();
      ctx.arc(0, 1.5, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glowing wings
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.rotate(side * (0.45 + flutter));
        ctx.beginPath();
        ctx.ellipse(side * r * 0.85, -r * 0.35, r * 0.72, r * 0.34, side * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Luminous wisp body + core
      ctx.fillStyle = w.color;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Unmissable Full-Height Dimensional Light Curtain (D017: 100% vertical span, 0% portal-miss, 0.45s prism-burst).
   */
  private drawPortal(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const p = state.portal;
    if (p.x < state.cameraX - 240 || p.x > state.cameraX + TUNING.WORLD_WIDTH + 240) {
      return;
    }
    const { playfield, worldScale } = layout;
    const pos = worldToScreen(p.x, 0, state.cameraX, layout, state.cameraY);
    const sx = pos.x;
    const topY = playfield.y;
    const fullH = playfield.h;
    const burst = state.phase === 'warping' ? Math.sin(p.warpProgress * Math.PI) : 0;
    const curtainHalfW = (52 + burst * 210) * worldScale;

    ctx.save();

    // Soft full-height prismatic energy veil spanning 100% of vertical sky & stratosphere
    const veilGrad = ctx.createLinearGradient(sx - curtainHalfW, topY, sx + curtainHalfW, topY);
    const outerRgb = this.getRgbTuple(palette.portalOuter);
    veilGrad.addColorStop(0, `rgba(${outerRgb}, 0)`);
    veilGrad.addColorStop(0.35, `rgba(${outerRgb}, ${(0.24 + burst * 0.32).toFixed(3)})`);
    veilGrad.addColorStop(0.5, `rgba(255, 255, 255, ${(0.52 + burst * 0.42).toFixed(3)})`);
    veilGrad.addColorStop(0.65, `rgba(${outerRgb}, ${(0.24 + burst * 0.32).toFixed(3)})`);
    veilGrad.addColorStop(1, `rgba(${outerRgb}, 0)`);
    ctx.fillStyle = veilGrad;
    ctx.fillRect(sx - curtainHalfW, topY, curtainHalfW * 2, fullH);

    // Crisp luminous vertical light beam core (unmissable beacon line)
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 16 + burst * 22;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(3, (4.5 + burst * 8) * worldScale);
    ctx.beginPath();
    ctx.moveTo(sx, topY);
    ctx.lineTo(sx, topY + fullH);
    ctx.stroke();

    // Animated secondary prismatic shimmer threads flanking the finish curtain
    ctx.shadowBlur = 0;
    ctx.strokeStyle = palette.portalOuter;
    ctx.lineWidth = Math.max(1.5, 2 * worldScale);
    for (const side of [-1, 1] as const) {
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const frac = i / 18;
        const y = topY + frac * fullH;
        const wave = Math.sin(frac * 9 - state.simTimeS * 5.2 + side) * 6 * worldScale;
        const px = sx + side * (14 * worldScale + wave);
        if (i === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();
    }

    // Rising vertical prism motes along the curtain
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 12; i++) {
      const t = (state.simTimeS * 0.55 + i / 12) % 1;
      const my = topY + (1 - t) * fullH;
      const mx = sx + Math.sin(t * 14 + i * 1.7) * 18 * worldScale;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.85;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(1.5, 2.8 * worldScale), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawTravelerTrail(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const trail = state.particles.trail;
    if (trail.length < 2) return;

    const boost = state.particles.boostGlow;
    const boostColor = palette.hazardAccent;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const frac = i / trail.length;
      const a = worldToScreen(trail[i - 1].x, trail[i - 1].y, state.cameraX, layout, state.cameraY);
      const b = worldToScreen(trail[i].x, trail[i].y, state.cameraX, layout, state.cameraY);
      const localBoost = Math.max(boost * 0.7, trail[i].boost);
      ctx.globalAlpha = frac * frac * (0.34 + localBoost * 0.42);
      ctx.strokeStyle = localBoost > 0.18 ? boostColor : palette.travelerRing;
      ctx.lineWidth = Math.max(
        1.5,
        TUNING.TRAVELER_RADIUS * (1.15 + localBoost * 0.45) * layout.worldScale * frac,
      );
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Velocity-reactive speed streak lines during boost surge
    if (boost > 0.05) {
      const tr = state.traveler;
      const ix = tr.prevX + state.alpha * (tr.x - tr.prevX);
      const iy = tr.prevY + state.alpha * (tr.y - tr.prevY);
      const pos = worldToScreen(ix, iy, state.cameraX, layout, state.cameraY);
      const r = TUNING.TRAVELER_RADIUS * layout.worldScale;
      ctx.strokeStyle = boostColor;
      ctx.lineWidth = Math.max(1.4, 2.2 * layout.worldScale);
      for (const dy of [-0.9, 0, 0.9]) {
        const len = r * (2.6 + boost * 3.2) * (dy === 0 ? 1.25 : 0.85);
        ctx.globalAlpha = boost * (dy === 0 ? 0.78 : 0.52);
        ctx.beginPath();
        ctx.moveTo(pos.x - r * 0.8, pos.y + dy * r);
        ctx.lineTo(pos.x - r * 0.8 - len, pos.y + dy * r);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawTraveler(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const tr = state.traveler;
    const ix = tr.prevX + state.alpha * (tr.x - tr.prevX);
    const iy = tr.prevY + state.alpha * (tr.y - tr.prevY);
    const iAngle = tr.prevAngle + state.alpha * (tr.angle - tr.prevAngle);

    const hoverOffsetPx =
      state.phase === 'ready'
        ? Math.sin(state.simTimeS * 2.8) * 7 * layout.worldScale
        : 0;
    const pos = worldToScreen(ix, iy, state.cameraX, layout, state.cameraY);
    pos.y += hoverOffsetPx;
    const r = TUNING.TRAVELER_RADIUS * layout.worldScale;
    const boost = state.particles.boostGlow;

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // 54u Magnetic Shard Pickup Halo Pulse (continuous subtle glow in Bonus Rift, reactive pulse on pickup)
    const haloPulse = state.pickupHaloPulse ?? 0;
    if ((state.isBonusRift && state.phase === 'playing') || haloPulse > 0.02) {
      const magR = TUNING.SHARD_MAGNET_RADIUS_U * layout.worldScale;
      const haloAlpha = state.isBonusRift ? 0.24 + haloPulse * 0.36 : haloPulse * 0.44;
      ctx.save();
      ctx.strokeStyle = palette.shardRim;
      ctx.fillStyle = palette.shardFill;
      ctx.globalAlpha = haloAlpha * 0.14;
      ctx.beginPath();
      ctx.arc(0, 0, magR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = haloAlpha;
      ctx.lineWidth = Math.max(1.4, 2 * layout.worldScale);
      ctx.beginPath();
      ctx.arc(0, 0, magR * (0.94 + 0.06 * haloPulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (state.phase === 'ready') {
      const auraPulse = 0.5 + 0.5 * Math.sin(state.simTimeS * 3.2);
      ctx.save();
      ctx.strokeStyle = palette.travelerRing;
      ctx.globalAlpha = 0.16 + auraPulse * 0.2;
      ctx.lineWidth = Math.max(1.5, 2 * layout.worldScale);
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.55 + auraPulse * 0.28), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (tr.squash > 0.002) {
      ctx.rotate(tr.squashNormalAngle);
      ctx.scale(1 - tr.squash, 1 + tr.squash);
      ctx.rotate(-tr.squashNormalAngle);
    }

    const flowS = state.flowActiveS ?? 0;
    if (flowS > 0 && state.phase === 'playing') {
      const flowPulse = 0.5 + 0.5 * Math.sin(state.simTimeS * 12);
      ctx.save();
      ctx.strokeStyle = '#FFE885';
      ctx.globalAlpha = Math.min(0.85, flowS) * (0.45 + 0.25 * flowPulse);
      ctx.lineWidth = Math.max(2, r * 0.2);
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.42 + flowPulse * 0.14), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp dark drop-shadow ring (D017: rgba(8,18,32,0.45)) behind Astral Ring / skins on mid-tone skies
    ctx.save();
    ctx.strokeStyle = TUNING.RIBBON_DROP_SHADOW_COLOR;
    ctx.lineWidth = Math.max(4.4, r * 0.52);
    ctx.beginPath();
    ctx.arc(0, 1.5, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const boostRing = palette.hazardAccent;
    ctx.shadowColor = TUNING.RIBBON_DROP_SHADOW_COLOR;
    ctx.shadowBlur = 8 + boost * 6;

    switch (state.equippedSkin) {
      case 'cosmic_donut': {
        // Glazed nebula donut with luminous white rim & star sprinkles
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(3.2, r * 0.44);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle);
        ctx.strokeStyle = '#FF8AD4';
        ctx.lineWidth = Math.max(2, r * 0.26);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();

        const sprinkleColors = ['#FFF8D4', '#70F5FF', '#FFE680', '#FFFFFF'];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.fillStyle = sprinkleColors[i % sprinkleColors.length];
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, Math.max(1.4, r * 0.1), 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'neon_tire': {
        // Turquoise cyber-tread turbine wheel
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2.8, r * 0.38);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle);
        ctx.strokeStyle = '#4EFFCE';
        ctx.lineWidth = Math.max(1.8, r * 0.18);
        ctx.setLineDash([Math.max(3, r * 0.28), Math.max(2.5, r * 0.22)]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28);
          ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
          ctx.stroke();
        }
        ctx.fillStyle = '#4EFFCE';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2.2, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'prism_wheel': {
        // 8-facet iridescent crystal spinner inside luminous outer ring
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2.5, r * 0.34);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle);
        ctx.strokeStyle = '#FFD66E';
        ctx.fillStyle = 'rgba(255, 214, 110, 0.26)';
        ctx.lineWidth = Math.max(1.5, r * 0.14);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const rr = i % 2 === 0 ? r * 0.72 : r * 0.44;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, r * 0.18), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'star_halo': {
        // Celestial crown with orbiting star motes
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2.6, r * 0.34);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle);
        ctx.strokeStyle = '#FFE082';
        ctx.lineWidth = Math.max(1.5, r * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#FFE082';
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, Math.max(1.6, r * 0.13), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2.2, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'wisp_aurora': {
        ctx.strokeStyle = 'rgba(255, 232, 133, 0.42)';
        ctx.lineWidth = Math.max(3.6, r * 0.46);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2.5, r * 0.34);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle * 1.15);
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3;
          ctx.fillStyle = i === 0 ? '#9CF8FF' : '#FFE885';
          ctx.beginPath();
          ctx.arc(
            Math.cos(a) * r * 1.14,
            Math.sin(a) * r * 1.14,
            Math.max(2, r * 0.17),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#FFFDF0';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2.2, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'astral_ring':
      default: {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2.6, r * 0.35);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.rotate(iAngle);
        ctx.strokeStyle = boost > 0.2 ? boostRing : palette.travelerRing;
        ctx.lineWidth = Math.max(1.5, r * 0.16);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35);
          ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
          ctx.stroke();
        }

        ctx.fillStyle = palette.travelerCore;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, r * 0.19), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }

    ctx.restore();

    // Minimal Draw-The-Line floating +N airtime streak counter beside the traveler (D017)
    if (state.phase === 'playing' && state.airStreak >= 1) {
      const tagPx = Math.max(13, Math.round(r * 0.96));
      const tx = pos.x + r * 1.45;
      const ty = pos.y - r * 0.9;
      ctx.save();
      ctx.font = `900 ${tagPx}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, tagPx * 0.22);
      ctx.strokeStyle = 'rgba(4, 10, 20, 0.8)';
      const tag = `+${state.airStreak}`;
      ctx.strokeText(tag, tx, ty);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, tx, ty);
      ctx.restore();
    }
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    ctx.save();
    for (const r of state.particles.rings) {
      if (!r.active) continue;
      const t = r.age / r.maxAge;
      const ease = 1 - (1 - t) * (1 - t);
      const pos = worldToScreen(r.x, r.y, state.cameraX, layout, state.cameraY);
      const radius = (r.startR + (r.endR - r.startR) * ease) * layout.worldScale;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * (1 - t * 0.6));
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const p of state.particles.particles) {
      if (!p.active || p.space !== 'world') continue;
      const t = p.age / p.maxAge;
      const alpha = Math.max(0, 1 - t);
      const pos = worldToScreen(p.x, p.y, state.cameraX, layout, state.cameraY);
      const sz = p.size * layout.worldScale * (1 - t * 0.45);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.65, 0);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'fragment') {
        ctx.fillRect(-sz * 0.8, -sz * 0.35, sz * 1.6, sz * 0.7);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.2, sz * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pooled golden/cyan ribbon stardust flecks (Image 1 bioluminescent shimmer)
    const stardust = state.particles.ribbonStardust;
    if (stardust && stardust.length > 0) {
      for (const sd of stardust) {
        if (!sd.active) continue;
        const t = sd.age / sd.maxAge;
        const env = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;
        const twinkle = 0.55 + 0.45 * Math.sin(state.simTimeS * 8 + sd.twinklePhase);
        const alpha = Math.max(0, env * twinkle * 0.92);
        const pos = worldToScreen(sd.x, sd.y, state.cameraX, layout, state.cameraY);
        const sz = sd.size * layout.worldScale * (0.75 + 0.25 * (1 - t));

        if (this.sprites) {
          ctx.globalAlpha = alpha * 0.48;
          const halo = sz * 4.2;
          const orbSprite =
            sd.color === '#FFD670' || sd.color === '#FFF5D1' || sd.color === '#FFF8E2'
              ? this.sprites.goldBokehOrb
              : this.sprites.bokehOrb;
          ctx.drawImage(orbSprite, pos.x - halo, pos.y - halo, halo * 2, halo * 2);
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = sd.color;
        if (sd.isCross) {
          const r = sz * 1.45;
          const c = r * 0.22;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - r);
          ctx.quadraticCurveTo(pos.x + c, pos.y - c, pos.x + r, pos.y);
          ctx.quadraticCurveTo(pos.x + c, pos.y + c, pos.x, pos.y + r);
          ctx.quadraticCurveTo(pos.x - c, pos.y + c, pos.x - r, pos.y);
          ctx.quadraticCurveTo(pos.x - c, pos.y - c, pos.x, pos.y - r);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, Math.max(1, sz * 0.55), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const texts = state.particles.floatingTexts;
    let hasActive = false;
    for (const f of texts) {
      if (f.active) {
        hasActive = true;
        break;
      }
    }
    if (!hasActive) return;

    const fontPx = Math.max(14, Math.round(22 * layout.worldScale));
    ctx.save();
    ctx.font = `800 ${fontPx}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of texts) {
      if (!f.active) continue;
      const t = f.age / f.maxAge;
      const pop = t < 0.2 ? 0.7 + (t / 0.2) * 0.4 : 1.1 - (t - 0.2) * 0.12;
      const alpha = Math.max(0, 1 - Math.pow(t, 1.8));
      const pos = worldToScreen(f.x, f.y, state.cameraX, layout, state.cameraY);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(2.5, fontPx * 0.2);
      ctx.strokeStyle = 'rgba(5, 16, 28, 0.75)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawScreenConfetti(
    ctx: CanvasRenderingContext2D,
    stageRect: Rect,
    state: RenderState,
  ): void {
    let any = false;
    for (const p of state.particles.particles) {
      if (p.active && p.space === 'screen') {
        any = true;
        break;
      }
    }
    if (!any) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(stageRect.x, stageRect.y, stageRect.w, stageRect.h);
    ctx.clip();

    for (const p of state.particles.particles) {
      if (!p.active || p.space !== 'screen') continue;
      const t = p.age / p.maxAge;
      const alpha = t > 0.75 ? (1 - t) / 0.25 : 1;
      const flutter = Math.cos(p.tilt);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1, Math.max(0.24, Math.abs(flutter)));
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size * 0.75, -p.size * 0.34, p.size * 1.5, p.size * 0.68);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCursorEcho(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const echo = state.cursorEcho;
    if (!echo) return;
    const pos = worldToScreen(echo.worldX, echo.worldY, state.cameraX, layout, state.cameraY);
    const r = Math.max(5, (echo.drawing ? 10 : 13) * layout.worldScale);

    ctx.save();
    if (echo.drawing && state.strokeInkRemaining > 0.01) {
      // Subtle translucent track + bioluminescent radial ink-reserve arc showing discrete stroke length
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.ribbonShimmer;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(
        pos.x,
        pos.y,
        r,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * Math.max(0, Math.min(1, state.strokeInkRemaining)),
      );
      ctx.stroke();
    } else {
      ctx.strokeStyle = palette.ribbonPrimary;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.58;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = palette.ribbonGlow;
    ctx.globalAlpha = echo.drawing ? 0.95 : 0.65;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTelegraphs(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const rightEdgeWorld = state.cameraX + TUNING.WORLD_WIDTH;
    const leadDist = TUNING.BASE_VX * TUNING.TELEGRAPH_LEAD_S;
    const minSy = layout.playfield.y + 28;
    const maxSy = layout.playfield.y + layout.playfield.h - 42;

    for (const h of state.hazards) {
      const distAhead = h.x - h.width * 0.5 - rightEdgeWorld;
      const effLead = leadDist + Math.max(0, -h.vx) * TUNING.TELEGRAPH_LEAD_S;
      const maxWindow = h.kind === 'comet' ? effLead * 1.45 : effLead;
      if (distAhead <= 0 || distAhead > maxWindow) continue;

      let visualY = h.y;
      if (h.kind === 'stalactite') {
        const dir = h.anchorTop === false ? -1 : 1;
        visualY = h.y + dir * h.height * 0.5;
      } else if (h.kind === 'pendulum') {
        const dir = h.anchorTop === false ? -1 : 1;
        visualY = h.y + dir * Math.cos(h.angle) * h.height;
      }

      const urgency = Math.max(0, Math.min(1, 1 - distAhead / maxWindow));
      const sx = layout.playfield.x + layout.playfield.w - 16;
      const sy = Math.max(
        minSy,
        Math.min(maxSy, layout.playfield.y + (visualY - state.cameraY) * layout.worldScale),
      );
      const sz = 7.5 + urgency * 6;
      const flash = 0.68 + 0.32 * Math.sin(state.simTimeS * 16);

      ctx.save();
      if (h.kind === 'comet') {
        // Horizontal dashed trajectory telegraph beam across right side of playfield
        ctx.globalAlpha = 0.25 + urgency * 0.35;
        ctx.strokeStyle = palette.telegraphColor;
        ctx.lineWidth = Math.max(1.5, 2 * layout.worldScale);
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = state.simTimeS * 90;
        ctx.beginPath();
        ctx.moveTo(layout.playfield.x + layout.playfield.w * 0.45, sy);
        ctx.lineTo(sx - sz, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.translate(sx, sy);
      ctx.globalAlpha = flash;
      ctx.fillStyle = palette.telegraphColor;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sz * 0.65, 0);
      ctx.lineTo(-sz * 0.65, -sz * 0.65);
      ctx.lineTo(-sz * 0.65, sz * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawFlyingShards(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const items = state.flyingShards;
    if (!items || items.length === 0) return;
    const tPos = worldToScreen(state.traveler.x, state.traveler.y, state.cameraX, layout, state.cameraY);
    for (let i = 0; i < items.length; i++) {
      const fs = items[i];
      const pos = worldToScreen(fs.x, fs.y, state.cameraX, layout, state.cameraY);
      const sPos = worldToScreen(fs.startX, fs.startY, state.cameraX, layout, state.cameraY);
      const r = Math.max(4.5, 9 * (1 - fs.t * 0.35) * layout.worldScale);
      ctx.save();
      ctx.strokeStyle = fs.rim;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = Math.max(1.8, 3 * layout.worldScale);
      ctx.beginPath();
      ctx.moveTo(sPos.x + (pos.x - sPos.x) * 0.45, sPos.y + (pos.y - sPos.y) * 0.45);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();

      ctx.globalAlpha = 0.24;
      ctx.lineWidth = Math.max(1, 1.5 * layout.worldScale);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(tPos.x, tPos.y);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.translate(pos.x, pos.y);
      ctx.fillStyle = fs.value > 1 ? '#FFE885' : fs.color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.72, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.72, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawFlowSpeedlines(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
  ): void {
    const pf = layout.playfield;
    const strength = Math.min(1, state.flowActiveS ?? 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 232, 133, 0.32)';
    ctx.lineWidth = Math.max(1.2, 2 * layout.worldScale);
    ctx.globalAlpha = strength * 0.65;
    for (let i = 0; i < 6; i++) {
      const yFrac = i < 3 ? 0.1 + i * 0.055 : 0.72 + (i - 3) * 0.055;
      const y = pf.y + pf.h * yFrac;
      const phase = ((state.simTimeS * (2.6 + (i % 3) * 0.7) + i * 0.31) % 1);
      const len = pf.w * (0.12 + (i % 2) * 0.07);
      const xStart = pf.x + pf.w * (1.05 - phase * 1.2);
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(xStart + len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Minimal glowing top-edge altitude chevron when the orb soars above y = 0 into [-220u, 0] open sky (D016).
   */
  private drawOffscreenSkyChevron(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    if (state.phase === 'dead') return;
    const tr = state.traveler;
    const ix = tr.prevX + state.alpha * (tr.x - tr.prevX);
    const iy = tr.prevY + state.alpha * (tr.y - tr.prevY);
    const screenPt = worldToScreen(ix, iy, state.cameraX, layout, state.cameraY);
    if (screenPt.y >= layout.playfield.y + 8) return;

    const alt = Math.max(0, Math.min(1, -iy / Math.abs(TUNING.OPEN_SKY_MAX_Y)));
    const rawSx = layout.playfield.x + (ix - state.cameraX) * layout.worldScale;
    const sx = Math.max(
      layout.playfield.x + 18,
      Math.min(layout.playfield.x + layout.playfield.w - 18, rawSx),
    );
    const sy = layout.playfield.y + 14;
    const scale = 0.9 + 0.35 * alt;
    const pulse = 0.72 + 0.28 * Math.sin(state.simTimeS * 10);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = pulse;
    ctx.shadowColor = palette.ribbonGlow;
    ctx.shadowBlur = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer luminous glow chevron
    ctx.strokeStyle = palette.ribbonGlow;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-9, 5);
    ctx.lineTo(0, -4);
    ctx.lineTo(9, 5);
    ctx.stroke();

    // Crisp white inner double-chevron
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-9, 5);
    ctx.lineTo(0, -4);
    ctx.lineTo(9, 5);
    ctx.moveTo(-6, 10);
    ctx.lineTo(0, 4);
    ctx.lineTo(6, 10);
    ctx.stroke();
    ctx.restore();
  }

  private drawReadySkyTitle(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    _palette: RealmPalette,
  ): void {
    const { playfield } = layout;
    const cx = playfield.x + playfield.w * 0.5;
    const cy = playfield.y + playfield.h * 0.22;
    const maxW = playfield.w * 0.82;
    const titlePx = Math.max(18, Math.min(34, Math.round(playfield.w * 0.085)));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, titlePx * 0.16);
    ctx.strokeStyle = 'rgba(5, 14, 24, 0.72)';
    ctx.font = `900 ${titlePx}px system-ui, -apple-system, sans-serif`;
    const label = state.isBonusRift ? 'BONUS' : `LEVEL ${state.levelNumber}`;
    ctx.strokeText(label, cx, cy, maxW);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, cx, cy, maxW);
    ctx.restore();
  }

  /**
   * Bottom-Horizon Progress Bar tucked cleanly against the horizon strip so low-altitude
   * catch ribbons down to PAD_MAP_Y_MAX=964 stay visually clear. Features glowing 25%/50%/75% milestone pips.
   */
  private drawProgressBar(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const labelPx = Math.max(9, Math.min(12, Math.round(layout.playfield.w * 0.032)));
    const sideReserve = Math.max(38, Math.round(labelPx * 3.8));
    const barW = Math.max(56, Math.min(layout.playfield.w - sideReserve * 2, 300));
    const barH = 6;
    const barX = layout.playfield.x + (layout.playfield.w - barW) * 0.5;
    const barY = layout.playfield.y + layout.playfield.h - 13;
    const totalM = Math.max(100, state.levelLengthM);
    const progress = Math.max(0, Math.min(1, state.currentDistanceM / totalM));
    const pbFrac = Math.max(0, Math.min(1, state.pbDistanceM / totalM));

    ctx.save();

    ctx.font = `800 ${labelPx}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4, 10, 22, 0.86)';

    const labelY = barY + barH * 0.5;
    const pillH = labelPx + 6;
    ctx.fillStyle = 'rgba(4, 10, 22, 0.76)';
    const endLabel = `${totalM}m`;
    const startW = Math.ceil(ctx.measureText('0m').width) + 10;
    const endW = Math.ceil(ctx.measureText(endLabel).width) + 10;
    ctx.beginPath();
    ctx.roundRect(barX - 5 - startW, labelY - pillH * 0.5, startW, pillH, 999);
    ctx.roundRect(barX + barW + 5, labelY - pillH * 0.5, endW, pillH, 999);
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('0m', barX - 10, labelY);

    ctx.textAlign = 'left';
    ctx.fillText(endLabel, barX + barW + 10, labelY);

    // Track capsule (crisp dark cosmic track for clean contrast over velvety midnight sky)
    ctx.fillStyle = 'rgba(4, 10, 22, 0.76)';
    ctx.strokeStyle = 'rgba(176, 232, 255, 0.58)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();
    ctx.stroke();

    // Vivid bioluminescent progress fill
    const fillW = Math.max(4, barW * progress);
    const fillGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    fillGrad.addColorStop(0, palette.ribbonGlow);
    fillGrad.addColorStop(1, palette.hazardAccent);
    ctx.fillStyle = fillGrad;
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillW, barH, 4);
    ctx.fill();

    // Glowing 25% / 50% / 75% milestone diamonds (D012 Supersonic micro-reward progression)
    const midY = barY + barH * 0.5;
    for (const frac of [0.25, 0.5, 0.75] as const) {
      const mx = barX + barW * frac;
      const reached = progress >= frac;
      const r = reached ? 4.2 : 2.8;
      ctx.save();
      if (reached) {
        ctx.shadowColor = '#FFFFFF';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#FFFFFF';
      } else {
        ctx.fillStyle = 'rgba(200, 232, 255, 0.42)';
      }
      ctx.beginPath();
      ctx.moveTo(mx, midY - r);
      ctx.lineTo(mx + r, midY);
      ctx.lineTo(mx, midY + r);
      ctx.lineTo(mx - r, midY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Golden 3-point crown at Personal Best position
    if (pbFrac > 0.01) {
      this.drawGoldenCrown(ctx, barX + barW * pbFrac, barY + 2, 18);
    }

    // Crisp white/cyan location teardrop pin at live distance
    this.drawLocationPin(ctx, barX + barW * progress, barY + 2, palette.ribbonGlow);

    ctx.restore();
  }

  private drawLocationPin(
    ctx: CanvasRenderingContext2D,
    x: number,
    tipY: number,
    accentColor: string,
  ): void {
    ctx.save();
    ctx.translate(x, tipY);
    const r = 7;
    const cy = -13;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1D94B8';
    ctx.lineWidth = 1.4;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.95, -6, -r, cy - 2, 0, cy - r);
    ctx.bezierCurveTo(r, cy - 2, r * 0.95, -6, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(0, cy - 1, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGoldenCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    size: number,
  ): void {
    const hw = size * 0.5;
    const h = size * 0.72;
    ctx.save();
    ctx.translate(x, baseY);

    const goldGrad = ctx.createLinearGradient(0, -h, 0, 0);
    goldGrad.addColorStop(0, '#FFF199');
    goldGrad.addColorStop(0.55, '#FFC226');
    goldGrad.addColorStop(1, '#D9820B');

    ctx.fillStyle = goldGrad;
    ctx.strokeStyle = '#6E3B00';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-hw * 0.88, 0);
    ctx.lineTo(-hw, -h * 0.82);
    ctx.lineTo(-hw * 0.42, -h * 0.38);
    ctx.lineTo(0, -h);
    ctx.lineTo(hw * 0.42, -h * 0.38);
    ctx.lineTo(hw, -h * 0.82);
    ctx.lineTo(hw * 0.88, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Jewel dot + crown tip glints
    ctx.fillStyle = '#FF426E';
    ctx.beginPath();
    ctx.arc(0, -h * 0.28, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFF5B8';
    for (const [gx, gy] of [
      [-hw, -h * 0.82],
      [0, -h],
      [hw, -h * 0.82],
    ]) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPad(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    stageRect: Rect,
    state: RenderState,
    palette: RealmPalette,
  ): void {
    const { padSlot, padActive } = layout;

    ctx.save();
    // Hard clip to padSlot so pad text/trails never bleed into the playfield
    ctx.beginPath();
    ctx.rect(padSlot.x, padSlot.y, padSlot.w, padSlot.h);
    ctx.clip();

    // Calm neutral translucent deck backdrop under subtle horizon bar (keeps focus 100% on snake & traveler)
    ctx.fillStyle = 'rgba(28, 34, 42, 0.94)';
    ctx.fillRect(padSlot.x, padSlot.y, padSlot.w, padSlot.h);

    // Crisp solid dimensional horizon divider bar separating playfield from bottom drawing pad
    const isBottomPad = padSlot.y >= layout.playfield.y + layout.playfield.h - 2;
    if (isBottomPad) {
      const gapAbovePad = Math.max(4, padActive.y - padSlot.y - 1.5);
      const barH = Math.max(4, Math.min(7, gapAbovePad));
      const hx = stageRect.x;
      const hw = stageRect.w;

      ctx.fillStyle = palette.peakTop;
      ctx.fillRect(hx, padSlot.y, hw, barH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.fillRect(hx, padSlot.y, hw, 1.25);
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(padSlot.x + 1, padSlot.y + 1, padSlot.w - 2, padSlot.h - 2);
    }

    // Calm neutral translucent grey-slate glass pad frame (D018 clean contrast)
    const padFill = ctx.createLinearGradient(
      padActive.x,
      padActive.y,
      padActive.x,
      padActive.y + padActive.h,
    );
    padFill.addColorStop(0, 'rgba(66, 74, 84, 0.72)');
    padFill.addColorStop(1, 'rgba(48, 54, 62, 0.84)');
    ctx.fillStyle = padFill;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(padActive.x, padActive.y, padActive.w, padActive.h, 12);
    ctx.fill();
    ctx.stroke();

    // Clip interior pad effects strictly to rounded glass deck
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padActive.x, padActive.y, padActive.w, padActive.h, 12);
    ctx.clip();

    // Subtle top specular inner sheen
    const sheenGrad = ctx.createLinearGradient(0, padActive.y, 0, padActive.y + padActive.h * 0.24);
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(padActive.x, padActive.y, padActive.w, padActive.h * 0.24);

    // Subtle reference grid dots
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    for (let gx = 1; gx <= 3; gx++) {
      for (let gy = 1; gy <= 3; gy++) {
        const dx = padActive.x + (padActive.w * gx) / 4;
        const dy = padActive.y + (padActive.h * gy) / 4;
        ctx.beginPath();
        ctx.arc(dx, dy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft glowing white bokeh sparkles drifting around the finger/cursor inside the pad
    this.drawPadBokehSparkles(ctx, state);

    // Calligraphic tapered golden-cream & luminous brush streak following recent padInk points
    if (state.padInk.length >= 2) {
      this.drawPadCalligraphicInk(ctx, state.padInk, palette.ribbonGlow, palette.ribbonPrimary);
    }

    // Ready state: animated dashed sweeping U-curve + orbiting white orb + clear caption
    if (state.phase === 'ready') {
      const p0x = padActive.x + padActive.w * 0.16;
      const p0y = padActive.y + padActive.h * 0.34;
      const cpx = padActive.x + padActive.w * 0.5;
      const cpy = padActive.y + padActive.h * 0.92;
      const p1x = padActive.x + padActive.w * 0.84;
      const p1y = padActive.y + padActive.h * 0.34;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -state.simTimeS * 28;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(cpx, cpy, p1x, p1y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Orbiting pointer orb tracing the sweeping curve
      const t = (state.simTimeS * 0.65) % 1;
      const mt = 1 - t;
      const ox = mt * mt * p0x + 2 * mt * t * cpx + t * t * p1x;
      const oy = mt * mt * p0y + 2 * mt * t * cpy + t * t * p1y;

      if (this.sprites) {
        ctx.globalAlpha = 0.8;
        ctx.drawImage(this.sprites.bokehOrb, ox - 16, oy - 16, 32, 32);
      }
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Live cursor echo inside pad
    if (state.cursorEcho && (state.phase === 'playing' || state.phase === 'ready')) {
      if (this.sprites && state.cursorEcho.drawing) {
        ctx.globalAlpha = 0.65;
        ctx.drawImage(
          this.sprites.bokehOrb,
          state.cursorEcho.padX - 18,
          state.cursorEcho.padY - 18,
          36,
          36,
        );
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = state.cursorEcho.drawing ? '#FFFFFF' : 'rgba(255,255,255,0.62)';
      ctx.beginPath();
      ctx.arc(
        state.cursorEcho.padX,
        state.cursorEcho.padY,
        state.cursorEcho.drawing ? 5 : 3.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    ctx.restore(); // end rounded glass clip

    // Strictly bounded pad typography
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = padActive.x + padActive.w * 0.5;
    const cy = padActive.y + padActive.h * 0.5;
    const maxTextW = Math.max(80, padActive.w - 22);

    if (state.phase === 'dead' || state.phase === 'dying') {
      const retrySize = Math.max(15, Math.min(22, Math.floor(padActive.w * 0.075)));
      ctx.fillStyle = state.retryArmed ? '#FFFFFF' : 'rgba(255, 255, 255, 0.38)';
      ctx.font = `800 ${retrySize}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(state.retryArmed ? 'TAP TO RESTART' : '…', cx, cy, maxTextW);
    } else if (state.phase === 'complete') {
      const doneSize = Math.max(13, Math.min(18, Math.floor(padActive.w * 0.06)));
      ctx.fillStyle = 'rgba(232, 248, 255, 0.72)';
      ctx.font = `800 ${doneSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillText('PORTAL TRAVERSED ✦', cx, cy, maxTextW);
    }

    ctx.restore();
  }

  private drawPadBokehSparkles(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const sparkles = state.particles.padSparkles;
    if (sparkles.length === 0) return;

    ctx.save();
    for (const s of sparkles) {
      if (!s.active) continue;
      const t = s.age / s.maxAge;
      const env = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      const alpha = Math.max(0, s.alpha * 0.78 * env);
      const r = Math.max(1.1, Math.min(2.8, s.radius * 0.22 * (1 - t * 0.45)));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPadCalligraphicInk(
    ctx: CanvasRenderingContext2D,
    ink: readonly PadInkSample[],
    glowColor: string,
    coreColor: string,
  ): void {
    const n = ink.length;
    if (n < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer subtle mist glow pass
    for (let i = 1; i < n; i++) {
      const a = ink[i - 1];
      const b = ink[i];
      const life = Math.max(0, 1 - b.age / 0.55);
      const frac = i / n;
      ctx.globalAlpha = life * frac * 0.42;
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = Math.max(2, (1.8 + frac * 7.2) * life);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Crisp tapered luminous golden-ivory calligraphic core
    for (let i = 1; i < n; i++) {
      const a = ink[i - 1];
      const b = ink[i];
      const life = Math.max(0, 1 - b.age / 0.55);
      const frac = i / n;
      ctx.globalAlpha = life * (0.3 + 0.7 * frac);
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = Math.max(1, (0.9 + frac * 4.2) * life);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}
