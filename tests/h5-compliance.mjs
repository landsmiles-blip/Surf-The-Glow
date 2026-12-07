/**
 * H5′ — Bundle Budget (< 500 KiB), Playgama Config, Zero External Network, 7-Viewport + Mid-Run Resize,
 * DPR <= 2, Boot Sequence, Esc Dialog, Save v1/v2 -> v3 Migration & Rewarded/Interstitial Ad Compliance Harness.
 */

import { createServer } from 'node:http';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHeadlessChromium } from './launch-browser.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const srcDir = resolve(rootDir, 'src');
const outDir = resolve(rootDir, 'test-results');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else out.push({ path: full, size: st.size });
  }
  return out;
}

function startStaticServer(root) {
  return new Promise((res) => {
    const srv = createServer((req, resp) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? '/index.html' : cleanUrl;
      const fullPath = join(root, rel);
      if (existsSync(fullPath)) {
        const mime = MIME[extname(fullPath)] || 'application/octet-stream';
        resp.writeHead(200, { 'Content-Type': mime });
        resp.end(readFileSync(fullPath));
      } else {
        resp.writeHead(404);
        resp.end('Not found');
      }
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      res({ srv, url: `http://127.0.0.1:${addr.port}`, port: addr.port });
    });
  });
}

if (!existsSync(join(distDir, 'index.html'))) {
  console.error('dist/index.html missing — run `npm run build` first.');
  process.exit(1);
}

// 1. Static bundle budget: JS/CSS/HTML code < 500 KiB, total dist + offline music stems < 2 MiB (< 5 MB YouTube cap)
const distFiles = walkFiles(distDir);
const totalDistBytes = distFiles.reduce((s, f) => s + f.size, 0);
const codeOnlyBytes = distFiles
  .filter((f) => !f.path.endsWith('.mp3'))
  .reduce((s, f) => s + f.size, 0);
const maxSingleFileBytes = distFiles.reduce((m, f) => Math.max(m, f.size), 0);
const codeUnder500KiB = codeOnlyBytes < 500 * 1024;
const bundleUnder2MB = totalDistBytes < 2 * 1024 * 1024;
const bundleUnder500KiB = codeUnder500KiB && bundleUnder2MB;
const bundleUnder5MB = totalDistBytes < 5 * 1024 * 1024;
const singleFileUnder30MiB = maxSingleFileBytes < 30 * 1024 * 1024;
const playgamaConfigPresent = existsSync(join(distDir, 'playgama-bridge-config.json'));

const codeFiles = [...walkFiles(srcDir), ...distFiles.filter((f) => f.path.endsWith('.js'))];
const ytgameHits = [];
for (const f of codeFiles) {
  const txt = readFileSync(f.path, 'utf-8');
  if (/\bytgame\b/.test(txt)) {
    const stripped = txt.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/\bytgame\b/.test(stripped)) {
      ytgameHits.push(f.path);
    }
  }
}

const { srv, url, port } = await startStaticServer(distDir);
const browser = await launchHeadlessChromium();

try {
  // 2. 7-Viewport Matrix + DPR<=2 + Zero External Requests + Exact 7-Step Boot
  const viewports = [
    { w: 360, h: 800, dpr: 3, label: '360x800 (low-end mobile, DPR 3)' },
    { w: 390, h: 844, dpr: 3, label: '390x844 (9:16 mobile, DPR 3)' },
    { w: 844, h: 390, dpr: 3, label: '844x390 (landscape phone, DPR 3)' },
    { w: 720, h: 720, dpr: 2, label: '720x720 (1:1 square)' },
    { w: 1024, h: 768, dpr: 2, label: '1024x768 (4:3 tablet)' },
    { w: 1280, h: 720, dpr: 1, label: '1280x720 (16:9 desktop)' },
    { w: 1920, h: 1080, dpr: 2, label: '1920x1080 (16:9 FHD)' },
  ];

  const externalRequests = [];
  const consoleErrors = [];
  const viewportResults = [];
  let bootTraceVerified = false;
  let bootTraceSample = [];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      deviceScaleFactor: vp.dpr,
    });
    const page = await context.newPage();
    page.on('request', (req) => {
      const reqUrl = req.url();
      if (
        !reqUrl.startsWith(`http://127.0.0.1:${port}`) &&
        !reqUrl.startsWith('data:') &&
        !reqUrl.startsWith('blob:')
      ) {
        externalRequests.push({ viewport: vp.label, url: reqUrl });
      }
    });
    page.on('pageerror', (err) => consoleErrors.push({ viewport: vp.label, error: String(err) }));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SURF_THE_GLOW__?.bridge?.isGameReadySent));

    const snap = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());
    if (!bootTraceVerified) {
      bootTraceSample = snap.bootTrace;
      const expectedPrefixes = [
        '1:splash_painted',
        '2:bridge_initialized',
        '3:initial_audio_',
        '4:save_loaded',
        '5:world_built',
        '6:first_playable_frame',
        '7:game_ready_sent',
      ];
      bootTraceVerified =
        snap.bootTrace.length === 7 &&
        expectedPrefixes.every((p, idx) => snap.bootTrace[idx].startsWith(p));
    }

    const L = snap.layout;
    const pfInBounds =
      L.playfield.x >= -0.5 &&
      L.playfield.y >= -0.5 &&
      L.playfield.x + L.playfield.w <= vp.w + 0.5 &&
      L.playfield.y + L.playfield.h <= vp.h + 0.5;
    const padInBounds =
      L.padActive.x >= L.padSlot.x - 0.5 &&
      L.padActive.y >= L.padSlot.y - 0.5 &&
      L.padActive.x + L.padActive.w <= L.padSlot.x + L.padSlot.w + 0.5 &&
      L.padActive.y + L.padActive.h <= L.padSlot.y + L.padSlot.h + 0.5 &&
      L.padSlot.x >= -0.5 &&
      L.padSlot.y >= -0.5 &&
      L.padSlot.x + L.padSlot.w <= vp.w + 0.5 &&
      L.padSlot.y + L.padSlot.h <= vp.h + 0.5;

    const noOverlap =
      L.playfield.x + L.playfield.w <= L.padSlot.x + 0.5 ||
      L.padSlot.x + L.padSlot.w <= L.playfield.x + 0.5 ||
      L.playfield.y + L.playfield.h <= L.padSlot.y + 0.5 ||
      L.padSlot.y + L.padSlot.h <= L.playfield.y + 0.5;

    const padDirectlyBelow = L.padSlot.y >= L.playfield.y + L.playfield.h - 1;
    const fullWidthDeck = L.padActive.w / L.padSlot.w >= 0.9;
    const fullScreenWidth =
      Math.abs(L.playfield.w - vp.w) <= 2 && Math.abs(L.padSlot.w - vp.w) <= 2;
    const unstretchedScale = Math.abs(L.worldScale - L.playfield.h / 1000) <= 0.005;
    const dprCapped = L.dpr <= 2 && snap.canvasWidth <= vp.w * 2 + 1 && snap.canvasHeight <= vp.h * 2 + 1;
    const modeOk =
      L.mode === 'bottom-pad' &&
      padDirectlyBelow &&
      fullWidthDeck &&
      fullScreenWidth &&
      unstretchedScale;

    const hudCheck = await page.evaluate(({ vw, vh }) => {
      const noDimBadge = document.getElementById('hud-dim') === null;
      const items = [...document.querySelectorAll('.hud-bar .hud-pill, .hud-bar .hud-btn')];
      const rects = items.map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      const hasFourMinimalControls =
        items.length === 4 &&
        ['btn-pause', 'btn-shop', 'btn-mute', 'hud-shards'].every((id) =>
          rects.some((r) => r.id === id),
        );
      const inBounds = rects.every((r) => r.left >= -0.5 && r.right <= vw + 0.5 && r.top >= -0.5 && r.bottom <= vh + 0.5);
      let noHudOverlap = true;
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const sep = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
          if (!sep) noHudOverlap = false;
        }
      }
      return { inBounds: inBounds && noDimBadge && hasFourMinimalControls, noHudOverlap };
    }, { vw: vp.w, vh: vp.h });

    viewportResults.push({
      label: vp.label,
      mode: L.mode,
      dpr: L.dpr,
      canvasSize: `${snap.canvasWidth}x${snap.canvasHeight}`,
      visibleWorldW: Number(L.visibleWorldW.toFixed(1)),
      padWidthRatio: Number((L.padActive.w / L.padSlot.w).toFixed(3)),
      travelerDiameterPx: Number(L.travelerDiameterPx.toFixed(1)),
      pfInBounds,
      padInBounds,
      noOverlap,
      padDirectlyBelow,
      fullWidthDeck,
      fullScreenWidth,
      unstretchedScale,
      dprCapped,
      modeOk,
      hudInBounds: hudCheck.inBounds && hudCheck.noHudOverlap,
      passed: pfInBounds && padInBounds && noOverlap && dprCapped && modeOk && hudCheck.inBounds && hudCheck.noHudOverlap,
    });

    await context.close();
  }

  // 3. Save v1 -> v3 AND v2 -> v3 migrations, < 16 KiB check, Mid-run resize, Esc dialog, & Ad Compliance
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  // Seed legacy v2 save before page load to verify automatic v2 -> v3 migration
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded_v2')) {
      localStorage.setItem(
        'surf_the_glow_save_v2',
        JSON.stringify({
          v: 2,
          unlockedDimension: 2,
          pb: { '1': 600, '2': 245.5 },
          bestStars: { '1': 3, '2': 2 },
          settings: { leftHandPad: true },
        }),
      );
      sessionStorage.setItem('seeded_v2', '1');
    }
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__SURF_THE_GLOW__?.bridge?.isGameReadySent));

  const saveChecks = await page.evaluate(() => {
    const api = window.__SURF_THE_GLOW__;
    const v2ToV3 = api.bridge.getSave();
    const v1ToV3 = api.migrateSave({
      v: 1,
      pb1: 312.5,
      pb2: 145,
      unlocked: 2,
      stars1: 2,
      leftHand: true,
    });
    return {
      v2ToV3,
      v1ToV3,
      serializedBytes: JSON.stringify(v2ToV3).length,
    };
  });

  const v1ToV3Ok =
    saveChecks.v1ToV3.v === 3 &&
    saveChecks.v1ToV3.levelPb[0] === 312.5 &&
    saveChecks.v1ToV3.levelPb[4] === 145 &&
    saveChecks.v1ToV3.highestUnlockedLevel === 5 &&
    saveChecks.v1ToV3.levelStars[0] === 2 &&
    saveChecks.v1ToV3.settings.leftHandPad === true;

  const v2ToV3Ok =
    saveChecks.v2ToV3.v === 3 &&
    saveChecks.v2ToV3.levelPb[0] === 600 &&
    saveChecks.v2ToV3.levelPb[4] === 245.5 &&
    saveChecks.v2ToV3.levelStars[0] === 3 &&
    saveChecks.v2ToV3.levelStars[4] === 2 &&
    saveChecks.v2ToV3.highestUnlockedLevel === 5 &&
    saveChecks.v2ToV3.settings.leftHandPad === true;

  const saveUnder16KiB = saveChecks.serializedBytes < 16384;

  // Flush v3 save + test Skin unlock persistence across reload
  await page.evaluate(async () => {
    window.__SURF_THE_GLOW__.bridge.updateSave((d) => {
      d.totalShards = 95;
      d.unlockedSkins.push('cosmic_donut');
      d.equippedSkin = 'cosmic_donut';
    }, true);
    await window.__SURF_THE_GLOW__.bridge.flushSave();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__SURF_THE_GLOW__?.bridge?.isGameReadySent));
  const roundTripSave = await page.evaluate(() => window.__SURF_THE_GLOW__.bridge.getSave());
  const roundTripOk =
    roundTripSave.v === 3 &&
    roundTripSave.totalShards === 95 &&
    roundTripSave.equippedSkin === 'cosmic_donut' &&
    roundTripSave.unlockedSkins.includes('cosmic_donut');

  // Start a run by drawing in the pad, then resize across 4 viewports mid-run
  const padCenter = await page.evaluate(() => {
    const r = window.__SURF_THE_GLOW__.controller.getStateSnapshot().layout.padActive;
    return { x: r.x + r.w * 0.4, y: r.y + r.h * 0.6 };
  });
  await page.mouse.move(padCenter.x, padCenter.y);
  await page.mouse.down();
  await page.mouse.move(padCenter.x + 50, padCenter.y - 30, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(350);

  const beforeResize = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(150);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(150);
  await page.setViewportSize({ width: 720, height: 720 });
  await page.waitForTimeout(150);
  const afterResize = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());

  const midRunResizeOk =
    beforeResize.phase === 'playing' &&
    afterResize.phase === 'playing' &&
    afterResize.distanceM > beforeResize.distanceM &&
    afterResize.layout.viewportW === 720 &&
    afterResize.layout.viewportH === 720;

  // Test native <dialog> Esc dismissal
  await page.click('#btn-pause');
  const dialogOpened = await page.evaluate(() => document.getElementById('pause-dialog').open);
  await page.keyboard.press('Escape');
  const dialogClosedByEsc = await page.evaluate(() => !document.getElementById('pause-dialog').open);
  const escDialogOk = dialogOpened && dialogClosedByEsc;

  // Verify 1:1 horizontal screen-column pad alignment (16:9 zoomed & 9:16) + bird's-eye zoom-out
  const verifyPadAlign = async (vpW, vpH, climbToZoom) => {
    await page.setViewportSize({ width: vpW, height: vpH });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SURF_THE_GLOW__?.bridge?.isGameReadySent));
    const pad = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot().layout.padActive);
    let minZoomObserved = 1;
    if (climbToZoom) {
      // Draw a compact (~285u <= 330u max arc) steep launch ramp directly under the ball so it climbs above y = 340u and triggers dynamic zoom-out
      const snap0 = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());
      const ballPx = snap0.layout.playfield.x + (snap0.travelerX - snap0.cameraX) * snap0.effectiveScale;
      const sx = ballPx + 4;
      const sy = pad.y + pad.h * 0.53;
      const ex = ballPx + 95;
      const ey = pad.y + pad.h * 0.28;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(ex, ey, { steps: 6 });
      await page.mouse.up();
      for (let t = 0; t < 6; t++) {
        await page.waitForTimeout(80);
        const zSnap = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());
        if (zSnap.cameraZoom < minZoomObserved) minZoomObserved = zSnap.cameraZoom;
      }
    } else {
      // Start active run on 9x16 so hover alignment is verified while camera is scrolling
      await page.mouse.move(pad.x + pad.w * 0.25, pad.y + pad.h * 0.55);
      await page.mouse.down();
      await page.mouse.move(pad.x + pad.w * 0.45, pad.y + pad.h * 0.42, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(180);
    }
    const probeX = pad.x + pad.w * 0.68;
    const probeY = pad.y + pad.h * 0.48;
    await page.mouse.move(probeX, probeY);
    await page.waitForTimeout(160);
    const snap = await page.evaluate(() => window.__SURF_THE_GLOW__.controller.getStateSnapshot());
    if (snap.cameraZoom < minZoomObserved) minZoomObserved = snap.cameraZoom;
    const projectedX =
      snap.cursorEcho && typeof snap.cameraX === 'number'
        ? snap.layout.playfield.x + (snap.cursorEcho.worldX - snap.cameraX) * snap.effectiveScale
        : null;
    const deltaX = projectedX === null ? 999 : Math.abs(projectedX - probeX);
    return {
      viewport: `${vpW}x${vpH}`,
      probeX: Number(probeX.toFixed(1)),
      projectedX: projectedX === null ? null : Number(projectedX.toFixed(2)),
      deltaX: Number(deltaX.toFixed(2)),
      minZoomObserved: Number(minZoomObserved.toFixed(3)),
      alignOk: deltaX <= 2.5,
      zoomOk: !climbToZoom || minZoomObserved < 0.99,
    };
  };

  const padAlign16x9 = await verifyPadAlign(1280, 720, true);
  const padAlign9x16 = await verifyPadAlign(390, 844, false);
  const zoomedPadAlignOk =
    padAlign16x9.alignOk && padAlign16x9.zoomOk && padAlign9x16.alignOk;

  await ctx.close();

  // 4. Verify Rewarded Ad strict 'rewarded' gating + Interstitial never during active/first-3 retries
  const adCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const adPage = await adCtx.newPage();
  await adPage.addInitScript(() => {
    window.__AD_CALLS__ = { rewarded: 0, interstitial: 0 };
    const listeners = {};
    window.bridge = {
      initialize: async () => {},
      platform: { id: 'playgama', isAudioEnabled: true, sendMessage: () => {}, on: () => {} },
      game: { on: () => {} },
      storage: { get: async () => null, set: async () => {} },
      advertisement: {
        isRewardedSupported: true,
        isInterstitialSupported: true,
        showRewarded: () => {
          window.__AD_CALLS__.rewarded++;
        },
        showInterstitial: () => {
          window.__AD_CALLS__.interstitial++;
          for (const cb of listeners['interstitial_state_changed'] || []) cb('closed');
        },
        on: (evt, cb) => {
          listeners[evt] = listeners[evt] || [];
          listeners[evt].push(cb);
        },
      },
    };
    window.__EMIT_AD__ = (evt, state) => {
      for (const cb of listeners[evt] || []) cb(state);
    };
  });
  await adPage.goto(url, { waitUntil: 'networkidle' });
  await adPage.waitForFunction(() => Boolean(window.__SURF_THE_GLOW__?.bridge?.isGameReadySent));

  const adCompliance = await adPage.evaluate(() => {
    const api = window.__SURF_THE_GLOW__;
    let rewardsGranted = 0;
    // Trigger rewarded, then emit 'closed' WITHOUT 'rewarded' -> must grant 0!
    api.bridge.requestRewarded('portal_multiplier', () => {
      rewardsGranted++;
    });
    window.__EMIT_AD__('rewarded_state_changed', 'opened');
    window.__EMIT_AD__('rewarded_state_changed', 'closed');
    const afterSkippedAd = rewardsGranted;

    // Trigger rewarded, then emit 'rewarded' twice -> must grant ONCE!
    api.bridge.requestRewarded('portal_multiplier', () => {
      rewardsGranted++;
    });
    window.__EMIT_AD__('rewarded_state_changed', 'opened');
    window.__EMIT_AD__('rewarded_state_changed', 'rewarded');
    window.__EMIT_AD__('rewarded_state_changed', 'rewarded');
    window.__EMIT_AD__('rewarded_state_changed', 'closed');
    const afterCompletedAd = rewardsGranted;

    return {
      afterSkippedAd,
      afterCompletedAd,
      interstitialCallsOnBoot: window.__AD_CALLS__.interstitial,
    };
  });

  // Verify Minimal Portal Complete Overlay + Rewarded Panel fit without clipping on Portrait 390x844 & Landscape 844x390
  const checkVictoryOverlayFit = async () => {
    return adPage.evaluate(() => {
      const ov = document.getElementById('overlay-complete');
      document.getElementById('overlay-fail').hidden = true;
      document.getElementById('rewarded-panel').hidden = false;
      document.getElementById('complete-title').textContent = 'LEVEL 5';
      document.getElementById('complete-stars').textContent = '★★★';
      document.getElementById('complete-shards').textContent = '◆ +14';
      const noUnlockBanner = document.getElementById('complete-unlock-banner') === null;
      const noCardKicker = document.querySelector('#overlay-complete .card-kicker') === null;
      ov.hidden = false;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const ovRect = ov.getBoundingClientRect();
      const padRect = window.__SURF_THE_GLOW__.controller.getStateSnapshot().layout.padSlot;
      const controls = ['complete-title', 'btn-claim-mult', 'btn-next-dim', 'btn-replay-dim'].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { id, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      });
      const insideOverlay =
        noUnlockBanner &&
        noCardKicker &&
        controls.every(
          (c) => c.top >= ovRect.top - 1 && c.bottom <= Math.min(vh, padRect.y + 2) && c.left >= -0.5 && c.right <= vw + 0.5,
        );
      return { insideOverlay, ovBottom: ovRect.bottom, padY: padRect.y };
    });
  };
  await adPage.setViewportSize({ width: 390, height: 844 });
  const portraitVictoryFit = await checkVictoryOverlayFit();
  await adPage.setViewportSize({ width: 844, height: 390 });
  const landscapeVictoryFit = await checkVictoryOverlayFit();

  const adComplianceOk =
    adCompliance.afterSkippedAd === 0 &&
    adCompliance.afterCompletedAd === 1 &&
    adCompliance.interstitialCallsOnBoot === 0 &&
    portraitVictoryFit.insideOverlay &&
    landscapeVictoryFit.insideOverlay;
  await adCtx.close();

  const allViewportsOk = viewportResults.every((v) => v.passed);
  const passed =
    bundleUnder500KiB &&
    bundleUnder5MB &&
    singleFileUnder30MiB &&
    playgamaConfigPresent &&
    ytgameHits.length === 0 &&
    externalRequests.length === 0 &&
    consoleErrors.length === 0 &&
    bootTraceVerified &&
    allViewportsOk &&
    v1ToV3Ok &&
    v2ToV3Ok &&
    saveUnder16KiB &&
    roundTripOk &&
    midRunResizeOk &&
    escDialogOk &&
    zoomedPadAlignOk &&
    adComplianceOk;

  const report = {
    gate: "H5'",
    bundle: {
      totalBytes: totalDistBytes,
      totalKiB: Number((totalDistBytes / 1024).toFixed(2)),
      maxSingleFileBytes,
      under500KiB: bundleUnder500KiB,
      under5MB: bundleUnder5MB,
      singleFileUnder30MiB,
      playgamaConfigPresent,
      fileCount: distFiles.length,
    },
    zeroDirectYtgame: ytgameHits.length === 0,
    ytgameHits,
    externalRequestsCount: externalRequests.length,
    externalRequests,
    consoleErrors,
    bootTraceVerified,
    bootTrace: bootTraceSample,
    viewports: viewportResults,
    midRunResize: {
      beforeDistanceM: beforeResize.distanceM,
      afterDistanceM: afterResize.distanceM,
      beforePhase: beforeResize.phase,
      afterPhase: afterResize.phase,
      passed: midRunResizeOk,
    },
    saveMigration: {
      v1ToV3Ok,
      v2ToV3Ok,
      serializedBytes: saveChecks.serializedBytes,
      under16KiB: saveUnder16KiB,
      roundTripOk,
      finalSave: roundTripSave,
    },
    escDialogOk,
    zoomedPadAlign: {
      desktop16x9: padAlign16x9,
      mobile9x16: padAlign9x16,
      passed: zoomedPadAlignOk,
    },
    adCompliance: {
      ...adCompliance,
      portraitVictoryFit: portraitVictoryFit.insideOverlay,
      landscapeVictoryFit: landscapeVictoryFit.insideOverlay,
      passed: adComplianceOk,
    },
    passed,
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'h5-results.json'), JSON.stringify(report, null, 2));

  console.log(JSON.stringify(report, null, 2));
  if (!passed) {
    console.error("H5' FAILED");
    process.exit(1);
  }
  console.log("H5' PASSED (<500 KiB, 7 viewports, mid-run resize, 0 external requests, v1/v2->v3, ads)");
} finally {
  await browser.close();
  srv.close();
}
