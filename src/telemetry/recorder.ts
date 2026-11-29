import { TUNING, type DimensionId } from '../tuning.ts';
import type { LayoutMode } from '../layout/viewport.ts';
import type { ActiveStroke, Hazard, Vec2 } from '../physics/types.ts';

export interface StrokeTelemetry {
  t: number;
  padPts: Vec2[];
  worldPts: Vec2[];
  touchedByTraveler: boolean;
}

export interface DeathTelemetry {
  hazardId: string;
  telegraphShownMs: number | null;
  visibleMs: number | null;
  encounterIndex: number;
}

export interface RunRecord {
  runId: number;
  levelNumber: number;
  dimensionId: DimensionId;
  levelLengthM: number;
  viewport: string;
  orientation: LayoutMode;
  pointerType: string;
  firstInputMs: number | null;
  firstRideMs: number | null;
  failDistanceM: number | null;
  failHazardId: string | null;
  deathTelemetry: DeathTelemetry | null;
  retryLatencyMs: number | null;
  completed: boolean;
  shardsCollected: number;
  sessionDurationSec: number;
  strokes: StrokeTelemetry[];
}

export interface TelemetryExportPayload {
  exportedAtIso: string;
  tuning: typeof TUNING;
  runs: RunRecord[];
}

/**
 * Local Playtest Telemetry Recorder (H1′ / H3′ schema).
 * Snapshots TUNING on export; disabled when VITE_DISABLE_TELEMETRY=true.
 */
export class TelemetryRecorder {
  readonly enabled: boolean;
  private readonly sessionStartMs: number;
  private runs: RunRecord[] = [];
  private currentRun: RunRecord | null = null;
  private runStartMs = 0;
  private nextRunId = 1;
  private hazardEncounterCounts: Map<string, number> = new Map();

  constructor(enabled = true) {
    this.enabled = enabled;
    this.sessionStartMs = performance.now();
  }

  startRun(
    levelNumber: number,
    dimensionId: DimensionId,
    levelLengthM: number,
    viewportW: number,
    viewportH: number,
    orientation: LayoutMode,
    retryLatencyMs: number | null,
  ): void {
    if (!this.enabled) return;
    this.runStartMs = performance.now();
    this.currentRun = {
      runId: this.nextRunId++,
      levelNumber,
      dimensionId,
      levelLengthM,
      viewport: `${viewportW}x${viewportH}`,
      orientation,
      pointerType: 'unknown',
      firstInputMs: null,
      firstRideMs: null,
      failDistanceM: null,
      failHazardId: null,
      deathTelemetry: null,
      retryLatencyMs,
      completed: false,
      shardsCollected: 0,
      sessionDurationSec: 0,
      strokes: [],
    };
  }

  recordPointerType(pointerType: string): void {
    if (!this.enabled || !this.currentRun) return;
    this.currentRun.pointerType = pointerType;
    if (this.currentRun.firstInputMs === null) {
      this.currentRun.firstInputMs = Math.round(performance.now() - this.runStartMs);
    }
  }

  recordRideContact(): void {
    if (!this.enabled || !this.currentRun) return;
    if (this.currentRun.firstRideMs === null) {
      this.currentRun.firstRideMs = Math.round(performance.now() - this.runStartMs);
    }
  }

  setCurrentRetryLatency(ms: number): void {
    if (!this.enabled || !this.currentRun) return;
    this.currentRun.retryLatencyMs = ms;
  }

  recordHazardEncounter(hazardKind: string): number {
    const prev = this.hazardEncounterCounts.get(hazardKind) ?? 0;
    const next = prev + 1;
    this.hazardEncounterCounts.set(hazardKind, next);
    return next;
  }

  finishRun(params: {
    completed: boolean;
    distanceM: number;
    shardsCollected: number;
    hitHazard: Hazard | null;
    boundaryDeath: 'ceiling' | 'floor' | null;
    strokes: Iterable<ActiveStroke>;
    nowMs: number;
  }): void {
    if (!this.enabled || !this.currentRun) return;

    const run = this.currentRun;
    run.completed = params.completed;
    run.shardsCollected = params.shardsCollected;
    run.sessionDurationSec = Number(
      ((params.nowMs - this.sessionStartMs) / 1000).toFixed(2),
    );

    if (!params.completed) {
      run.failDistanceM = Number(params.distanceM.toFixed(1));
      if (params.hitHazard) {
        const h = params.hitHazard;
        run.failHazardId = h.id;
        const encounterIndex = this.hazardEncounterCounts.get(h.kind) ?? 1;
        run.deathTelemetry = {
          hazardId: h.id,
          telegraphShownMs:
            h.telegraphShownAtMs !== null
              ? Math.round(params.nowMs - h.telegraphShownAtMs)
              : null,
          visibleMs:
            h.firstVisibleAtMs !== null
              ? Math.round(params.nowMs - h.firstVisibleAtMs)
              : null,
          encounterIndex,
        };
      } else if (params.boundaryDeath) {
        run.failHazardId = `boundary_${params.boundaryDeath}`;
      }
    }

    run.strokes = [];
    for (const s of params.strokes) {
      // Cap logged stroke samples per stroke to keep JSON compact
      const stride = Math.max(1, Math.ceil(s.padPts.length / 24));
      const padPts: Vec2[] = [];
      const worldPts: Vec2[] = [];
      for (let i = 0; i < s.padPts.length; i += stride) {
        padPts.push({
          x: Math.round(s.padPts[i].x),
          y: Math.round(s.padPts[i].y),
        });
        worldPts.push({
          x: Math.round(s.worldPts[i].x),
          y: Math.round(s.worldPts[i].y),
        });
      }
      run.strokes.push({
        t: Math.round(s.startedAtMs - this.runStartMs),
        padPts,
        worldPts,
        touchedByTraveler: s.touchedByTraveler,
      });
    }

    this.runs.push(run);
    this.currentRun = null;
  }

  getRuns(): readonly RunRecord[] {
    return this.runs;
  }

  buildExportPayload(): TelemetryExportPayload {
    return {
      exportedAtIso: new Date().toISOString(),
      tuning: TUNING,
      runs: this.runs,
    };
  }

  downloadJson(): void {
    if (!this.enabled || typeof document === 'undefined') return;
    const blob = new Blob([JSON.stringify(this.buildExportPayload(), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `surf-the-glow-telemetry-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
