import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launchHeadlessChromium } from '../tests/launch-browser.mjs';

const outDir = resolve('C:/Users/OBEC/.gemini/antigravity/brain/6e8ac0a0-b508-49d9-9b70-a36fda5d43bb/scratch/audit-shots-v2');
mkdirSync(outDir, { recursive: true });

const url = 'http://127.0.0.1:4173/';
const browser = await launchHeadlessChromium();

try {
  // 1. Portrait 390x844: Ready + Playing (calligraphic ribbon + pad sparkles) + Hazards + Fail screen
  const ctxP = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctxP.newPage();
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => Boolean(window.__RIFTLINE__?.bridge?.isGameReadySent));
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${outDir}/01-portrait-ready.png` });

  // Draw two crisp discrete calligraphic swoops (separated by clean open air, never one continuous wire!)
  const pad = await p.evaluate(() => window.__RIFTLINE__.controller.getStateSnapshot().layout.padActive);
  await p.mouse.move(pad.x + pad.w * 0.14, pad.y + pad.h * 0.66);
  await p.mouse.down();
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    await p.mouse.move(
      pad.x + pad.w * (0.14 + 0.30 * t),
      pad.y + pad.h * (0.66 - 0.18 * Math.sin(t * Math.PI)),
    );
    await p.waitForTimeout(28);
  }
  await p.mouse.up();
  await p.waitForTimeout(160);

  await p.mouse.move(pad.x + pad.w * 0.42, pad.y + pad.h * 0.56);
  await p.mouse.down();
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    await p.mouse.move(
      pad.x + pad.w * (0.42 + 0.30 * t),
      pad.y + pad.h * (0.56 - 0.16 * Math.sin(t * Math.PI)),
    );
    await p.waitForTimeout(28);
  }
  await p.screenshot({ path: `${outDir}/02-portrait-playing.png` });
  await p.mouse.up();

  // Glide across two auto-gapped discrete calligraphic arcs into D1 hazards (165m+)
  await p.mouse.move(pad.x + pad.w * 0.25, pad.y + pad.h * 0.62);
  await p.mouse.down();
  for (let i = 1; i <= 20; i++) {
    const t = i / 20;
    await p.mouse.move(
      pad.x + pad.w * (0.25 + 0.35 * Math.sin(t * Math.PI)),
      pad.y + pad.h * (0.62 - 0.08 * Math.sin(t * Math.PI * 2)),
    );
    await p.waitForTimeout(160);
  }
  await p.screenshot({ path: `${outDir}/03-portrait-hazards.png` });
  await p.mouse.up();

  // Wait for floor/hazard death after 150m to capture the Fail Overlay + Journey Bar + TAP TO RESTART
  await p.waitForFunction(
    () => window.__RIFTLINE__.controller.getStateSnapshot().phase === 'dead',
    { timeout: 12000 },
  ).catch(() => {});
  await p.waitForTimeout(420);
  await p.screenshot({ path: `${outDir}/06-portrait-fail-overlay.png` });
  await ctxP.close();

  // 2. Desktop 1280x720: Centered vertical stage + bottom pad (ZERO side panel!) + Dimension 2
  const ctxD = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const d = await ctxD.newPage();
  await d.goto(url, { waitUntil: 'networkidle' });
  await d.waitForFunction(() => Boolean(window.__RIFTLINE__?.bridge?.isGameReadySent));
  await d.waitForTimeout(200);
  await d.screenshot({ path: `${outDir}/04-desktop-ready.png` });

  // Switch to Dimension 2 via menu
  await d.click('#btn-pause');
  await d.waitForTimeout(100);
  await d.click('#btn-dim-2');
  await d.waitForTimeout(150);
  const padD = await d.evaluate(() => window.__RIFTLINE__.controller.getStateSnapshot().layout.padActive);
  // Draw two clean discrete swoops in Dimension 2 so we capture live blended D2 hazards & ribbons
  await d.mouse.move(padD.x + padD.w * 0.16, padD.y + padD.h * 0.62);
  await d.mouse.down();
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    await d.mouse.move(
      padD.x + padD.w * (0.16 + 0.28 * t),
      padD.y + padD.h * (0.62 - 0.14 * Math.sin(t * Math.PI)),
    );
    await d.waitForTimeout(30);
  }
  await d.mouse.up();
  await d.waitForTimeout(260);
  await d.mouse.move(padD.x + padD.w * 0.36, padD.y + padD.h * 0.56);
  await d.mouse.down();
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    await d.mouse.move(
      padD.x + padD.w * (0.36 + 0.32 * t),
      padD.y + padD.h * (0.56 - 0.12 * Math.sin(t * Math.PI)),
    );
    await d.waitForTimeout(45);
  }
  await d.screenshot({ path: `${outDir}/05-desktop-dim2-playing.png` });
  await d.mouse.up();
  await ctxD.close();

  // 3. Landscape phone 844x390
  const ctxL = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
  const l = await ctxL.newPage();
  await l.goto(url, { waitUntil: 'networkidle' });
  await l.waitForFunction(() => Boolean(window.__RIFTLINE__?.bridge?.isGameReadySent));
  await l.waitForTimeout(200);
  await l.screenshot({ path: `${outDir}/07-landscape-phone-ready.png` });
  await ctxL.close();

  console.log('Captured 7 v2 audit screenshots to', outDir);
} finally {
  await browser.close();
}
