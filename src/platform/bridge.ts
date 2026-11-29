import { TUNING } from '../tuning.ts';

/**
 * Playgama Bridge Adapter (C4 — Sole SDK Owner).
 * - NEVER calls window.ytgame directly (Playgama Bridge owns YouTube lifecycle).
 * - Enforces exact 7-step boot order, load-before-save gate, versioned save migration (v1 -> v2),
 *   try/catch localStorage safety, and two-flag audio/pause state machine.
 */

export interface SaveDataV2 {
  v: 2;
  unlockedDimension: 1 | 2;
  pb: {
    '1': number;
    '2': number;
  };
  bestStars: {
    '1': number;
    '2': number;
  };
  settings: {
    leftHandPad: boolean;
  };
}

export function createDefaultSave(): SaveDataV2 {
  return {
    v: 2,
    unlockedDimension: 1,
    pb: { '1': 0, '2': 0 },
    bestStars: { '1': 0, '2': 0 },
    settings: { leftHandPad: false },
  };
}

/**
 * Versioned migration from v1 (flat keys) or partial/corrupt payloads to SaveDataV2.
 * Pure & deterministic for H5′ round-trip verification.
 */
export function migrateSave(raw: unknown): SaveDataV2 {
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

  const num = (v: unknown, min = 0, max = 600): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    return Math.max(min, Math.min(max, n));
  };

  if (obj.v === 1) {
    const unlocked = obj.unlocked === 2 || obj.unlockedDimension === 2 ? 2 : 1;
    return {
      v: 2,
      unlockedDimension: unlocked,
      pb: {
        '1': num(obj.pb1 ?? obj.bestDistance1),
        '2': num(obj.pb2 ?? obj.bestDistance2),
      },
      bestStars: {
        '1': Math.round(num(obj.stars1, 0, 3)),
        '2': Math.round(num(obj.stars2, 0, 3)),
      },
      settings: {
        leftHandPad: Boolean(obj.leftHand ?? obj.leftHandPad),
      },
    };
  }

  const pbRec = (obj.pb && typeof obj.pb === 'object' ? obj.pb : {}) as Record<string, unknown>;
  const starsRec = (
    obj.bestStars && typeof obj.bestStars === 'object' ? obj.bestStars : {}
  ) as Record<string, unknown>;
  const settingsRec = (
    obj.settings && typeof obj.settings === 'object' ? obj.settings : {}
  ) as Record<string, unknown>;

  return {
    v: 2,
    unlockedDimension: obj.unlockedDimension === 2 ? 2 : 1,
    pb: {
      '1': num(pbRec['1']),
      '2': num(pbRec['2']),
    },
    bestStars: {
      '1': Math.round(num(starsRec['1'], 0, 3)),
      '2': Math.round(num(starsRec['2'], 0, 3)),
    },
    settings: {
      leftHandPad: Boolean(settingsRec.leftHandPad),
    },
  };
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
    showRewarded?: (placement?: string) => void;
    on?: (event: string, cb: (state: string) => void) => void;
  };
}

declare global {
  interface Window {
    bridge?: PlaygamaBridgeGlobal;
  }
}

const SAVE_STORAGE_KEY = 'surf_the_glow_save_v2';
const LEGACY_SAVE_STORAGE_KEY = 'riftline_save_v2';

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
  private saveData: SaveDataV2 = createDefaultSave();
  private memoryStorage: Map<string, string> = new Map();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSave = false;
  private listeners: LifecycleListener[] = [];
  private rewardedCallback: (() => void) | null = null;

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

  getSave(): SaveDataV2 {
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
        console.warn('[RiftlineBridge] Bridge initialize fallback to mock:', err);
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
    // Rewarded ad stub: ONLY grant reward on exact 'rewarded' state
    if (this.bridge?.advertisement?.on) {
      this.bridge.advertisement.on('rewarded_state_changed', (state) => {
        if (state === 'opened') {
          this.setPaused(true);
        } else if (state === 'rewarded') {
          const cb = this.rewardedCallback;
          this.rewardedCallback = null;
          if (cb) cb();
        } else if (state === 'closed' || state === 'failed') {
          this.rewardedCallback = null;
          this.setPaused(false);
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

  /** Step 4 of 7-step boot: load & migrate save BEFORE any save() can execute (supports legacy riftline_save_v2). */
  async loadSave(): Promise<SaveDataV2> {
    let raw: unknown = null;
    if (this.bridge?.storage?.get) {
      try {
        raw = await this.bridge.storage.get(SAVE_STORAGE_KEY);
        if (!raw) {
          raw = await this.bridge.storage.get(LEGACY_SAVE_STORAGE_KEY);
        }
      } catch {
        raw = null;
      }
    }
    if (!raw) {
      raw = this.safeLocalRead(SAVE_STORAGE_KEY) ?? this.safeLocalRead(LEGACY_SAVE_STORAGE_KEY);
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
   * Debounced to <= 1 write per 2s unless `immediate = true` (run end).
   */
  updateSave(mutator: (draft: SaveDataV2) => void, immediate = false): boolean {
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
      console.warn('[RiftlineBridge] Save payload exceeds 16 KiB limit; write skipped.');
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

  /** Stub for Phase 3 rewarded ads (never invoked automatically in Slice 1). */
  requestRewarded(placement: string, onRewardGranted: () => void): boolean {
    if (
      !this.bridge?.advertisement?.isRewardedSupported ||
      !this.bridge.advertisement.showRewarded
    ) {
      return false;
    }
    this.rewardedCallback = onRewardGranted;
    this.bridge.advertisement.showRewarded(placement);
    return true;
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
