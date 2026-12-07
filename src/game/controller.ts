import { CushionAudioEngine } from '../audio/engine.ts';
import {
  computeCameraFrame,
  computeLayout,
  mapPadPointerToWorld,
  pointInRect,
  type LayoutMetrics,
} from '../layout/viewport.ts';
import {
  createBonusRift,
  createLevel,
  type LevelDefinition,
} from '../physics/levels.ts';
import { RibbonStore } from '../physics/ribbon.ts';
import { stepPhysics } from '../physics/solver.ts';
import type { FireflyWisp, FlyingShard, TravelerState } from '../physics/types.ts';
import type { PlatformBridgeAdapter } from '../platform/bridge.ts';
import { ParticlePool } from '../render/particles.ts';
import { RiftlineRenderer, type PadInkSample } from '../render/renderer.ts';
import { TelemetryRecorder } from '../telemetry/recorder.ts';
import {
  getDimensionPalette,
  getSkinSpec,
  REALMS,
  SKINS,
  TUNING,
  type DimensionId,
  type SkinId,
} from '../tuning.ts';

export type GamePhase = 'ready' | 'playing' | 'warping' | 'dying' | 'dead' | 'complete';

export interface HudElements {
  canvas: HTMLCanvasElement;
  dialogRealmBadge: HTMLElement;
  shardCount: HTMLElement;
  shopBtn: HTMLButtonElement;
  muteBtn: HTMLButtonElement;
  pauseBtn: HTMLButtonElement;
  failCard: HTMLElement;
  failTitleSub: HTMLElement;
  failTitleMain: HTMLElement;
  failNewRecord: HTMLElement;
  failPb: HTMLElement;
  failWisps: HTMLElement;
  failJourneyFill: HTMLElement;
  failJourneyCrown: HTMLElement;
  failEmblemFrom: HTMLElement;
  failEmblemTo: HTMLElement;
  completeCard: HTMLElement;
  completeTitle: HTMLElement;
  completeStars: HTMLElement;
  completeShards: HTMLElement;
  completeWisps: HTMLElement;
  completeNextSkin: HTMLElement;
  completeNextSkinFill: HTMLElement;
  completeNextSkinLabel: HTMLElement;
  rewardedPanel: HTMLElement;
  multNeedle: HTMLElement;
  claimMultBtn: HTMLButtonElement;
  completeNextBtn: HTMLButtonElement;
  completeReplayBtn: HTMLButtonElement;
  pauseDialog: HTMLDialogElement;
  tabSkins: HTMLButtonElement;
  tabRealms: HTMLButtonElement;
  panelSkins: HTMLElement;
  panelRealms: HTMLElement;
  resumeBtn: HTMLButtonElement;
  shopWallet: HTMLElement;
  skinShopList: HTMLElement;
  realmList: HTMLElement;
  infiniteLoopBtn: HTMLButtonElement;
  qaUnlockBtn: HTMLButtonElement;
  handToggleBtn: HTMLButtonElement;
  exportTelemetryBtn: HTMLButtonElement;
}

function buildSkinPreviewSvg(skinId: SkinId): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('width', '34');
  svg.setAttribute('height', '34');
  svg.setAttribute('aria-hidden', 'true');

  const circle = (cx: number, cy: number, r: number, stroke: string, sw: number, fill = 'none') => {
    const el = document.createElementNS(ns, 'circle');
    el.setAttribute('cx', String(cx));
    el.setAttribute('cy', String(cy));
    el.setAttribute('r', String(r));
    el.setAttribute('stroke', stroke);
    el.setAttribute('stroke-width', String(sw));
    el.setAttribute('fill', fill);
    return el;
  };

  if (skinId === 'cosmic_donut') {
    svg.appendChild(circle(18, 18, 11.5, '#FFFFFF', 5));
    svg.appendChild(circle(18, 18, 11.5, '#FF8AD4', 3));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const dot = circle(18 + Math.cos(a) * 11.5, 18 + Math.sin(a) * 11.5, 1.4, 'none', 0, '#FFF8D4');
      svg.appendChild(dot);
    }
  } else if (skinId === 'neon_tire') {
    svg.appendChild(circle(18, 18, 12, '#FFFFFF', 4));
    const tread = circle(18, 18, 13, '#4EFFCE', 2);
    tread.setAttribute('stroke-dasharray', '4 3');
    svg.appendChild(tread);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', String(18 + Math.cos(a) * 4));
      l.setAttribute('y1', String(18 + Math.sin(a) * 4));
      l.setAttribute('x2', String(18 + Math.cos(a) * 10));
      l.setAttribute('y2', String(18 + Math.sin(a) * 10));
      l.setAttribute('stroke', '#4EFFCE');
      l.setAttribute('stroke-width', '1.8');
      svg.appendChild(l);
    }
    svg.appendChild(circle(18, 18, 3, 'none', 0, '#4EFFCE'));
  } else if (skinId === 'prism_wheel') {
    svg.appendChild(circle(18, 18, 12, '#FFFFFF', 3.6));
    const pts: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? 10 : 5.5;
      pts.push(`${(18 + Math.cos(a) * rad).toFixed(1)},${(18 + Math.sin(a) * rad).toFixed(1)}`);
    }
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', pts.join(' '));
    poly.setAttribute('fill', 'rgba(255,214,110,0.32)');
    poly.setAttribute('stroke', '#FFD66E');
    poly.setAttribute('stroke-width', '1.8');
    svg.appendChild(poly);
    svg.appendChild(circle(18, 18, 2.5, 'none', 0, '#FFFFFF'));
  } else if (skinId === 'star_halo') {
    svg.appendChild(circle(18, 18, 11.5, '#FFFFFF', 3.5));
    svg.appendChild(circle(18, 18, 7.5, '#FFE082', 1.8));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      svg.appendChild(circle(18 + Math.cos(a) * 15, 18 + Math.sin(a) * 15, 2, 'none', 0, '#FFE082'));
    }
    svg.appendChild(circle(18, 18, 2.8, 'none', 0, '#FFFFFF'));
  } else if (skinId === 'wisp_aurora') {
    svg.appendChild(circle(18, 18, 12.5, 'rgba(255, 232, 133, 0.35)', 5));
    svg.appendChild(circle(18, 18, 12, '#FFFFFF', 3.6));
    svg.appendChild(circle(18, 18, 8.2, '#FFE885', 1.6));
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
      svg.appendChild(
        circle(
          18 + Math.cos(a) * 14.5,
          18 + Math.sin(a) * 14.5,
          2.1,
          'none',
          0,
          i === 0 ? '#9CF8FF' : '#FFE885',
        ),
      );
    }
    svg.appendChild(circle(18, 18, 2.8, 'none', 0, '#FFFDF0'));
  } else {
    svg.appendChild(circle(18, 18, 12, '#FFFFFF', 4));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', String(18 + Math.cos(a) * 5));
      l.setAttribute('y1', String(18 + Math.sin(a) * 5));
      l.setAttribute('x2', String(18 + Math.cos(a) * 10));
      l.setAttribute('y2', String(18 + Math.sin(a) * 10));
      l.setAttribute('stroke', '#9CEBFF');
      l.setAttribute('stroke-width', '2');
      svg.appendChild(l);
    }
    svg.appendChild(circle(18, 18, 2.8, 'none', 0, '#FFFFFF'));
  }
  return svg;
}

export class RiftlineController {
  private readonly bridge: PlatformBridgeAdapter;
  private readonly audio: CushionAudioEngine;
  private readonly renderer = new RiftlineRenderer();
  private readonly particles = new ParticlePool();
  private readonly ribbon = new RibbonStore();
  private readonly telemetry: TelemetryRecorder;
  private readonly hud: HudElements;
  private readonly ctx: CanvasRenderingContext2D;

  private layout: LayoutMetrics;
  private levelNumber = 1;
  private isBonusRift = false;
  private pendingBonusAfterLevel: number | null = null;
  private level: LevelDefinition;
  private traveler: TravelerState;
  private phase: GamePhase = 'ready';

  private rafId: number | null = null;
  private lastTimestampMs: number | null = null;
  private accumulator = 0;
  private simTimeS = 0;
  private trailTick = 0;

  // Juice, Micro-Rewards (D012) & Retry/Monetization Guards (D013)
  private hitStopRemainingS = 0;
  private shakeRemainingS = 0;
  private deathTimestampMs = 0;
  private deathPointerStillDown = false;
  private newRecordThisRun = false;
  private shardsCollected = 0;
  private wispsRescued = 0;
  private wisps: FireflyWisp[] = [];
  private flyingShards: FlyingShard[] = [];
  private nextFlyingShardId = 1;
  private flowCharge = 0;
  private flowActiveS = 0;
  private cameraY = 0;
  private cameraZoom = 1;
  private pickupHaloPulse = 0;
  private lastMilestoneTier: 0 | 1 | 2 | 3 = 0;
  private airborneTimeS = 0;
  private liveAirStreak = 0;
  private nearMissAwarded: Set<string> = new Set();
  private sessionRetries = 0;

  // Rewarded ad multiplier state (strictly gated on REWARDED_STATE_CHANGED === 'rewarded')
  private multPhase = 0;
  private multSlotIndex = 2;
  private multLocked = false;
  private rewardedClaimed = false;
  private runBaseShardsForReward = 0;

  // Synchronized 120Hz pointer smoothing
  private activePointerId: number | null = null;
  private rawPadTarget: { x: number; y: number } | null = null;
  private smoothedPadPos: { x: number; y: number } | null = null;
  private prevMappedWorldY: number | null = null;
  private smoothedDrawVy = 0;
  private padInk: PadInkSample[] = [];
  private cursorEcho: {
    worldX: number;
    worldY: number;
    padX: number;
    padY: number;
    drawing: boolean;
  } | null = null;
  private lastPadClientPos: { x: number; y: number; tMs: number } | null = null;

  private userPaused = false;
  private platformPaused = false;
  private qaUnlockAll = false;
  private activeMenuTab: 'skins' | 'realms' = 'realms';

  constructor(
    bridge: PlatformBridgeAdapter,
    audio: CushionAudioEngine,
    hud: HudElements,
    telemetryEnabled: boolean,
  ) {
    this.bridge = bridge;
    this.audio = audio;
    this.hud = hud;
    this.telemetry = new TelemetryRecorder(telemetryEnabled);

    const ctx = hud.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('HTML5 2D Canvas context unavailable');
    this.ctx = ctx;

    const save = bridge.getSave();
    this.levelNumber = Math.max(1, save.currentLevel || 1);

    this.layout = computeLayout(
      window.innerWidth,
      window.innerHeight,
      save.settings.leftHandPad,
    );
    this.applyCanvasSize();

    this.level = createLevel(this.levelNumber);
    this.traveler = this.createInitialTraveler();

    this.wireEvents();
    this.syncHudButtons();
    this.renderShopAndRealms();
  }

  private get isPaused(): boolean {
    return this.userPaused || this.platformPaused;
  }

  private createInitialTraveler(): TravelerState {
    return {
      x: this.level.spawnX,
      y: this.level.spawnY,
      vx: TUNING.LAUNCH_START_VX,
      vy: 0,
      prevX: this.level.spawnX,
      prevY: this.level.spawnY,
      angle: 0,
      prevAngle: 0,
      omega: TUNING.LAUNCH_START_VX / TUNING.TRAVELER_RADIUS,
      squash: 0,
      squashNormalAngle: 0,
      grounded: false,
      lastContactTimeS: -10,
    };
  }

  private getCurrentLevelPbM(): number {
    if (this.isBonusRift) return this.level.lengthM;
    const save = this.bridge.getSave();
    if (this.levelNumber <= TUNING.HANDCRAFTED_LEVEL_COUNT) {
      return save.levelPb[this.levelNumber - 1] ?? 0;
    }
    return this.levelNumber === save.infiniteBestLevel ? save.infiniteCurrentPbM : 0;
  }

  private setCurrentLevelPbM(distM: number): void {
    if (this.isBonusRift) return;
    const clamped = Number(Math.max(0, Math.min(this.level.lengthM, distM)).toFixed(1));
    this.bridge.updateSave((d) => {
      if (this.levelNumber <= TUNING.HANDCRAFTED_LEVEL_COUNT) {
        const idx = this.levelNumber - 1;
        if (clamped > (d.levelPb[idx] ?? 0)) d.levelPb[idx] = clamped;
      } else {
        if (this.levelNumber > d.infiniteBestLevel) {
          d.infiniteBestLevel = this.levelNumber;
          d.infiniteCurrentPbM = clamped;
        } else if (this.levelNumber === d.infiniteBestLevel && clamped > d.infiniteCurrentPbM) {
          d.infiniteCurrentPbM = clamped;
        }
      }
    }, true);
  }

  getStateSnapshot() {
    const cam = computeCameraFrame(this.traveler.x, this.traveler.y, this.cameraZoom, this.layout);
    return {
      phase: this.phase,
      levelNumber: this.levelNumber,
      dimensionId: this.level.dimensionId,
      isBonusRift: this.isBonusRift,
      levelLengthM: this.level.lengthM,
      distanceM: Number((this.traveler.x / TUNING.UNITS_PER_METER).toFixed(2)),
      travelerX: this.traveler.x,
      travelerY: this.traveler.y,
      cameraX: Number(cam.cameraX.toFixed(1)),
      cameraY: Number(this.cameraY.toFixed(1)),
      cameraZoom: Number(this.cameraZoom.toFixed(3)),
      visibleWorldW: Number(cam.visibleWorldW.toFixed(1)),
      effectiveScale: Number(cam.effectiveScale.toFixed(4)),
      cursorEcho: this.cursorEcho ? { ...this.cursorEcho } : null,
      shardsCollected: this.shardsCollected,
      wispsRescued: this.wispsRescued,
      lanternCount: this.level.lanterns.length,
      sessionRetries: this.sessionRetries,
      equippedSkin: this.bridge.getSave().equippedSkin,
      paused: this.isPaused,
      layout: this.layout,
      canvasWidth: this.hud.canvas.width,
      canvasHeight: this.hud.canvas.height,
      save: this.bridge.getSave(),
      bootTrace: [...this.bridge.bootTrace],
      telemetryRuns: this.telemetry.getRuns().length,
    };
  }

  /** Step 5 & 6 of 7-step boot: build initial world, render first playable frame, then start loop. */
  start(): void {
    this.loadLevel(this.levelNumber, null, true, false);
    this.renderFrame();
    this.bridge.recordBootStep('6:first_playable_frame');
    this.rafId = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.dispose();
  }

  private resetAccumulator(): void {
    this.accumulator = 0;
    this.lastTimestampMs = null;
  }

  /** Public QA/UI entry point to load any handcrafted (1..20), procedural (21+), or Bonus Rift level. */
  loadLevel(
    levelNum: number,
    retryLatencyMs: number | null = null,
    stayReady = false,
    bonusRift = false,
  ): void {
    this.levelNumber = Math.max(1, Math.floor(levelNum));
    this.isBonusRift = bonusRift;
    this.level = bonusRift ? createBonusRift(this.levelNumber) : createLevel(this.levelNumber);

    if (!bonusRift) {
      this.bridge.updateSave((d) => {
        d.currentLevel = this.levelNumber;
      }, false);
    }

    this.traveler = this.createInitialTraveler();
    this.ribbon.reset();
    this.particles.reset();
    this.padInk = [];
    this.simTimeS = 0;
    this.trailTick = 0;
    this.hitStopRemainingS = 0;
    this.shakeRemainingS = 0;
    this.shardsCollected = 0;
    this.wispsRescued = 0;
    this.wisps = [];
    this.flyingShards = [];
    this.flowCharge = 0;
    this.flowActiveS = 0;
    this.cameraY = 0;
    this.cameraZoom = 1;
    this.pickupHaloPulse = 0;
    this.lastMilestoneTier = 0;
    this.airborneTimeS = 0;
    this.liveAirStreak = 0;
    this.nearMissAwarded.clear();
    this.newRecordThisRun = false;
    this.multPhase = 0;
    this.multSlotIndex = 2;
    this.multLocked = false;
    this.rewardedClaimed = false;
    this.runBaseShardsForReward = 0;

    this.activePointerId = null;
    this.rawPadTarget = null;
    this.smoothedPadPos = null;
    this.prevMappedWorldY = null;
    this.smoothedDrawVy = 0;
    this.deathPointerStillDown = false;
    this.phase = stayReady ? 'ready' : 'playing';
    this.resetAccumulator();

    this.audio.setDimension(this.level.dimensionId as DimensionId, undefined, bonusRift);
    this.audio.setProgress(0);
    this.audio.setMusicMode(stayReady ? 'ready' : 'playing');
    this.audio.setStrokeVelocity(0);

    this.hud.failCard.hidden = true;
    this.hud.failWisps.hidden = true;
    this.hud.completeCard.hidden = true;
    this.hud.completeWisps.hidden = true;
    this.hud.completeNextSkin.hidden = true;
    this.syncHudLabels();
    this.syncHudButtons();
    this.renderShopAndRealms();

    if (!stayReady) {
      this.telemetry.startRun(
        this.levelNumber,
        this.level.dimensionId,
        this.level.lengthM,
        this.layout.viewportW,
        this.layout.viewportH,
        this.layout.mode,
        retryLatencyMs,
      );
    }
  }

  enterBonusRift(afterLevel = this.levelNumber): void {
    this.loadLevel(afterLevel, null, false, true);
  }

  private beginRunFromReady(): void {
    if (this.phase !== 'ready') return;
    this.phase = 'playing';
    this.audio.setMusicMode('playing');
    this.resetAccumulator();
    this.telemetry.startRun(
      this.levelNumber,
      this.level.dimensionId,
      this.level.lengthM,
      this.layout.viewportW,
      this.layout.viewportH,
      this.layout.mode,
      null,
    );
  }

  private handleResize = (): void => {
    this.layout = computeLayout(
      window.innerWidth,
      window.innerHeight,
      this.bridge.getSave().settings.leftHandPad,
    );
    this.applyCanvasSize();
    this.renderFrame();
  };

  private applyCanvasSize(): void {
    const { viewportW, viewportH, dpr } = this.layout;
    this.hud.canvas.style.width = `${viewportW}px`;
    this.hud.canvas.style.height = `${viewportH}px`;
    this.hud.canvas.width = Math.round(viewportW * dpr);
    this.hud.canvas.height = Math.round(viewportH * dpr);
  }

  private wireEvents(): void {
    window.addEventListener('resize', this.handleResize);

    this.bridge.subscribe({
      onAudioEnabledChange: (enabled) => {
        this.audio.setPlatformAudioEnabled(enabled);
        this.syncHudButtons();
      },
      onPauseChange: (paused) => {
        this.platformPaused = paused;
        this.audio.setPaused(this.isPaused);
        this.resetAccumulator();
        if (paused && this.activePointerId !== null) {
          this.ribbon.endStroke();
          this.activePointerId = null;
          this.rawPadTarget = null;
          this.smoothedPadPos = null;
          this.audio.setStrokeVelocity(0);
        }
      },
    });

    const unlockOnce = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('pointerup', unlockOnce, { passive: true });
    window.addEventListener('click', unlockOnce, { passive: true });

    const canvas = this.hud.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('pointerleave', () => {
      if (this.activePointerId === null) {
        this.cursorEcho = null;
      }
    });

    this.hud.muteBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.bridge.setAudioEnabled(!this.bridge.isAudioEnabled);
      this.syncHudButtons();
    });

    this.hud.shopBtn.addEventListener('click', () => {
      this.openPauseDialog('skins');
    });

    this.hud.pauseBtn.addEventListener('click', () => {
      this.openPauseDialog('realms');
    });

    this.hud.tabSkins.addEventListener('click', () => {
      this.setMenuTab('skins');
    });

    this.hud.tabRealms.addEventListener('click', () => {
      this.setMenuTab('realms');
    });

    this.hud.qaUnlockBtn.addEventListener('click', () => {
      this.qaUnlockAll = !this.qaUnlockAll;
      this.hud.qaUnlockBtn.setAttribute('aria-pressed', String(this.qaUnlockAll));
      this.hud.qaUnlockBtn.textContent = this.qaUnlockAll
        ? 'QA Preview: Unlock All Realms (On)'
        : 'QA Preview: Unlock All Realms (Off)';
      this.renderShopAndRealms();
    });

    this.hud.pauseDialog.addEventListener('close', () => {
      this.hud.pauseDialog.returnValue = '';
      this.userPaused = false;
      this.audio.setPaused(this.isPaused);
      this.resetAccumulator();
    });

    this.hud.resumeBtn.addEventListener('click', () => {
      if (this.hud.pauseDialog.open) this.hud.pauseDialog.close('resume');
    });

    this.hud.handToggleBtn.addEventListener('click', () => {
      const next = !this.bridge.getSave().settings.leftHandPad;
      this.bridge.updateSave((d) => {
        d.settings.leftHandPad = next;
      }, true);
      this.handleResize();
      this.syncHudButtons();
    });

    this.hud.infiniteLoopBtn.addEventListener('click', () => {
      const save = this.bridge.getSave();
      const canInfinite = this.qaUnlockAll || save.highestUnlockedLevel > TUNING.HANDCRAFTED_LEVEL_COUNT;
      if (!canInfinite) return;
      if (this.hud.pauseDialog.open) this.hud.pauseDialog.close('infinite');
      const target = Math.max(21, save.infiniteBestLevel);
      this.loadLevel(target, null, true, false);
    });

    this.hud.exportTelemetryBtn.addEventListener('click', () => {
      this.telemetry.downloadJson();
    });

    this.hud.claimMultBtn.addEventListener('click', () => {
      if (this.phase !== 'complete' || this.multLocked || this.rewardedClaimed) return;
      const mult = TUNING.REWARDED_MULTIPLIERS[this.multSlotIndex] ?? 2;
      this.multLocked = true;
      this.hud.claimMultBtn.disabled = true;
      this.hud.claimMultBtn.textContent = 'Opening Rewarded Ad…';

      const started = this.bridge.requestRewarded(
        'portal_multiplier',
        () => {
          // Strictly gated on REWARDED_STATE_CHANGED === 'rewarded'
          this.rewardedClaimed = true;
          const bonus = this.runBaseShardsForReward * Math.max(1, mult - 1);
          this.bridge.updateSave((d) => {
            d.totalShards += bonus;
          }, true);
          const totalEarned = this.runBaseShardsForReward * mult;
          this.hud.completeShards.textContent = `◆ +${totalEarned} (×${mult})`;
          this.hud.claimMultBtn.textContent = `×${mult} Claimed`;
          this.syncHudLabels();
          this.renderShopAndRealms();
        },
        (rewarded) => {
          if (!rewarded) {
            this.multLocked = false;
            this.hud.claimMultBtn.disabled = false;
            this.hud.claimMultBtn.textContent = `×${TUNING.REWARDED_MULTIPLIERS[this.multSlotIndex]} · Ad`;
          }
        },
      );

      if (!started) {
        this.multLocked = false;
        this.hud.claimMultBtn.disabled = false;
      }
    });

    this.hud.completeNextBtn.addEventListener('click', () => {
      const goBonus = this.pendingBonusAfterLevel !== null;
      const nextNum = goBonus ? this.pendingBonusAfterLevel! : this.levelNumber + 1;
      this.pendingBonusAfterLevel = null;
      // Natural portal transition -> delegate interstitial timing to Playgama Bridge; start hovering until first touch
      this.bridge.requestInterstitial(() => {
        this.loadLevel(nextNum, null, true, goBonus);
      });
    });

    this.hud.completeReplayBtn.addEventListener('click', () => {
      this.pendingBonusAfterLevel = null;
      this.bridge.requestInterstitial(() => {
        this.loadLevel(this.levelNumber, null, true, this.isBonusRift);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.hud.pauseDialog.open) return;
        if (this.phase === 'playing') this.openPauseDialog();
      } else if (this.bridge.mockMode && e.key.toLowerCase() === 'p') {
        this.bridge.setPaused(!this.bridge.isPaused);
      } else if (this.bridge.mockMode && e.key.toLowerCase() === 'm') {
        this.bridge.setAudioEnabled(!this.bridge.isAudioEnabled);
      }
    });
  }

  private setMenuTab(tab: 'skins' | 'realms'): void {
    this.activeMenuTab = tab;
    const isSkins = tab === 'skins';
    this.hud.tabSkins.setAttribute('aria-selected', String(isSkins));
    this.hud.tabRealms.setAttribute('aria-selected', String(!isSkins));
    this.hud.panelSkins.hidden = !isSkins;
    this.hud.panelRealms.hidden = isSkins;
  }

  private openPauseDialog(tab: 'skins' | 'realms' = this.activeMenuTab): void {
    this.setMenuTab(tab);
    if (this.hud.pauseDialog.open) return;
    this.userPaused = true;
    this.audio.setPaused(true);
    this.resetAccumulator();
    if (this.activePointerId !== null) {
      this.ribbon.endStroke();
      this.activePointerId = null;
      this.rawPadTarget = null;
      this.smoothedPadPos = null;
      this.audio.setStrokeVelocity(0);
    }
    this.syncHudButtons();
    this.renderShopAndRealms();
    this.hud.pauseDialog.showModal();
  }

  private renderShopAndRealms(): void {
    const save = this.bridge.getSave();
    this.hud.shopWallet.textContent = `◆ ${save.totalShards}`;

    this.hud.skinShopList.innerHTML = '';
    const wispCount = save.totalWispsRescued ?? 0;
    for (const skin of SKINS) {
      const unlocked = save.unlockedSkins.includes(skin.id);
      const equipped = save.equippedSkin === skin.id;
      const isWispUnlock = skin.id === 'wisp_aurora';
      const canBuy = !unlocked && !isWispUnlock && save.totalShards >= skin.cost;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin-card';
      btn.dataset.equipped = String(equipped);
      btn.disabled = !unlocked && !canBuy;

      const preview = document.createElement('span');
      preview.className = 'skin-preview';
      preview.appendChild(buildSkinPreviewSvg(skin.id));

      const info = document.createElement('span');
      info.className = 'skin-info';
      const nameEl = document.createElement('span');
      nameEl.className = 'skin-name';
      nameEl.textContent = skin.name;
      const tagEl = document.createElement('span');
      tagEl.className = 'skin-tagline';
      tagEl.textContent = skin.tagline;
      info.append(nameEl, tagEl);

      const right = document.createElement('span');
      right.className = 'skin-card-meta';
      right.textContent = equipped
        ? 'EQUIPPED'
        : unlocked
          ? 'EQUIP'
          : isWispUnlock
            ? `✦ ${Math.min(wispCount, TUNING.WISP_SKIN_UNLOCK_COUNT)}/${TUNING.WISP_SKIN_UNLOCK_COUNT}`
            : `◆ ${skin.cost}`;

      btn.append(preview, info, right);
      btn.addEventListener('click', () => {
        this.handleSkinAction(skin.id);
      });
      this.hud.skinShopList.appendChild(btn);
    }

    this.hud.realmList.innerHTML = '';
    for (const realm of REALMS) {
      const stars = save.levelStars[realm.levelId - 1] ?? 0;
      const isUnlocked = realm.levelId <= save.highestUnlockedLevel;
      const canPlay = isUnlocked || this.qaUnlockAll;
      const isActive = !this.isBonusRift && this.levelNumber === realm.levelId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'realm-btn';
      btn.dataset.active = String(isActive);
      btn.dataset.locked = String(!canPlay);
      btn.disabled = !canPlay;
      btn.title = `L${realm.levelId} · ${realm.name} (D${realm.dimensionId})`;

      const swatch = document.createElement('span');
      swatch.className = 'realm-swatch';
      swatch.style.background = `linear-gradient(90deg, ${realm.bgBottom} 0%, ${realm.hazardRim} 100%)`;

      const lbl = document.createElement('span');
      lbl.textContent = `L${realm.levelId} · D${realm.dimensionId}`;

      const st = document.createElement('span');
      st.className = 'realm-stars';
      st.textContent =
        stars > 0
          ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
          : isUnlocked
            ? 'OPEN'
            : this.qaUnlockAll
              ? 'QA PREVIEW'
              : '🔒';

      btn.append(swatch, lbl, st);
      btn.addEventListener('click', () => {
        if (!canPlay) return;
        if (this.hud.pauseDialog.open) this.hud.pauseDialog.close('realm');
        this.loadLevel(realm.levelId, null, true, false);
      });
      this.hud.realmList.appendChild(btn);
    }

    const canInfinite = this.qaUnlockAll || save.highestUnlockedLevel > TUNING.HANDCRAFTED_LEVEL_COUNT;
    this.hud.infiniteLoopBtn.disabled = !canInfinite;
    this.hud.infiniteLoopBtn.textContent = canInfinite
      ? `Infinite Astral Loop (Best: L${save.infiniteBestLevel} · Clears: ${save.infiniteClears})`
      : 'Infinite Astral Loop (Unlock at L20) 🔒';
  }

  private handleSkinAction(skinId: SkinId): void {
    const spec = getSkinSpec(skinId);
    const save = this.bridge.getSave();
    const unlocked = save.unlockedSkins.includes(skinId);

    if (unlocked) {
      this.bridge.updateSave((d) => {
        d.equippedSkin = skinId;
      }, true);
    } else if (skinId !== 'wisp_aurora' && save.totalShards >= spec.cost) {
      this.bridge.updateSave((d) => {
        d.totalShards -= spec.cost;
        if (!d.unlockedSkins.includes(skinId)) d.unlockedSkins.push(skinId);
        d.equippedSkin = skinId;
      }, true);
      this.audio.triggerShard();
    }
    this.syncHudLabels();
    this.renderShopAndRealms();
    this.renderFrame();
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isPaused) return;
    this.audio.unlock();
    const rect = this.hud.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const nowMs = performance.now();

    // Accidental Retry Guard (§7.4): fresh pointerdown >= 300ms after death
    if (this.phase === 'dead') {
      if (!this.deathPointerStillDown && nowMs - this.deathTimestampMs >= TUNING.RETRY_ARM_DELAY_MS) {
        if (pointInRect(x, y, this.layout.padSlot)) {
          const t0 = performance.now();
          this.audio.duckCrashEcho();
          this.sessionRetries++;
          const launchRetry = () => {
            this.loadLevel(this.levelNumber, 0, true, this.isBonusRift);
            this.telemetry.setCurrentRetryLatency(Math.round(performance.now() - t0));
          };
          // Interstitials NEVER fire on first 3 retries (D013)
          if (this.sessionRetries > TUNING.INTERSTITIAL_MIN_RETRIES) {
            this.bridge.requestInterstitial(launchRetry);
          } else {
            launchRetry();
          }
          return;
        }
      }
      return;
    }

    if (this.phase !== 'ready' && this.phase !== 'playing') return;

    const cam = computeCameraFrame(this.traveler.x, this.traveler.y, this.cameraZoom, this.layout);
    const mapped = mapPadPointerToWorld(
      x,
      y,
      this.traveler.x,
      this.layout,
      this.cameraY,
      this.cameraZoom,
      cam.cameraX,
    );
    const allowDraw =
      mapped.inPadSlot ||
      (TUNING.ENABLE_DIRECT_MOUSE_DRAW && e.pointerType === 'mouse' && mapped.inPlayfield);
    if (!allowDraw) return;

    if (this.phase === 'ready') {
      this.beginRunFromReady();
    }

    this.telemetry.recordPointerType(e.pointerType || 'mouse');
    this.activePointerId = e.pointerId;
    try {
      this.hud.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic test events may lack pointer capture
    }

    this.rawPadTarget = { x, y };
    this.smoothedPadPos = { x, y };
    this.prevMappedWorldY = mapped.worldY;
    this.smoothedDrawVy = 0;
    this.ribbon.beginStroke({ x: mapped.worldX, y: mapped.worldY }, { x, y }, nowMs);
    this.pushPadInk(x, y);
    this.particles.spawnPadSparkle(x, y);
    this.cursorEcho = { worldX: mapped.worldX, worldY: mapped.worldY, padX: x, padY: y, drawing: true };
    this.lastPadClientPos = { x, y, tMs: nowMs };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.isPaused) return;
    const rect = this.hud.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (this.activePointerId === e.pointerId && this.phase === 'playing') {
      const nowMs = performance.now();
      this.rawPadTarget = { x, y };
      if (this.ribbon.isStrokeActive()) {
        this.pushPadInk(x, y);
        this.particles.spawnPadSparkle(x, y);

        if (this.lastPadClientPos) {
          const dtS = Math.max(0.004, (nowMs - this.lastPadClientPos.tMs) / 1000);
          const speedPx = Math.hypot(x - this.lastPadClientPos.x, y - this.lastPadClientPos.y) / dtS;
          this.audio.setStrokeVelocity(Math.min(1, speedPx / 1200));
        }
      } else {
        this.audio.setStrokeVelocity(0);
      }
      this.lastPadClientPos = { x, y, tMs: nowMs };
    } else if (this.phase === 'ready' || this.phase === 'playing') {
      const cam = computeCameraFrame(this.traveler.x, this.traveler.y, this.cameraZoom, this.layout);
      const mapped = mapPadPointerToWorld(
        x,
        y,
        this.traveler.x,
        this.layout,
        this.cameraY,
        this.cameraZoom,
        cam.cameraX,
      );
      if (mapped.inPadSlot) {
        this.cursorEcho = {
          worldX: mapped.worldX,
          worldY: mapped.worldY,
          padX: x,
          padY: y,
          drawing: false,
        };
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.deathPointerStillDown) {
      this.deathPointerStillDown = false;
    }
    if (this.activePointerId !== e.pointerId) return;
    this.ribbon.endStroke();
    this.activePointerId = null;
    this.rawPadTarget = null;
    this.smoothedPadPos = null;
    this.prevMappedWorldY = null;
    this.smoothedDrawVy = 0;
    this.lastPadClientPos = null;
    this.audio.setStrokeVelocity(0);
    if (this.cursorEcho) {
      this.cursorEcho.drawing = false;
    }
  };

  private pushPadInk(x: number, y: number): void {
    const last = this.padInk[this.padInk.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 6) {
      this.padInk.push({ x, y, age: 0 });
      if (this.padInk.length > 44) this.padInk.shift();
    }
  }

  private loop = (timestampMs: number): void => {
    if (this.isPaused) {
      this.lastTimestampMs = null;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
    }
    const rawDt = Math.max(0, (timestampMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = timestampMs;
    const frameDt = Math.min(TUNING.MAX_FRAME_DT, rawDt);

    if (this.shakeRemainingS > 0) {
      this.shakeRemainingS = Math.max(0, this.shakeRemainingS - frameDt);
    }

    for (let i = this.padInk.length - 1; i >= 0; i--) {
      this.padInk[i].age += frameDt;
      if (this.padInk[i].age >= 0.55) this.padInk.splice(i, 1);
    }

    if (this.phase === 'playing') {
      this.accumulator += frameDt;
      while (this.accumulator >= TUNING.FIXED_DT && this.phase === 'playing') {
        this.fixedUpdate(TUNING.FIXED_DT, timestampMs);
        this.accumulator -= TUNING.FIXED_DT;
      }
      this.particles.update(frameDt);
    } else if (this.phase === 'dying') {
      this.hitStopRemainingS -= frameDt;
      if (this.hitStopRemainingS <= 0) {
        const palette = getDimensionPalette(this.levelNumber, this.isBonusRift);
        this.particles.spawnCrashShatter(
          this.traveler.x,
          this.traveler.y,
          palette.travelerCore,
          palette.hazardRim,
        );
        this.phase = 'dead';
        this.hud.failCard.hidden = false;
      }
    } else if (this.phase === 'dead') {
      this.simTimeS += frameDt;
      this.particles.update(frameDt);
    } else if (this.phase === 'warping') {
      this.simTimeS += frameDt;
      this.traveler.prevX = this.traveler.x;
      this.traveler.prevY = this.traveler.y;
      this.traveler.x += TUNING.BASE_VX * 1.18 * frameDt;
      this.traveler.vy *= Math.exp(-5 * frameDt);
      this.traveler.y += this.traveler.vy * frameDt;
      this.cameraY *= Math.exp(-6 * frameDt);
      this.cameraZoom += (1 - this.cameraZoom) * Math.min(1, 5 * frameDt);
      this.trailTick++;
      if (this.trailTick % 2 === 0) {
        this.particles.pushTrail(this.traveler.x, this.traveler.y);
      }
      this.stepWispsFollow(frameDt);
      this.stepFlyingShards(frameDt);
      this.particles.update(frameDt);
      this.level.portal.warpProgress = Math.min(
        1,
        this.level.portal.warpProgress + frameDt / TUNING.PORTAL_WARP_DURATION_S,
      );
      if (this.level.portal.warpProgress >= 1) {
        this.finishLevelComplete(timestampMs);
      }
    } else if (this.phase === 'complete') {
      this.simTimeS += frameDt;
      this.particles.update(frameDt);
      if (!this.multLocked && !this.hud.rewardedPanel.hidden) {
        this.multPhase += frameDt * 3.4;
        const norm = 0.5 + 0.5 * Math.sin(this.multPhase);
        const slot = Math.min(4, Math.max(0, Math.floor(norm * 5)));
        this.multSlotIndex = slot;
        this.hud.multNeedle.style.left = `${slot * 20}%`;
        const mult = TUNING.REWARDED_MULTIPLIERS[slot] ?? 2;
        this.hud.claimMultBtn.textContent = `×${mult} · Ad`;
      }
    } else {
      this.simTimeS += frameDt;
      this.particles.update(frameDt);
    }

    this.renderFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private fixedUpdate(dt: number, nowMs: number): void {
    this.simTimeS += dt;
    const palette = getDimensionPalette(this.levelNumber, this.isBonusRift);

    const cam = computeCameraFrame(this.traveler.x, this.traveler.y, this.cameraZoom, this.layout);
    const cameraX = cam.cameraX;
    const rightEdge = cameraX + cam.visibleWorldW;
    const leadDist = Math.max(TUNING.BASE_VX, this.traveler.vx) * TUNING.TELEGRAPH_LEAD_S;
    for (const h of this.level.hazards) {
      const leftBound = h.x - h.width * 0.5;
      const effLead = leadDist + Math.max(0, -h.vx) * TUNING.TELEGRAPH_LEAD_S;
      if (h.telegraphShownAtMs === null && leftBound <= rightEdge + effLead) {
        h.telegraphShownAtMs = nowMs;
      }
      if (h.firstVisibleAtMs === null && leftBound <= rightEdge) {
        h.firstVisibleAtMs = nowMs;
        if (!h.encounterCounted) {
          h.encounterCounted = true;
          this.telemetry.recordHazardEncounter(h.kind);
        }
      }
    }

    this.ribbon.update(dt, this.traveler);

    if (this.activePointerId !== null && this.rawPadTarget && this.smoothedPadPos) {
      const smooth = 0.90;
      this.smoothedPadPos.x += (this.rawPadTarget.x - this.smoothedPadPos.x) * smooth;
      this.smoothedPadPos.y += (this.rawPadTarget.y - this.smoothedPadPos.y) * smooth;
      const mapped = mapPadPointerToWorld(
        this.smoothedPadPos.x,
        this.smoothedPadPos.y,
        this.traveler.x,
        this.layout,
        this.cameraY,
        this.cameraZoom,
        cameraX,
      );
      if (this.prevMappedWorldY !== null) {
        const instVy = (mapped.worldY - this.prevMappedWorldY) / dt;
        this.smoothedDrawVy = this.smoothedDrawVy * 0.25 + instVy * 0.75;
      }
      this.prevMappedWorldY = mapped.worldY;

      this.ribbon.addPoint(
        { x: mapped.worldX, y: mapped.worldY },
        { x: this.smoothedPadPos.x, y: this.smoothedPadPos.y },
        this.traveler,
        this.smoothedDrawVy,
      );
      this.cursorEcho = {
        worldX: mapped.worldX,
        worldY: mapped.worldY,
        padX: this.smoothedPadPos.x,
        padY: this.smoothedPadPos.y,
        drawing: true,
      };
    }

    const distM = Math.max(0, this.traveler.x / TUNING.UNITS_PER_METER);
    const progress01 = Math.max(0, Math.min(1, distM / this.level.lengthM));
    this.audio.setProgress(progress01);

    const nextTier: 0 | 1 | 2 | 3 =
      progress01 >= 0.75 ? 3 : progress01 >= 0.5 ? 2 : progress01 >= 0.25 ? 1 : 0;
    if (nextTier > this.lastMilestoneTier && nextTier !== 0) {
      this.lastMilestoneTier = nextTier;
      this.audio.triggerMilestone(nextTier);
      this.particles.spawnShockRing(
        this.traveler.x,
        this.traveler.y,
        TUNING.TRAVELER_RADIUS,
        TUNING.TRAVELER_RADIUS * 3.4,
        '#FFFFFF',
        2.2,
      );
    }

    const inSafeCushion =
      this.isBonusRift ||
      (this.levelNumber === 1 && distM < TUNING.ONBOARDING_SAFE_M);

    const result = stepPhysics(
      this.traveler,
      this.ribbon.segments,
      this.level.hazards,
      this.level.shards,
      this.level.portal,
      dt,
      {
        cruiseControl: true,
        useLaunchRamp: true,
        checkBoundaries: !inSafeCushion,
        simTimeS: this.simTimeS,
        lanterns: this.level.lanterns,
      },
    );

    if (inSafeCushion && this.traveler.y > TUNING.PLAYFIELD_FLOOR_Y - 12) {
      this.traveler.y = TUNING.PLAYFIELD_FLOOR_Y - 12;
      this.traveler.vy = -Math.abs(this.traveler.vy) * 0.45 - 120;
    }

    // D022 Bird's-Eye Zoom-Out + Open-Sky Camera: zoom 1.0 -> minZoom 0.52 as traveler climbs
    const altClimb = Math.max(0, TUNING.CAMERA_ZOOM_TRIGGER_Y - this.traveler.y);
    const zoomSpan = Math.max(1, TUNING.CAMERA_ZOOM_TRIGGER_Y - TUNING.CAMERA_ZOOM_FULL_OUT_Y);
    const zRaw = Math.max(0, Math.min(1, altClimb / zoomSpan));
    const zSmooth = zRaw * zRaw * (3 - 2 * zRaw);
    const targetZoom = 1 - (1 - TUNING.CAMERA_MIN_ZOOM) * zSmooth;
    this.cameraZoom +=
      (targetZoom - this.cameraZoom) * Math.min(1, TUNING.CAMERA_ZOOM_SMOOTH_RATE * dt);

    const postCam = computeCameraFrame(
      this.traveler.x,
      this.traveler.y,
      this.cameraZoom,
      this.layout,
    );
    this.cameraY +=
      (postCam.targetCameraY - this.cameraY) * Math.min(1, TUNING.CAMERA_VERTICAL_SMOOTH_RATE * dt);

    if (this.cursorEcho && !this.cursorEcho.drawing) {
      const echoMapped = mapPadPointerToWorld(
        this.cursorEcho.padX,
        this.cursorEcho.padY,
        this.traveler.x,
        this.layout,
        this.cameraY,
        this.cameraZoom,
        postCam.cameraX,
      );
      this.cursorEcho.worldX = echoMapped.worldX;
      this.cursorEcho.worldY = echoMapped.worldY;
    }

    if (this.pickupHaloPulse > 0) {
      this.pickupHaloPulse = Math.max(0, this.pickupHaloPulse - dt * 3.6);
    }
    if (this.flowActiveS > 0) {
      this.flowActiveS = Math.max(0, this.flowActiveS - dt);
    }
    this.stepFlyingShards(dt);

    if (this.traveler.vx > TUNING.BASE_VX + 28 || this.traveler.vy < -280) {
      this.particles.triggerBoost(0.28);
    }

    this.trailTick++;
    if (this.trailTick % 3 === 0) {
      this.particles.pushTrail(this.traveler.x, this.traveler.y);
    }

    if (result.contact) {
      const wasLongAirborne = this.airborneTimeS >= 0.45;
      this.airborneTimeS = 0;
      if (!result.contact.bounced) {
        this.liveAirStreak = 0;
      }
      this.ribbon.markStrokeTouched(result.contact.strokeId);
      this.telemetry.recordRideContact();
      const panNorm = ((result.contact.x - cameraX) / Math.max(1, cam.visibleWorldW)) * 2 - 1;
      const fired = this.audio.triggerPluck(result.contact.normalSpeed, undefined, panNorm);
      if (fired || result.contact.bounced) {
        const intensity = Math.min(1, result.contact.normalSpeed / 450);
        this.particles.spawnContactSparks(
          result.contact.x,
          result.contact.y,
          result.contact.nx,
          result.contact.ny,
          intensity,
          palette.ribbonGlow,
        );
        if (result.contact.bounced && intensity > 0.35) {
          this.particles.triggerBoost(0.45);
        }
        if (wasLongAirborne && result.contact.bounced && result.contact.ny < -0.35) {
          this.particles.spawnShockRing(
            result.contact.x,
            result.contact.y,
            10,
            42,
            '#FFFFFF',
            1.8,
          );
          this.addFlowCharge(1);
        }
      }
    } else {
      this.airborneTimeS += dt;
      if (this.airborneTimeS >= 0.2) {
        this.liveAirStreak = Math.min(99, Math.floor((this.airborneTimeS - 0.12) / 0.09));
      }
    }

    if (!result.hitHazard && !result.enteredPortal) {
      for (let i = 0; i < this.level.hazards.length; i++) {
        const h = this.level.hazards[i];
        let hx = h.x;
        let hy = h.y;
        if (h.kind === 'pendulum') {
          const dir = h.anchorTop === false ? -1 : 1;
          hx = h.x + Math.sin(h.angle) * h.height;
          hy = h.y + dir * Math.cos(h.angle) * h.height;
        } else if (h.kind === 'stalactite') {
          const dir = h.anchorTop === false ? -1 : 1;
          hy = h.y + dir * h.height * 0.5;
        }
        if (hx > this.traveler.x || this.traveler.x - hx > 48) continue;
        if (this.nearMissAwarded.has(h.id)) continue;
        const bodyR =
          h.kind === 'stalactite' ? Math.max(h.width, h.height * 0.6) * 0.5 : Math.max(h.width, h.height) * 0.5;
        const nearR = bodyR + TUNING.TRAVELER_RADIUS + TUNING.NEAR_MISS_MARGIN_U;
        const dx = this.traveler.x - hx;
        const dy = this.traveler.y - hy;
        if (dx * dx + dy * dy <= nearR * nearR) {
          this.nearMissAwarded.add(h.id);
          const bonus = TUNING.NEAR_MISS_BONUS_SHARDS;
          this.shardsCollected += bonus;
          this.traveler.vx = Math.min(TUNING.MAX_VX, this.traveler.vx + 22);
          this.audio.triggerMilestone(1);
          this.particles.spawnShockRing(this.traveler.x, this.traveler.y, 10, 42, '#FFE885', 2.0);
          this.particles.spawnFloatingText(
            this.traveler.x,
            this.traveler.y - 28,
            `+${bonus}`,
            '#FFE885',
          );
          this.addFlowCharge(1);
          this.syncHudLabels();
        }
      }
    }

    if (result.collectedShards.length > 0) {
      const shardValue = this.flowActiveS > 0 ? 2 : 1;
      for (const s of result.collectedShards) {
        this.flyingShards.push({
          id: String(this.nextFlyingShardId++),
          startX: s.x,
          startY: s.y,
          x: s.x,
          y: s.y,
          t: 0,
          duration: 0.14,
          color: palette.shardFill,
          rim: palette.shardRim,
          value: shardValue,
        });
        this.particles.spawnShockRing(s.x, s.y, 6, 22, palette.shardRim, 1.3, 0.22);
      }
    }

    if (result.rescuedLanterns.length > 0) {
      for (const lantern of result.rescuedLanterns) {
        const slotIndex = this.wispsRescued++;
        this.wisps.push({
          id: `wisp_${lantern.id}`,
          x: lantern.x,
          y: lantern.y,
          vx: this.traveler.vx * 0.6,
          vy: -60,
          orbitPhase: slotIndex * 2.1,
          slotIndex,
          color: slotIndex % 2 === 0 ? '#FFE885' : '#9CF8FF',
        });
        this.audio.triggerMilestone(2);
        this.particles.spawnShardBurst(lantern.x, lantern.y, '#FFFFFF', '#FFE885');
        this.particles.spawnShockRing(lantern.x, lantern.y, 14, 68, '#FFE885', 2.4, 0.42);
        this.particles.spawnFloatingText(
          lantern.x,
          lantern.y - 22,
          `✦ +${TUNING.WISP_BONUS_SHARDS}`,
          '#FFE885',
        );
        this.addFlowCharge(2);
      }
      this.syncHudLabels();
    }

    this.stepWispsFollow(dt);

    if (result.enteredPortal) {
      this.phase = 'warping';
      this.ribbon.endStroke();
      this.activePointerId = null;
      this.rawPadTarget = null;
      this.smoothedPadPos = null;
      this.audio.setStrokeVelocity(0);
      this.audio.triggerPortal();
      this.particles.spawnPortalBloom(
        this.level.portal.x,
        this.traveler.y,
        palette.portalOuter,
        palette.portalInner,
      );
      return;
    }

    if (result.hitHazard || result.boundaryDeath) {
      this.triggerDeath(result.hitHazard, result.boundaryDeath, nowMs);
    }
  }

  private addFlowCharge(amount: number): void {
    if (this.flowActiveS > 0) {
      this.flowActiveS = Math.min(TUNING.FLOW_DURATION_S, this.flowActiveS + amount * 0.45);
      return;
    }
    this.flowCharge += amount;
    if (this.flowCharge >= TUNING.FLOW_TRIGGER_CHARGE) {
      this.flowCharge = 0;
      this.flowActiveS = TUNING.FLOW_DURATION_S;
      this.audio.triggerMilestone(3);
      this.particles.triggerBoost(0.95);
      this.particles.spawnShockRing(
        this.traveler.x,
        this.traveler.y,
        TUNING.TRAVELER_RADIUS,
        74,
        '#FFE885',
        2.6,
        0.45,
      );
    }
  }

  private stepFlyingShards(dt: number): void {
    let anyCollected = false;
    for (let i = this.flyingShards.length - 1; i >= 0; i--) {
      const fs = this.flyingShards[i];
      fs.t += dt / fs.duration;
      if (fs.t >= 1) {
        this.shardsCollected += fs.value;
        this.pickupHaloPulse = 1.0;
        this.audio.triggerShard();
        this.particles.triggerBoost(1.0);
        this.particles.spawnShardBurst(this.traveler.x, this.traveler.y, fs.color, fs.rim);
        this.particles.spawnShockRing(
          this.traveler.x,
          this.traveler.y,
          TUNING.TRAVELER_RADIUS,
          TUNING.SHARD_MAGNET_RADIUS_U,
          fs.rim,
          1.6,
          0.24,
        );
        this.particles.spawnFloatingText(
          this.traveler.x,
          this.traveler.y - 22,
          `+${fs.value}`,
          fs.value > 1 ? '#FFE885' : fs.color,
        );
        this.flyingShards.splice(i, 1);
        anyCollected = true;
      } else {
        const u = Math.max(0, Math.min(1, fs.t));
        const ease = u * u * (3 - 2 * u);
        fs.x = fs.startX + (this.traveler.x - fs.startX) * ease;
        fs.y = fs.startY + (this.traveler.y - fs.startY) * ease - Math.sin(u * Math.PI) * 18;
      }
    }
    if (anyCollected) {
      this.syncHudLabels();
    }
  }

  private stepWispsFollow(dt: number): void {
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      const tx =
        this.traveler.x - 36 - w.slotIndex * 24 + Math.cos(this.simTimeS * 3.1 + w.orbitPhase) * 8;
      const ty = this.traveler.y - 24 + Math.sin(this.simTimeS * 4.8 + w.orbitPhase) * 14;
      w.vx += (tx - w.x) * 34 * dt;
      w.vy += (ty - w.y) * 34 * dt;
      w.vx *= Math.exp(-7.5 * dt);
      w.vy *= Math.exp(-7.5 * dt);
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      if (this.trailTick % 6 === 0 && typeof this.particles.spawnRibbonStardust === 'function') {
        this.particles.spawnRibbonStardust(w.x, w.y, w.color);
      }
    }
  }

  private triggerDeath(
    hitHazard: LevelDefinition['hazards'][number] | null,
    boundaryDeath: 'ceiling' | 'floor' | null,
    nowMs: number,
  ): void {
    const distanceM = Math.max(
      0,
      Math.min(this.level.lengthM, this.traveler.x / TUNING.UNITS_PER_METER),
    );
    this.phase = 'dying';
    this.hitStopRemainingS = TUNING.HIT_STOP_MS / 1000;
    this.shakeRemainingS = TUNING.CAMERA_SHAKE_DECAY_S;
    this.deathTimestampMs = nowMs;
    this.deathPointerStillDown = this.activePointerId !== null;
    this.ribbon.endStroke();
    this.activePointerId = null;
    this.rawPadTarget = null;
    this.smoothedPadPos = null;
    this.prevMappedWorldY = null;
    this.smoothedDrawVy = 0;
    this.audio.setStrokeVelocity(0);
    this.audio.setMusicMode('dead');
    this.audio.triggerCrash();

    const prevPb = this.getCurrentLevelPbM();
    this.newRecordThisRun = distanceM > prevPb + 0.5;
    if (this.newRecordThisRun) {
      this.setCurrentLevelPbM(distanceM);
    }

    this.telemetry.finishRun({
      completed: false,
      distanceM,
      shardsCollected: this.shardsCollected,
      hitHazard,
      boundaryDeath,
      strokes: this.ribbon.strokes.values(),
      nowMs,
    });

    const palette = getDimensionPalette(this.levelNumber, this.isBonusRift);
    const nextNum = this.levelNumber + 1;
    const isNextBonus = !this.isBonusRift && this.levelNumber % TUNING.BONUS_RIFT_INTERVAL === 0;
    const nextPalette = getDimensionPalette(nextNum, isNextBonus);

    this.hud.failTitleSub.textContent = this.isBonusRift ? 'BONUS' : `LEVEL ${this.levelNumber}`;
    this.hud.failTitleMain.textContent = `${Math.floor(distanceM)}m`;
    this.hud.failEmblemFrom.style.background = `linear-gradient(180deg, ${palette.bgTop} 0%, ${palette.bgBottom} 100%)`;
    this.hud.failEmblemFrom.style.borderColor = palette.ribbonGlow;
    this.hud.failEmblemFrom.firstElementChild!.textContent = this.isBonusRift ? '★' : `L${this.levelNumber}`;
    this.hud.failEmblemTo.style.background = `linear-gradient(180deg, ${nextPalette.bgTop} 0%, ${nextPalette.bgBottom} 100%)`;
    this.hud.failEmblemTo.style.borderColor = nextPalette.hazardRim;
    this.hud.failEmblemTo.firstElementChild!.textContent = isNextBonus
      ? '★'
      : this.levelNumber >= TUNING.HANDCRAFTED_LEVEL_COUNT
        ? '∞'
        : `L${nextNum}`;

    this.hud.failNewRecord.hidden = !this.newRecordThisRun;
    const bestM = this.getCurrentLevelPbM();
    this.hud.failPb.textContent = `BEST ${Math.floor(bestM)}m`;
    if (!this.isBonusRift && this.level.lanterns.length > 0 && this.wispsRescued > 0) {
      this.hud.failWisps.textContent = `✦ ${this.wispsRescued}/${this.level.lanterns.length}`;
      this.hud.failWisps.hidden = false;
    } else {
      this.hud.failWisps.hidden = true;
    }
    const runPct = Math.max(0, Math.min(100, (distanceM / this.level.lengthM) * 100));
    const pbPct = Math.max(0, Math.min(100, (bestM / this.level.lengthM) * 100));
    this.hud.failJourneyFill.style.width = `${runPct.toFixed(1)}%`;
    this.hud.failJourneyCrown.style.left = `${pbPct.toFixed(1)}%`;

    if (this.newRecordThisRun && distanceM >= 25) {
      this.audio.triggerNewRecord();
      this.particles.spawnConfetti(
        this.layout.playfield.x + this.layout.playfield.w * 0.5,
        this.layout.playfield.y + this.layout.playfield.h * 0.56,
        36,
      );
    }
  }

  private finishLevelComplete(nowMs: number): void {
    this.phase = 'complete';
    for (const fs of this.flyingShards) {
      this.shardsCollected += fs.value;
    }
    this.flyingShards = [];
    const total = Math.max(1, this.level.shards.length);
    const ratio = this.shardsCollected / total;
    const stars = ratio >= 0.7 ? 3 : ratio >= 0.35 ? 2 : 1;

    const wispBonus = this.wispsRescued * TUNING.WISP_BONUS_SHARDS;
    const clearBonus = this.isBonusRift ? 0 : TUNING.LEVEL_CLEAR_BONUS_SHARDS;
    const baseAward = Math.max(2, this.shardsCollected) + clearBonus + wispBonus;
    this.runBaseShardsForReward = baseAward;

    let wispJustUnlocked = false;
    this.bridge.updateSave((d) => {
      d.totalShards += baseAward;
      d.totalWispsRescued = (d.totalWispsRescued ?? 0) + this.wispsRescued;
      if (
        d.totalWispsRescued >= TUNING.WISP_SKIN_UNLOCK_COUNT &&
        !d.unlockedSkins.includes('wisp_aurora')
      ) {
        d.unlockedSkins.push('wisp_aurora');
        wispJustUnlocked = true;
      }
      if (!this.isBonusRift) {
        if (this.levelNumber <= TUNING.HANDCRAFTED_LEVEL_COUNT) {
          const idx = this.levelNumber - 1;
          d.levelPb[idx] = this.level.lengthM;
          if (stars > (d.levelStars[idx] ?? 0)) d.levelStars[idx] = stars;
        } else {
          d.infiniteClears += 1;
          if (this.levelNumber >= d.infiniteBestLevel) {
            d.infiniteBestLevel = this.levelNumber + 1;
            d.infiniteCurrentPbM = 0;
          }
        }
        if (this.levelNumber + 1 > d.highestUnlockedLevel) {
          d.highestUnlockedLevel = this.levelNumber + 1;
        }
        d.currentLevel = this.levelNumber + 1;
      }
    }, true);

    this.telemetry.finishRun({
      completed: true,
      distanceM: this.level.lengthM,
      shardsCollected: this.shardsCollected,
      hitHazard: null,
      boundaryDeath: null,
      strokes: this.ribbon.strokes.values(),
      nowMs,
    });

    const triggerBonusNext =
      !this.isBonusRift && this.levelNumber % TUNING.BONUS_RIFT_INTERVAL === 0;
    this.pendingBonusAfterLevel = triggerBonusNext ? this.levelNumber : null;
    const showRewarded = this.bridge.isRewardedSupported;

    this.hud.completeTitle.textContent = this.isBonusRift ? 'BONUS' : `LEVEL ${this.levelNumber}`;
    this.hud.completeStars.textContent = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
    this.hud.completeShards.textContent = `◆ +${baseAward}`;
    if (!this.isBonusRift && this.level.lanterns.length > 0 && this.wispsRescued > 0) {
      this.hud.completeWisps.textContent = `✦ ${this.wispsRescued}/${this.level.lanterns.length} · +${wispBonus} ◆`;
      this.hud.completeWisps.hidden = false;
    } else {
      this.hud.completeWisps.hidden = true;
    }
    this.updateCompleteNextSkinBar(wispJustUnlocked);
    this.hud.completeNextBtn.textContent = triggerBonusNext ? 'Bonus' : 'Next Level';
    this.hud.completeReplayBtn.textContent = 'Restart';

    // Opt-in Rewarded Ad Multiplier UI (only shown when Playgama Rewarded is supported)
    this.hud.rewardedPanel.hidden = !showRewarded;
    this.hud.claimMultBtn.disabled = false;
    this.hud.completeCard.hidden = false;

    this.particles.spawnConfetti(
      this.layout.playfield.x + this.layout.playfield.w * 0.5,
      this.layout.playfield.y + this.layout.playfield.h * 0.42,
      54,
    );
    this.syncHudLabels();
    this.syncHudButtons();
    this.renderShopAndRealms();
  }

  private renderFrame(): void {
    const dpr = this.layout.dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const alpha =
      this.phase === 'playing' ? Math.max(0, Math.min(1, this.accumulator / TUNING.FIXED_DT)) : 1;
    const interpX = this.traveler.prevX + alpha * (this.traveler.x - this.traveler.prevX);
    const interpY = this.traveler.prevY + alpha * (this.traveler.y - this.traveler.prevY);
    const cam = computeCameraFrame(interpX, interpY, this.cameraZoom, this.layout);
    const cameraX = cam.cameraX;

    const shakeMag =
      this.shakeRemainingS > 0
        ? (this.shakeRemainingS / TUNING.CAMERA_SHAKE_DECAY_S) * TUNING.CAMERA_SHAKE_AMP
        : 0;
    const shakeX = shakeMag * Math.sin(this.simTimeS * 95);
    const shakeY = shakeMag * Math.cos(this.simTimeS * 115);

    const retryArmed =
      this.phase === 'dead' &&
      !this.deathPointerStillDown &&
      performance.now() - this.deathTimestampMs >= TUNING.RETRY_ARM_DELAY_MS;

    const realm = getDimensionPalette(this.levelNumber, this.isBonusRift);
    this.renderer.render(this.ctx, this.layout, {
      levelNumber: this.levelNumber,
      dimensionId: this.level.dimensionId,
      isBonusRift: this.isBonusRift,
      levelLengthM: this.level.lengthM,
      equippedSkin: this.bridge.getSave().equippedSkin,
      realm,
      phase: this.phase,
      simTimeS: this.simTimeS,
      alpha,
      cameraX,
      cameraY: this.cameraY,
      cameraZoom: this.cameraZoom,
      shakeX,
      shakeY,
      traveler: this.traveler,
      segments: this.ribbon.segments,
      hazards: this.level.hazards,
      shards: this.level.shards,
      flyingShards: this.flyingShards,
      lanterns: this.level.lanterns,
      wisps: this.wisps,
      pickupHaloPulse: this.pickupHaloPulse,
      flowActiveS: this.flowActiveS,
      flowCharge: this.flowCharge,
      portal: this.level.portal,
      particles: this.particles,
      padInk: this.padInk,
      pbDistanceM: this.getCurrentLevelPbM(),
      currentDistanceM: Math.max(
        0,
        Math.min(this.level.lengthM, interpX / TUNING.UNITS_PER_METER),
      ),
      shardsCollected: this.shardsCollected,
      totalShards: this.level.shards.length,
      cursorEcho: this.cursorEcho,
      strokeInkRemaining: this.ribbon.getActiveStrokeRemaining(),
      retryArmed,
      newRecord: this.newRecordThisRun,
      airStreak: this.liveAirStreak,
    });
  }

  private updateCompleteNextSkinBar(wispJustUnlocked: boolean): void {
    if (wispJustUnlocked) {
      this.hud.completeNextSkinFill.style.width = '100%';
      this.hud.completeNextSkinLabel.textContent = '✦ Wisp Crown Unlocked!';
      this.hud.completeNextSkin.hidden = false;
      return;
    }
    const save = this.bridge.getSave();
    const nextShardSkin = SKINS.find(
      (s) => s.cost > 0 && !save.unlockedSkins.includes(s.id),
    );
    if (nextShardSkin) {
      const pct = Math.max(0, Math.min(100, (save.totalShards / nextShardSkin.cost) * 100));
      this.hud.completeNextSkinFill.style.width = `${pct.toFixed(1)}%`;
      this.hud.completeNextSkinLabel.textContent =
        save.totalShards >= nextShardSkin.cost
          ? `${nextShardSkin.name} Ready!`
          : `Next: ${nextShardSkin.name} ◆ ${save.totalShards}/${nextShardSkin.cost}`;
      this.hud.completeNextSkin.hidden = false;
      return;
    }
    if (!save.unlockedSkins.includes('wisp_aurora')) {
      const count = Math.min(TUNING.WISP_SKIN_UNLOCK_COUNT, save.totalWispsRescued ?? 0);
      const pct = (count / TUNING.WISP_SKIN_UNLOCK_COUNT) * 100;
      this.hud.completeNextSkinFill.style.width = `${pct.toFixed(1)}%`;
      this.hud.completeNextSkinLabel.textContent = `Wisp Crown ✦ ${count}/${TUNING.WISP_SKIN_UNLOCK_COUNT}`;
      this.hud.completeNextSkin.hidden = false;
      return;
    }
    this.hud.completeNextSkin.hidden = true;
  }

  private syncHudLabels(): void {
    const palette = getDimensionPalette(this.levelNumber, this.isBonusRift);
    this.hud.dialogRealmBadge.textContent = this.isBonusRift
      ? `Bonus · ${palette.name}`
      : `L${this.levelNumber} · ${palette.name}`;
    const wallet = this.bridge.getSave().totalShards;
    const wispEarned = this.wispsRescued * TUNING.WISP_BONUS_SHARDS;
    const shownShards = this.phase === 'complete' ? wallet : wallet + this.shardsCollected + wispEarned;
    this.hud.shardCount.textContent = `◆ ${shownShards}`;
  }

  private syncHudButtons(): void {
    const muted = !this.bridge.isAudioEnabled;
    this.hud.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.hud.muteBtn.setAttribute('aria-label', muted ? 'Sound Off' : 'Sound On');
    this.hud.muteBtn.setAttribute('aria-pressed', String(muted));
    this.hud.exportTelemetryBtn.hidden = !this.telemetry.enabled;
  }
}
