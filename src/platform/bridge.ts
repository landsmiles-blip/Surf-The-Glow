import { SKINS, TUNING, type SkinId } from '../tuning.ts';

/**
 * Playgama Bridge Adapter (C4 — Sole SDK Owner, D013 Phase 3).
 * - NEVER calls window.ytgame directly (Playgama Bridge owns YouTube lifecycle).
 * - Enforces exact 7-step boot order, load-before-save gate, versioned save migration (v1/v2 -> v3),
 *   try/catch localStorage safety, two-flag audio/pause state machine, and compliant Rewarded/Interstitial ads.
 */

export interface SaveDataV3 {
  v: 3;
  highestUnlockedLevel: number;
  currentLevel: number;
  levelPb: number[];
  levelStars: number[];
  infiniteBestLevel: number;
  infiniteCurrentPbM: number;
  infiniteClears: number;
  totalShards: number;
  totalWispsRescued: number;
  unlockedSkins: SkinId[];
  equippedSkin: SkinId;
  settings: {
    leftHandPad: boolean;
  };
}

const VALID_SKIN_IDS = new Set<string>(SKINS.map((s) => s.id));

function sanitizeSkinId(id: unknown): SkinId {
  return typeof id === 'string' && VALID_SKIN_IDS.has(id) ? (id as SkinId) : 'astral_ring';
}

export function createDefaultSave(): SaveDataV3 {
  return {
    v: 3,
    highestUnlockedLevel: 1,
    currentLevel: 1,
    levelPb: new Array<number>(TUNING.HANDCRAFTED_LEVEL_COUNT).fill(0),
    levelStars: new Array<number>(TUNING.HANDCRAFTED_LEVEL_COUNT).fill(0),
    infiniteBestLevel: 21,
    infiniteCurrentPbM: 0,
    infiniteClears: 0,
    totalShards: 0,
    totalWispsRescued: 0,
    unlockedSkins: ['astral_ring'],
    equippedSkin: 'astral_ring',
    settings: { leftHandPad: false },
  };
}

/**
 * Versioned migration from v1 (flat keys), v2 (2-dimension slice), or partial/corrupt payloads to SaveDataV3.
 * Pure & deterministic for H5′ round-trip verification; guaranteed well under 16 KiB.
 */
export function migrateSave(raw: unknown): SaveDataV3 {
  const def = createDefaultSave();
  if (!raw) return def;

  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return def;
    }
  } else if (typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return def;

  const num = (v: unknown, min = 0, max: number = TUNING.LEVEL_LENGTH_MAX_M): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    return Math.max(min, Math.min(max, n));
  };

  if (obj.v === 1) {
    const unlocked = obj.unlocked === 2 || obj.unlockedDimension === 2 ? 2 : 1;
    const pb1 = num(obj.pb1 ?? obj.bestDistance1);
    const pb2 = num(obj.pb2 ?? obj.bestDistance2);
    const s1 = Math.round(num(obj.stars1, 0, 3));
    const s2 = Math.round(num(obj.stars2, 0, 3));
    def.levelPb[0] = pb1;
    def.levelPb[4] = pb2; // Legacy Dimension 2 maps to Level 5 (Dimension II Stage 1)
    def.levelStars[0] = s1;
    def.levelStars[4] = s2;
    def.highestUnlockedLevel = unlocked >= 2 ? 5 : 1;
    def.currentLevel = 1;
    def.settings.leftHandPad = Boolean(obj.leftHand ?? obj.leftHandPad);
    return def;
  }

  if (obj.v === 2) {
    const pbRec = (obj.pb && typeof obj.pb === 'object' ? obj.pb : {}) as Record<string, unknown>;
    const starsRec = (
      obj.bestStars && typeof obj.bestStars === 'object' ? obj.bestStars : {}
    ) as Record<string, unknown>;
    const settingsRec = (
      obj.settings && typeof obj.settings === 'object' ? obj.settings : {}
    ) as Record<string, unknown>;

    def.levelPb[0] = num(pbRec['1']);
    def.levelPb[4] = num(pbRec['2']);
    def.levelStars[0] = Math.round(num(starsRec['1'], 0, 3));
    def.levelStars[4] = Math.round(num(starsRec['2'], 0, 3));
    def.highestUnlockedLevel = obj.unlockedDimension === 2 ? 5 : 1;
    def.currentLevel = 1;
    def.settings.leftHandPad = Boolean(settingsRec.leftHandPad);
    return def;
  }

  // v3 (or partial v3)
  const rawPb = Array.isArray(obj.levelPb) ? obj.levelPb : [];
  const rawStars = Array.isArray(obj.levelStars) ? obj.levelStars : [];
  for (let i = 0; i < TUNING.HANDCRAFTED_LEVEL_COUNT; i++) {
    def.levelPb[i] = num(rawPb[i], 0, TUNING.LEVEL_LENGTH_MAX_M);
    def.levelStars[i] = Math.round(num(rawStars[i], 0, 3));
  }

  def.highestUnlockedLevel = Math.max(1, Math.round(num(obj.highestUnlockedLevel, 1, 99999)));
  def.currentLevel = Math.max(1, Math.round(num(obj.currentLevel, 1, 99999)));
  def.infiniteBestLevel = Math.max(21, Math.round(num(obj.infiniteBestLevel, 21, 99999)));
  def.infiniteCurrentPbM = num(obj.infiniteCurrentPbM, 0, TUNING.LEVEL_LENGTH_MAX_M);
  def.infiniteClears = Math.max(0, Math.round(num(obj.infiniteClears, 0, 999999)));
  def.totalShards = Math.max(0, Math.round(num(obj.totalShards, 0, 9999999)));
  def.totalWispsRescued = Math.max(0, Math.round(num(obj.totalWispsRescued, 0, 999999)));

  const skinSet = new Set<SkinId>(['astral_ring']);
  if (Array.isArray(obj.unlockedSkins)) {
    for (const s of obj.unlockedSkins) {
      if (typeof s === 'string' && VALID_SKIN_IDS.has(s)) {
        skinSet.add(s as SkinId);
      }
    }
  }
  def.unlockedSkins = [...skinSet];
  const eq = sanitizeSkinId(obj.equippedSkin);
  def.equippedSkin = skinSet.has(eq) ? eq : 'astral_ring';

  const settingsRec = (
    obj.settings && typeof obj.settings === 'object' ? obj.settings : {}
  ) as Record<string, unknown>;
  def.settings.leftHandPad = Boolean(settingsRec.leftHandPad);

  return def;
}

interface PlaygamaBridgeGlobal {
  initialize: () => Promise<void>;
  platform?: {
    id?: string;
    isAudioEnabled?: boolean;
    sendMessage?: (msg: string, payload?: unknown) => Promise<void> | void;
    on?: (event: string, cb: (arg: unknown) => void) => void;
  };
  game?: {
    visibilityState?: string;
    on?: (event: string, cb: (arg: unknown) => void) => void;
  };
  storage?: {
    get?: (key: string) => Promise<unknown>;
    set?: (key: string, value: string) => Promise<void>;
  };
  advertisement?: {
    isRewardedSupported?: boolean;
    isInterstitialSupported?: boolean;
    showRewarded?: (placement?: string) => void;
    showInterstitial?: () => void;
    on?: (event: string, cb: (state: string) => void) => void;
  };
}

declare global {
  interface Window {
    bridge?: PlaygamaBridgeGlobal;
  }
}

const SAVE_STORAGE_KEY = 'surf_the_glow_save_v3';
const LEGACY_V2_STORAGE_KEY = 'surf_the_glow_save_v2';
const LEGACY_RIFTLINE_STORAGE_KEY = 'riftline_save_v2';

export interface LifecycleListener {
  onAudioEnabledChange?: (enabled: boolean) => void;
  onPauseChange?: (paused: boolean) => void;
}

export class PlatformBridgeAdapter {
  private bridge: PlaygamaBridgeGlobal | null = null;
  private isMockMode = true;
  private saveLoaded = false;
  private gameReadySent = false;
  private audioEnabled = true;
  private paused = false;
  private saveData: SaveDataV3 = createDefaultSave();
  private memoryStorage: Map<string, string> = new Map();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSave = false;
  private listeners: LifecycleListener[] = [];

  private rewardedCallback: (() => void) | null = null;
  private rewardedClosedCallback: ((rewarded: boolean) => void) | null = null;
  private rewardedGrantedThisShow = false;
  private rewardedTimer: ReturnType<typeof setTimeout> | null = null;
  private interstitialCallback: (() => void) | null = null;
  private interstitialTimer: ReturnType<typeof setTimeout> | null = null;

  private clearRewardedTimer(): void {
    if (this.rewardedTimer !== null) {
      clearTimeout(this.rewardedTimer);
      this.rewardedTimer = null;
    }
  }

  private clearInterstitialTimer(): void {
    if (this.interstitialTimer !== null) {
      clearTimeout(this.interstitialTimer);
      this.interstitialTimer = null;
    }
  }

  /** Diagnostic trace verifying the exact 7-step boot sequence in H5′ */
  readonly bootTrace: string[] = [];

  recordBootStep(step: string): void {
    this.bootTrace.push(step);
  }

  get mockMode(): boolean {
    return this.isMockMode;
  }

  get isSaveLoaded(): boolean {
    return this.saveLoaded;
  }

  get isGameReadySent(): boolean {
    return this.gameReadySent;
  }

  get isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isRewardedSupported(): boolean {
    return Boolean(
      this.bridge?.advertisement?.isRewardedSupported &&
        this.bridge.advertisement.showRewarded,
    );
  }

  get isInterstitialSupported(): boolean {
    return Boolean(
      this.bridge?.advertisement?.isInterstitialSupported &&
        this.bridge.advertisement.showInterstitial,
    );
  }

  getSave(): SaveDataV3 {
    return this.saveData;
  }

  subscribe(listener: LifecycleListener): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx >= 0) this.listeners.splice(idx, 1);
    };
  }

  /** Step 2 & 3 of 7-step boot: initialize Playgama Bridge & read initial audio state. */
  async initialize(): Promise<void> {
    if (typeof window !== 'undefined' && window.bridge) {
      this.bridge = window.bridge;
      this.isMockMode = false;
      try {
        await this.bridge.initialize();
      } catch (err) {
        console.warn('[SurfTheGlowBridge] Bridge initialize fallback to mock:', err);
        this.bridge = null;
        this.isMockMode = true;
      }
    }
    this.recordBootStep('2:bridge_initialized');

    // Step 3: Read initial audio state BEFORE playing any sound
    if (this.bridge?.platform && typeof this.bridge.platform.isAudioEnabled === 'boolean') {
      this.audioEnabled = this.bridge.platform.isAudioEnabled;
    } else {
      this.audioEnabled = true;
    }
    this.recordBootStep(`3:initial_audio_${this.audioEnabled}`);

    // Wire Playgama lifecycle events
    if (this.bridge?.platform?.on) {
      this.bridge.platform.on('audio_state_changed', (enabled) => {
        this.setAudioEnabled(Boolean(enabled));
      });
      this.bridge.platform.on('pause_state_changed', (isPaused) => {
        this.setPaused(Boolean(isPaused));
      });
    }
    if (this.bridge?.game?.on) {
      this.bridge.game.on('visibility_state_changed', (state) => {
        this.setPaused(state === 'hidden');
      });
    }

    // Rewarded ads: ONLY grant reward on exact 'rewarded' state (single-claim locked)
    if (this.bridge?.advertisement?.on) {
      this.bridge.advertisement.on('rewarded_state_changed', (state) => {
        if (state === 'opened') {
          this.clearRewardedTimer();
          this.setPaused(true);
        } else if (state === 'rewarded') {
          this.clearRewardedTimer();
          this.rewardedGrantedThisShow = true;
          const cb = this.rewardedCallback;
          this.rewardedCallback = null;
          if (cb) cb();
        } else if (state === 'closed' || state === 'failed') {
          this.clearRewardedTimer();
          this.rewardedCallback = null;
          this.setPaused(false);
          const done = this.rewardedClosedCallback;
          this.rewardedClosedCallback = null;
          const granted = this.rewardedGrantedThisShow;
          this.rewardedGrantedThisShow = false;
          if (done) done(granted);
        }
      });

      // Interstitial ads: pause audio/sim during ad, resume cleanly on closed/failed
      this.bridge.advertisement.on('interstitial_state_changed', (state) => {
        if (state === 'opened') {
          this.clearInterstitialTimer();
          this.setPaused(true);
        } else if (state === 'closed' || state === 'failed') {
          this.clearInterstitialTimer();
          this.setPaused(false);
          const cb = this.interstitialCallback;
          this.interstitialCallback = null;
          if (cb) cb();
        }
      });
    }

    // Universal browser visibility fallback
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.setPaused(document.hidden);
      });
    }
  }

  /** Step 4 of 7-step boot: load & migrate save BEFORE any save() can execute (v1/v2 -> v3). */
  async loadSave(): Promise<SaveDataV3> {
    let raw: unknown = null;
    if (this.bridge?.storage?.get) {
      try {
        raw = await this.bridge.storage.get(SAVE_STORAGE_KEY);
        if (!raw) raw = await this.bridge.storage.get(LEGACY_V2_STORAGE_KEY);
        if (!raw) raw = await this.bridge.storage.get(LEGACY_RIFTLINE_STORAGE_KEY);
      } catch {
        raw = null;
      }
    }
    if (!raw) {
      raw =
        this.safeLocalRead(SAVE_STORAGE_KEY) ??
        this.safeLocalRead(LEGACY_V2_STORAGE_KEY) ??
        this.safeLocalRead(LEGACY_RIFTLINE_STORAGE_KEY);
    }
    this.saveData = migrateSave(raw);
    this.saveLoaded = true;
    this.recordBootStep('4:save_loaded');
    return this.saveData;
  }

  /** Step 7 of 7-step boot: called ONLY after first playable frame is rendered. */
  signalGameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    if (this.bridge?.platform?.sendMessage) {
      try {
        void this.bridge.platform.sendMessage('game_ready');
      } catch {
        // Non-fatal in sandbox
      }
    }
    this.recordBootStep('7:game_ready_sent');
  }

  /**
   * Persist save state. Strict NO-OP until loadSave() has resolved (load-before-save gate).
   * Debounced to <= 1 write per 2s unless `immediate = true` (run end / shop unlock).
   */
  updateSave(mutator: (draft: SaveDataV3) => void, immediate = false): boolean {
    if (!this.saveLoaded) {
      return false;
    }
    mutator(this.saveData);
    this.pendingSave = true;

    if (immediate) {
      if (this.saveTimer !== null) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      void this.flushSave();
    } else if (this.saveTimer === null) {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        if (this.pendingSave) {
          void this.flushSave();
        }
      }, TUNING.SAVE_DEBOUNCE_MS);
    }
    return true;
  }

  async flushSave(): Promise<boolean> {
    if (!this.saveLoaded) return false;
    this.pendingSave = false;
    const serialized = JSON.stringify(this.saveData);
    if (serialized.length > TUNING.SAVE_MAX_BYTES) {
      console.warn('[SurfTheGlowBridge] Save payload exceeds 16 KiB limit; write skipped.');
      return false;
    }
    this.safeLocalWrite(SAVE_STORAGE_KEY, serialized);
    if (this.bridge?.storage?.set) {
      try {
        await this.bridge.storage.set(SAVE_STORAGE_KEY, serialized);
      } catch {
        // Cloud fallback handled by localStorage
      }
    }
    return true;
  }

  /**
   * Opt-in Rewarded Ad request (x2-x5 Portal Victory multiplier).
   * Grants reward ONLY on REWARDED_STATE_CHANGED === 'rewarded'.
   * Includes an 1800ms open-watchdog so silent SDK failures never soft-lock the claim button.
   */
  requestRewarded(
    placement: string,
    onRewardGranted: () => void,
    onClosed?: (rewarded: boolean) => void,
  ): boolean {
    if (!this.isRewardedSupported || !this.bridge?.advertisement?.showRewarded) {
      return false;
    }
    this.clearRewardedTimer();
    this.rewardedGrantedThisShow = false;
    this.rewardedCallback = onRewardGranted;
    this.rewardedClosedCallback = onClosed ?? null;
    this.rewardedTimer = setTimeout(() => {
      this.rewardedTimer = null;
      this.rewardedCallback = null;
      const done = this.rewardedClosedCallback;
      this.rewardedClosedCallback = null;
      this.rewardedGrantedThisShow = false;
      if (done) done(false);
    }, 1800);
    try {
      this.bridge.advertisement.showRewarded(placement);
      return true;
    } catch {
      this.clearRewardedTimer();
      this.rewardedCallback = null;
      this.rewardedClosedCallback = null;
      return false;
    }
  }

  /**
   * Delegate interstitial timing strictly to Playgama Bridge on natural transitions.
   * Never call during active gameplay or during the first 3 retries.
   * Includes a 450ms open-watchdog so SDK cooldown throttling never soft-locks navigation.
   */
  requestInterstitial(onComplete: () => void): boolean {
    if (!this.isInterstitialSupported || !this.bridge?.advertisement?.showInterstitial) {
      onComplete();
      return false;
    }
    this.clearInterstitialTimer();
    this.interstitialCallback = onComplete;
    this.interstitialTimer = setTimeout(() => {
      this.interstitialTimer = null;
      const cb = this.interstitialCallback;
      this.interstitialCallback = null;
      if (cb) cb();
    }, 450);
    try {
      this.bridge.advertisement.showInterstitial();
      return true;
    } catch {
      this.clearInterstitialTimer();
      const cb = this.interstitialCallback;
      this.interstitialCallback = null;
      if (cb) cb();
      return false;
    }
  }

  /** Mock/QA controls for toggling platform pause & mute locally. */
  setAudioEnabled(enabled: boolean): void {
    if (this.audioEnabled === enabled) return;
    this.audioEnabled = enabled;
    for (const l of this.listeners) l.onAudioEnabledChange?.(enabled);
  }

  setPaused(isPaused: boolean): void {
    if (this.paused === isPaused) return;
    this.paused = isPaused;
    for (const l of this.listeners) l.onPauseChange?.(isPaused);
  }

  private safeLocalRead(key: string): string | null {
    try {
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch {
      // Sandboxed iframe SecurityError
    }
    return this.memoryStorage.get(key) ?? null;
  }

  private safeLocalWrite(key: string, value: string): void {
    this.memoryStorage.set(key, value);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // Sandboxed iframe SecurityError
    }
  }
}
