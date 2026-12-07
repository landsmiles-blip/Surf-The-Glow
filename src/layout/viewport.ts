import { TUNING } from '../tuning.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type LayoutMode = 'bottom-pad';

export interface LayoutMetrics {
  viewportW: number;
  viewportH: number;
  dpr: number;
  mode: LayoutMode;
  /** Retained for save-schema compatibility; bottom pad is always centered below playfield */
  leftHandPad: boolean;
  /** Full-screen adaptive stage rectangle in CSS pixels */
  stage: Rect;
  /** Full-width top 72% playfield rectangle in CSS pixels */
  playfield: Rect;
  /** Base CSS pixels per world unit (fixed vertical scale: playfield.h / WORLD_HEIGHT) */
  worldScale: number;
  /** Base unzoomed visible world width (expands cleanly with aspect ratio, zero stretching) */
  visibleWorldW: number;
  /** Base unzoomed visible world height (locked to WORLD_HEIGHT = 1000u) */
  visibleWorldH: number;
  /** Outer translucent pad slot rectangle directly below playfield */
  padSlot: Rect;
  /** Generous horizontal drawing deck inside padSlot (~94% width x ~88% height) */
  padActive: Rect;
  /** World units per CSS pixel on pad X */
  worldUnitsPerPadPxX: number;
  /** World units per CSS pixel on pad Y */
  worldUnitsPerPadPxY: number;
  /** Ratio worldUnitsPerPadPxY / worldUnitsPerPadPxX */
  anisotropy: number;
  /** Mapped world window dimensions */
  mapWorldW: number;
  mapWorldH: number;
  /** Traveler visual diameter in CSS pixels */
  travelerDiameterPx: number;
}

export interface CameraFrame {
  cameraX: number;
  targetCameraY: number;
  visibleWorldW: number;
  visibleWorldH: number;
  effectiveScale: number;
  zoom: number;
}

export interface MappedPointer {
  worldX: number;
  worldY: number;
  /** Normalized [0, 1] inside active pad */
  u: number;
  v: number;
  inPadSlot: boolean;
  inPlayfield: boolean;
}

export function computeLayout(
  viewportW: number,
  viewportH: number,
  leftHandPad = false,
  rawDpr: number = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
): LayoutMetrics {
  const safeW = Math.max(240, Math.floor(viewportW));
  const safeH = Math.max(240, Math.floor(viewportH));
  const dpr = Math.min(TUNING.MAX_DPR, Math.max(1, rawDpr));

  // D022: Full-Screen Adaptive Viewport on ALL aspect ratios (16:9, 1:1, 9:16).
  // Top 72% full-width playfield + bottom 28% full-width translucent drawing pad;
  // fixed vertical scale (WORLD_HEIGHT = 1000u) lets horizontal view expand without stretching.
  const stage: Rect = {
    x: 0,
    y: 0,
    w: safeW,
    h: safeH,
  };

  const pfH = Math.floor(stage.h * TUNING.STAGE_PLAYFIELD_FRACTION);
  const worldScale = pfH / TUNING.WORLD_HEIGHT;
  const playfield: Rect = {
    x: 0,
    y: 0,
    w: safeW,
    h: pfH,
  };
  const visibleWorldH = TUNING.WORLD_HEIGHT;
  const visibleWorldW = safeW / worldScale;

  const padY = playfield.y + playfield.h;
  const padSlot: Rect = {
    x: 0,
    y: padY,
    w: safeW,
    h: stage.h - padY,
  };

  const actW = padSlot.w * TUNING.PAD_ACTIVE_WIDTH_FRACTION;
  const actH = padSlot.h * TUNING.PAD_ACTIVE_HEIGHT_FRACTION;
  const padActive: Rect = {
    x: padSlot.x + (padSlot.w - actW) * 0.5,
    y: padSlot.y + (padSlot.h - actH) * 0.5,
    w: actW,
    h: actH,
  };

  const mapWorldW = visibleWorldW;
  const mapWorldH = TUNING.PAD_MAP_Y_MAX - TUNING.PAD_MAP_Y_MIN;
  const worldUnitsPerPadPxX = mapWorldW / padActive.w;
  const worldUnitsPerPadPxY = mapWorldH / padActive.h;
  const anisotropy = worldUnitsPerPadPxY / worldUnitsPerPadPxX;

  return {
    viewportW: safeW,
    viewportH: safeH,
    dpr,
    mode: 'bottom-pad',
    leftHandPad,
    stage,
    playfield,
    worldScale,
    visibleWorldW,
    visibleWorldH,
    padSlot,
    padActive,
    worldUnitsPerPadPxX,
    worldUnitsPerPadPxY,
    anisotropy,
    mapWorldW,
    mapWorldH,
    travelerDiameterPx: TUNING.TRAVELER_RADIUS * 2 * worldScale,
  };
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * Compute D022 active zoomed world window anchored cleanly to traveler position.
 * As cameraZoom decreases from 1.0 -> 0.52, the floor remains anchored near bottom while overhead sky opens.
 */
export function computeCameraFrame(
  travelerX: number,
  travelerY: number,
  cameraZoom: number,
  layout: LayoutMetrics,
): CameraFrame {
  const zoom = Math.max(TUNING.CAMERA_MIN_ZOOM, Math.min(1, cameraZoom));
  const effectiveScale = layout.worldScale * zoom;
  const visibleWorldW = layout.playfield.w / effectiveScale;
  const visibleWorldH = layout.playfield.h / effectiveScale;
  const anchorWorldX = Math.max(
    TUNING.TRAVELER_VIEWPORT_X,
    Math.min(340 / zoom, visibleWorldW * TUNING.CAMERA_ANCHOR_X_FRAC),
  );
  const cameraX = travelerX - anchorWorldX;
  const baseCameraY = TUNING.WORLD_HEIGHT - visibleWorldH;
  const targetCameraY = Math.max(-1280, Math.min(baseCameraY, travelerY - 190));

  return {
    cameraX,
    targetCameraY,
    visibleWorldW,
    visibleWorldH,
    effectiveScale,
    zoom,
  };
}

/**
 * Map CSS pointer coordinates in the indirect pad 1:1 to the active zoomed playfield viewport (D022).
 * Horizontal X aligns 1:1 with the visual screen X column directly above the finger; vertical Y spans
 * [cameraY + margin, cameraY + visibleWorldH - margin] so players can always catch anywhere they see.
 */
export function mapPadPointerToWorld(
  clientX: number,
  clientY: number,
  travelerX: number,
  layout: LayoutMetrics,
  cameraY = 0,
  cameraZoom = 1,
  cameraXOverride?: number,
): MappedPointer {
  const { padActive, padSlot, playfield } = layout;
  const rawU = (clientX - padActive.x) / padActive.w;
  const rawV = (clientY - padActive.y) / padActive.h;
  const u = Math.max(0, Math.min(1, rawU));
  const v = Math.max(0, Math.min(1, rawV));

  const zoom = Math.max(TUNING.CAMERA_MIN_ZOOM, Math.min(1, cameraZoom));
  const effectiveScale = layout.worldScale * zoom;
  const visH = playfield.h / effectiveScale;
  const cameraX =
    cameraXOverride ?? computeCameraFrame(travelerX, 0, zoom, layout).cameraX;

  const clampedPxX = Math.max(
    playfield.x + 12,
    Math.min(playfield.x + playfield.w - 12, clientX),
  );
  const worldX = cameraX + (clampedPxX - playfield.x) / effectiveScale;
  const marginY = visH * 0.04;
  const worldY = cameraY + marginY + v * (visH - 2 * marginY);

  return {
    worldX,
    worldY,
    u,
    v,
    inPadSlot: pointInRect(clientX, clientY, padSlot),
    inPlayfield: pointInRect(clientX, clientY, playfield),
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  cameraX: number,
  layout: LayoutMetrics,
  cameraY = 0,
  cameraZoom = 1,
): { x: number; y: number } {
  const scale = layout.worldScale * cameraZoom;
  return {
    x: layout.playfield.x + (worldX - cameraX) * scale,
    y: layout.playfield.y + (worldY - cameraY) * scale,
  };
}
