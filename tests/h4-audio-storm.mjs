/**
 * H4′ — Headless Chromium 60s OfflineAudioContext Worst-Case Storm Harness (Source 07 / C3, C5).
 *
 * Serves dist/, executes production CushionAudioEngine inside Chromium's OfflineAudioContext
 * (60s @ 44.1 kHz, 40 contacts/s, 3 crashes, shards, portal over warm ambient pad),
 * and also verifies initial platform-muted compliance (isAudioEnabled === false).
 *
 * Falsified if:
 *  - peakDbfs > -1.0 dBFS
 *  - maxDeltaSample >= 0.25 (click proxy)
 *  - realtimeRatio >= 0.5x
 *  - initial muted platform allows effectiveAudio === true after pointer click
 */

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHeadlessChromium } from './launch-browser.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, '../dist');
const outDir = resolve(__dirname, '../test-results');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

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
      res({ srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

if (!existsSync(join(distDir, 'index.html'))) {
  console.error('dist/index.html missing — run `npm run build` first.');
  process.exit(1);
}

const { srv, url } = await startStaticServer(distDir);
const browser = await launchHeadlessChromium();

try {
  // 1. Run 60-second OfflineAudioContext worst-case storm test
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__RIFTLINE__?.bridge?.isGameReadySent));

  const storm = await page.evaluate(async () => {
    return await window.__RIFTLINE__.runOfflineAudioStormTest(60, 44100);
  });

  // 2. Verify initial muted compliance: inject mock Playgama Bridge with isAudioEnabled = false
  const mutedPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mutedPage.addInitScript(() => {
    window.__BOOT_MESSAGES__ = [];
    window.bridge = {
      initialize: async () => {},
      platform: {
        id: 'youtube',
        isAudioEnabled: false,
        sendMessage: (msg) => window.__BOOT_MESSAGES__.push(msg),
        on: () => {},
      },
      game: { on: () => {} },
      storage: {
        get: async () => null,
        set: async () => {},
      },
    };
  });
  await mutedPage.goto(url, { waitUntil: 'networkidle' });
  await mutedPage.waitForFunction(() => Boolean(window.__RIFTLINE__?.bridge?.isGameReadySent));
  await mutedPage.mouse.click(200, 720);

  const mutedCheck = await mutedPage.evaluate(() => ({
    bridgeAudioEnabled: window.__RIFTLINE__.bridge.isAudioEnabled,
    effectiveAudio: window.__RIFTLINE__.audio.effectiveAudio,
    bootMessages: window.__BOOT_MESSAGES__,
  }));

  const cooldownRespected = storm.plucksTriggered > 0 && storm.plucksTriggered <= 860;
  const mutedRespected =
    mutedCheck.bridgeAudioEnabled === false &&
    mutedCheck.effectiveAudio === false &&
    mutedCheck.bootMessages.includes('game_ready');

  const passed = Boolean(storm.passed && cooldownRespected && mutedRespected);

  const report = {
    gate: "H4'",
    storm: {
      ...storm,
      peakLinear: Number(storm.peakLinear.toFixed(6)),
      peakDbfs: Number(storm.peakDbfs.toFixed(3)),
      maxDeltaSample: Number(storm.maxDeltaSample.toFixed(6)),
      renderMs: Number(storm.renderMs.toFixed(1)),
      realtimeRatio: Number(storm.realtimeRatio.toFixed(4)),
    },
    cooldownRespected,
    initialMutedCompliance: mutedCheck,
    thresholds: {
      peakDbfs: '<= -1.0 dBFS',
      maxDeltaSample: '< 0.25',
      realtimeRatio: '< 0.5x',
      initialMutedSilence: true,
    },
    passed,
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'h4-results.json'), JSON.stringify(report, null, 2));

  console.log(JSON.stringify(report, null, 2));
  if (!passed) {
    console.error("H4' FAILED");
    process.exit(1);
  }
  console.log("H4' PASSED (60s OfflineAudioContext storm + muted-boot compliance)");
} finally {
  await browser.close();
  srv.close();
}
