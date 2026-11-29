# Surf The Glow

Aspect-invariant HTML5 Canvas + 100% Procedural Web Audio vertical arcade surfing game targeting **Playgama Bridge SDK** & **YouTube Playables**.

## Highlights
- **Pure Luminous White Sliding-Window Snake Ribbon:** C1 immutable swept-capsule physics (`1/120 s` fixed timestep, render-only 2-pass Chaikin + Catmull-Rom taper, ghost-until-clear spawn guard, upward whip-launch & floaty air-catch arc).
- **Aspect-Invariant Vertical Stage + Bottom Indirect Pad (D011 / D012):** Fixed `720 u × 1000 u` visible world across mobile portrait, landscape, square, tablet, and desktop viewports with `PAD_MAP_Y_MAX = 964` (`38.5 u` clearance above floor).
- **100% Procedural Escalating Melodic Pulse (`118–124 BPM`) & Cushioned SFX:** Zero external audio assets; zero-GC pooled voices; `0m → 600m` dynamic layering; mono-safe headphone stereo width; acyclic 4-tap `~1.0 s` stereo crash echo with `80 ms` smooth retry duck; hard `<= -1 dBFS` master bus.
- **Playgama Bridge SDK Compliance:** Strict 7-step boot order, zero direct `window.ytgame` calls, zero external network requests, versioned save migration (`v1 → v2`, backward-compatible with `riftline_save_v2`), native `<dialog>` `Esc` dismissal.

## Commands
```bash
npm install
npm run dev          # Local dev server (127.0.0.1:5173)
npm run build        # Typecheck + production bundle (dist/ < 150 KiB)
npm run preview      # Serve dist/ locally (127.0.0.1:4173)
npm run test:h2      # 100,000-trial seeded physics fuzz gate
npm run test:h4      # 60s Chromium OfflineAudioContext storm + muted-boot gate
npm run test:h5      # Bundle, 0-external-network, 7-viewport, resize & save migration gate
```
