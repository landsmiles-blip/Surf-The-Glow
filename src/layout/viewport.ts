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
  /** Centered vertical arcade stage rectangle in CSS pixels */
  stage: Rect;
  /** Playfield rectangle in CSS pixels showing the constant 720x1000 world */
  playfield: Rect;
  /** CSS pixels per world unit inside the playfield */
  worldScale: number;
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

export interface MappedPointer {
  worldX: number;
  worldY: number;
  /** Normalized [0, 1] inside active pad */
  u: number;
  v: number;
  inPadSlot: boolean;
  inPlayfield: boolean;
}

const MAP_WORLD_W = TUNING.PAD_MAP_REL_X_MAX - TUNING.PAD_MAP_REL_X_MIN; // 568u
const MAP_WORLD_H = TUNING.PAD_MAP_Y_MAX - TUNING.PAD_MAP_Y_MIN; // 840u

export function computeLayout(
  viewportW: number,
  viewportH: number,
  leftHandPad = false,
  rawDpr: number = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
): LayoutMetrics {
  const safeW = Math.max(240, Math.floor(viewportW));
  const safeH = Math.max(240, Math.floor(viewportH));
  const dpr = Math.min(TUNING.MAX_DPR, Math.max(1, rawDpr));

  // Director Override D011: Always render a centered vertical arcade stage
  // with the full-width indirect pad directly below the playfield.
  const aspect = safeW / safeH;
  let stageW = safeW;
  if (aspect > TUNING.STAGE_WIDE_ASPECT_THRESHOLD) {
    const widthRatio =
      safeH <= TUNING.STAGE_SHORT_HEIGHT_THRESHOLD_PX
        ? TUNING.STAGE_SHORT_HEIGHT_WIDTH_RATIO
        : TUNING.STAGE_HEIGHT_WIDTH_RATIO;
    stageW = Math.min(safeW, Math.round(safeH * widthRatio));
  }

  const stage: Rect = {
    x: (safeW - stageW) * 0.5,
    y: 0,
    w: stageW,
    h: safeH,
  };

  // Top 72% of stage hosts the constant 720u x 1000u playfield
  const pfSlotH = Math.floor(stage.h * TUNING.STAGE_PLAYFIELD_FRACTION);
  const worldScale = Math.min(
    stage.w / TUNING.WORLD_WIDTH,
    pfSlotH / TUNING.WORLD_HEIGHT,
  );
  const pfW = TUNING.WORLD_WIDTH * worldScale;
  const pfH = TUNING.WORLD_HEIGHT * worldScale;
  const playfield: Rect = {
    x: stage.x + (stage.w - pfW) * 0.5,
    y: stage.y + (pfSlotH - pfH), // Flush to luminous horizon bar; gives top HUD headroom on tall phones
    w: pfW,
    h: pfH,
  };

  // Pad slot sits directly below playfield, spanning full stage width and remaining ~28% height
  const padY = playfield.y + playfield.h;
  const padSlot: Rect = {
    x: stage.x,
    y: padY,
    w: stage.w,
    h: stage.y + stage.h - padY,
  };

  // Generous horizontal drawing deck (~94% of padSlot.w x ~88% of padSlot.h)
  const actW = padSlot.w * TUNING.PAD_ACTIVE_WIDTH_FRACTION;
  const actH = padSlot.h * TUNING.PAD_ACTIVE_HEIGHT_FRACTION;
  const padActive: Rect = {
    x: padSlot.x + (padSlot.w - actW) * 0.5,
    y: padSlot.y + (padSlot.h - actH) * 0.5,
    w: actW,
    h: actH,
  };

  const worldUnitsPerPadPxX = MAP_WORLD_W / padActive.w;
  const worldUnitsPerPadPxY = MAP_WORLD_H / padActive.h;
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
    padSlot,
    padActive,
    worldUnitsPerPadPxX,
    worldUnitsPerPadPxY,
    anisotropy,
    mapWorldW: MAP_WORLD_W,
    mapWorldH: MAP_WORLD_H,
    travelerDiameterPx: TUNING.TRAVELER_RADIUS * 2 * worldScale,
  };
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * Map CSS pointer coordinates in the indirect pad to exact world coordinates (D011, D017.5).
 * Pad X strictly maps to [travelerX - 50u, travelerX + 518u] (0% dead width).
 * Pad Y maps to [80u, 964u] + camera-synced upward shift (bounded to -160u) so high climbs keep feel.
 */
export function mapPadPointerToWorld(
  clientX: number,
  clientY: number,
  travelerX: number,
  layout: LayoutMetrics,
  cameraY = 0,
): MappedPointer {
  const { padActive, padSlot, playfield } = layout;
  const rawU = (clientX - padActive.x) / padActive.w;
  const rawV = (clientY - padActive.y) / padActive.h;
  const u = Math.max(0, Math.min(1, rawU));
  const v = Math.max(0, Math.min(1, rawV));

  const padShiftY =
    cameraY < 0
      ? Math.max(-TUNING.PAD_CAMERA_SHIFT_MAX_UP_U, cameraY * TUNING.PAD_CAMERA_SHIFT_FACTOR)
      : 0;
  const worldX = travelerX + TUNING.PAD_MAP_REL_X_MIN + u * layout.mapWorldW;
  const worldY = TUNING.PAD_MAP_Y_MIN + padShiftY + v * layout.mapWorldH;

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
): { x: number; y: number } {
  return {
    x: layout.playfield.x + (worldX - cameraX) * layout.worldScale,
    y: layout.playfield.y + (worldY - cameraY) * layout.worldScale,
  };
}
