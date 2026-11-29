/**
 * H6′ — Re-Calibrated Difficulty, Open-Sky, Churn-Wall, Anti-Cheese, WCAG Contrast & Noisy-Bot Validator (D014–D016).
 *
 * Verifies:
 *  1. Exact 5-term D(L) across Levels 1–20 + 50 procedural seeds (L21–L70).
 *  2. All 13 Sawtooth inequalities across D1..D5.
 *  3. minClearanceRatio >= 3.2x on all 20 handcrafted levels + all 50 procedural seeds.
 *  4. D016 Open-Sky & Runway invariants:
 *     - levelOpenSkyPct >= 85% and minFrameOpenSkyPct >= 80% on all levels + procedural seeds
 *     - signatureSetPieceCount <= 2 per level
 *     - firstHazardEdgeM >= 100m (>= 150m on Level 1)
 *  5. WCAG 2.1 contrast across all 20 Realms + Bonus Rift:
 *     - White ribbon (#FFFFFF) >= 12.0:1 against all sky gradient stops
 *     - Luminous 3u hazardRim >= 3.0:1 against all sky stops and hazardFill
 *  6. Re-calibrated 200-trial human-lag indirect-pad snake-ribbon noisy-bot (350–650ms startup lag + thumb-lifts)
 *     pass rates inside stage target bands, earlyDeathUnder5sPct <= 10%, and churn-wall detector.
 *  7. Adversarial -220u Ceiling-Cheese Stress Check (mean cheese pass rate <= 15%).
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeLevelDifficulty, wcagContrastRatio, type LevelDifficultyMetrics } from '../src/physics/difficulty.ts';
import { createBonusRift, createLevel, createProceduralLevel } from '../src/physics/levels.ts';
import { BONUS_RIFT_PALETTE, REALMS, TUNING } from '../src/tuning.ts';
import { runCeilingCheeseBotTrial, runNoisyBotTrial } from './noisy-bot.ts';

interface LevelValidationRow {
  levelNumber: number;
  realmName: string;
  dimensionId: number;
  stage: number;
  lengthM: number;
  hazardCount: number;
  signatureSetPieceCount: number;
  firstHazardEdgeM: number;
  minFrameOpenSkyPct: number;
  levelOpenSkyPct: number;
  hazardsPer100m: number;
  minGapU: number;
  minClearanceRatio: number;
  dynamicShare: number;
  meanAbsGateSlope: number;
  nDensity: number;
  nTightness: number;
  nVertDelta: number;
  nLength: number;
  D: number;
  botTrials: number;
  botPasses: number;
  botPassRatePct: number;
  earlyDeathUnder5sPct: number;
  topKillerId: string | null;
  maxSingleHazardRunKillPct: number;
  maxSingleHazardDeathSharePct: number;
  targetBand: [number, number];
  bandPassed: boolean;
  clearancePassed: boolean;
  d016Passed: boolean;
  antiCheatOk: boolean;
}

function getTargetBand(levelNumber: number, stage: number): [number, number] {
  if (levelNumber === 1) return [85, 95];
  switch (stage) {
    case 1:
      return [65, 75];
    case 2:
      return [50, 60];
    case 3:
      return [40, 50];
    case 4:
    default:
      return [28, 38];
  }
}

const tStart = performance.now();

// 1. Verify WCAG Contrast on all 20 Realms + Bonus Rift
const contrastRows = [...REALMS, BONUS_RIFT_PALETTE].map((r) => {
  const skyStops = [r.bgTop, r.bgMid1, r.bgMid2, r.bgBottom];
  const minWhiteCR = Math.min(...skyStops.map((bg) => wcagContrastRatio('#FFFFFF', bg)));
  const minRimCR = Math.min(
    ...[...skyStops, r.hazardFill].map((bg) => wcagContrastRatio(r.hazardRim, bg)),
  );
  return {
    levelId: r.levelId,
    name: r.name,
    minWhiteCR: Number(minWhiteCR.toFixed(2)),
    minRimCR: Number(minRimCR.toFixed(2)),
    passed: minWhiteCR >= 12.0 && minRimCR >= 3.0,
  };
});
const contrastAllPassed = contrastRows.every((r) => r.passed);

// 2. Handcrafted Levels 1–20: Compute D(L) + Open-Sky + Runway + 200-trial calibrated noisy-bot
const TRIALS_PER_LEVEL = 200;
const levelRows: LevelValidationRow[] = [];
const metricsByLevel: LevelDifficultyMetrics[] = [];

for (let L = 1; L <= TUNING.HANDCRAFTED_LEVEL_COUNT; L++) {
  const baseLvl = createLevel(L);
  const m = computeLevelDifficulty(baseLvl);
  metricsByLevel.push(m);

  let passes = 0;
  let earlyDeathsUnder5s = 0;
  let antiCheatOk = true;
  const hazardKillCounts: Record<string, number> = {};

  for (let trial = 0; trial < TRIALS_PER_LEVEL; trial++) {
    const lvl = createLevel(L);
    const seed = (L * 10007 + trial * 7919 + 20261129) >>> 0;
    const res = runNoisyBotTrial(lvl, seed);
    if (res.passed) {
      passes++;
    } else {
      if (res.deathTimeS < 5) earlyDeathsUnder5s++;
      if (res.hitHazardId) {
        hazardKillCounts[res.hitHazardId] = (hazardKillCounts[res.hitHazardId] ?? 0) + 1;
      }
    }
    if (!res.antiCheatOk || res.segmentsCreated === 0) antiCheatOk = false;
  }

  const deaths = TRIALS_PER_LEVEL - passes;
  const topEntry = Object.entries(hazardKillCounts).sort((a, b) => b[1] - a[1])[0];
  const topKillerId = topEntry ? topEntry[0] : null;
  const maxKills = topEntry ? topEntry[1] : 0;

  const passRatePct = Number(((passes / TRIALS_PER_LEVEL) * 100).toFixed(1));
  const earlyDeathUnder5sPct = Number(((earlyDeathsUnder5s / TRIALS_PER_LEVEL) * 100).toFixed(1));
  const maxSingleHazardRunKillPct = Number(((maxKills / TRIALS_PER_LEVEL) * 100).toFixed(1));
  const maxSingleHazardDeathSharePct =
    deaths > 0 ? Number(((maxKills / deaths) * 100).toFixed(1)) : 0;

  const band = getTargetBand(L, m.stage);
  const clearancePassed = m.minClearanceRatio >= TUNING.MIN_CLEARANCE_RATIO;
  const bandPassed = passRatePct >= band[0] && passRatePct <= band[1] && passRatePct >= 15;

  const minRunwayReq = L === 1 ? TUNING.ONBOARDING_SAFE_M : TUNING.RUNWAY_SAFE_M;
  const openSkyOk =
    m.levelOpenSkyPct >= TUNING.OPEN_SKY_MIN_LEVEL_PCT &&
    m.minFrameOpenSkyPct >= TUNING.OPEN_SKY_MIN_FRAME_PCT;
  const sigCountOk = m.signatureSetPieceCount <= TUNING.MAX_SIGNATURE_SETPIECES_PER_LEVEL;
  const runwayOk = m.firstHazardEdgeM >= minRunwayReq;
  const noChurnWall =
    earlyDeathUnder5sPct <= 10.0 &&
    maxSingleHazardRunKillPct <= 25.0 &&
    (m.stage < 3 || maxSingleHazardDeathSharePct <= 40.0);

  const d016Passed = openSkyOk && sigCountOk && runwayOk && noChurnWall;
  const realm = REALMS[L - 1];

  levelRows.push({
    levelNumber: L,
    realmName: realm.name,
    dimensionId: m.dimensionId,
    stage: m.stage,
    lengthM: m.lengthM,
    hazardCount: m.hazardCount,
    signatureSetPieceCount: m.signatureSetPieceCount,
    firstHazardEdgeM: Number(m.firstHazardEdgeM.toFixed(1)),
    minFrameOpenSkyPct: Number((m.minFrameOpenSkyPct * 100).toFixed(1)),
    levelOpenSkyPct: Number((m.levelOpenSkyPct * 100).toFixed(1)),
    hazardsPer100m: Number(m.hazardsPer100m.toFixed(2)),
    minGapU: Number(m.minGapU.toFixed(1)),
    minClearanceRatio: Number(m.minClearanceRatio.toFixed(2)),
    dynamicShare: Number(m.dynamicShare.toFixed(3)),
    meanAbsGateSlope: Number(m.meanAbsGateSlope.toFixed(3)),
    nDensity: Number(m.nDensity.toFixed(3)),
    nTightness: Number(m.nTightness.toFixed(3)),
    nVertDelta: Number(m.nVertDelta.toFixed(3)),
    nLength: Number(m.nLength.toFixed(3)),
    D: Number(m.D.toFixed(4)),
    botTrials: TRIALS_PER_LEVEL,
    botPasses: passes,
    botPassRatePct: passRatePct,
    earlyDeathUnder5sPct,
    topKillerId,
    maxSingleHazardRunKillPct,
    maxSingleHazardDeathSharePct,
    targetBand: band,
    bandPassed,
    clearancePassed,
    d016Passed,
    antiCheatOk,
  });
}

// 3. Assert all Sawtooth Inequalities across D1..D5
const sawtoothChecks: Array<{ check: string; passed: boolean; values: string }> = [];
for (let d = 0; d < 5; d++) {
  const b = d * 4;
  const climbOk =
    metricsByLevel[b].D < metricsByLevel[b + 1].D &&
    metricsByLevel[b + 1].D < metricsByLevel[b + 2].D &&
    metricsByLevel[b + 2].D < metricsByLevel[b + 3].D;
  sawtoothChecks.push({
    check: `D${d + 1} intra-dimension climb D(d,1)<D(d,2)<D(d,3)<D(d,4)`,
    passed: climbOk,
    values: [0, 1, 2, 3].map((s) => metricsByLevel[b + s].D.toFixed(4)).join(' < '),
  });

  if (d < 4) {
    const dropDOk = metricsByLevel[b + 4].D < metricsByLevel[b + 3].D;
    const dropLenOk = metricsByLevel[b + 4].lengthM < metricsByLevel[b + 3].lengthM;
    const riseS1Ok = metricsByLevel[b + 4].D > metricsByLevel[b].D;
    const riseS4Ok = metricsByLevel[b + 7].D > metricsByLevel[b + 3].D;
    sawtoothChecks.push({
      check: `D${d + 1}->D${d + 2} relief valley D(d+1,1)<D(d,4) & len drop`,
      passed: dropDOk && dropLenOk,
      values: `D:${metricsByLevel[b + 4].D.toFixed(4)}<${metricsByLevel[b + 3].D.toFixed(4)}, len:${metricsByLevel[b + 4].lengthM}<${metricsByLevel[b + 3].lengthM}`,
    });
    sawtoothChecks.push({
      check: `D${d + 1}->D${d + 2} rising baseline S1 & S4`,
      passed: riseS1Ok && riseS4Ok,
      values: `S1:${metricsByLevel[b].D.toFixed(4)}<${metricsByLevel[b + 4].D.toFixed(4)}, S4:${metricsByLevel[b + 3].D.toFixed(4)}<${metricsByLevel[b + 7].D.toFixed(4)}`,
    });
  }
}
const sawtoothPassed = sawtoothChecks.every((c) => c.passed);

// 4. Verify 50 Deterministic Procedural Seeds (Levels 21–70) + Bonus Rift
const PROCEDURAL_SEEDS = 50;
const PROC_TRIALS = 20;
const proceduralRows: Array<{
  levelNumber: number;
  seed: number;
  dimensionId: number;
  stage: number;
  lengthM: number;
  firstHazardEdgeM: number;
  minFrameOpenSkyPct: number;
  levelOpenSkyPct: number;
  signatureSetPieceCount: number;
  minClearanceRatio: number;
  D: number;
  botPassRatePct: number;
  passed: boolean;
}> = [];

for (let i = 0; i < PROCEDURAL_SEEDS; i++) {
  const levelNum = 21 + i;
  const seed = ((levelNum * 2654435761) ^ (i * 977)) >>> 0;
  const baseProc = createProceduralLevel(levelNum, seed);
  const m = computeLevelDifficulty(baseProc);
  let passes = 0;
  for (let t = 0; t < PROC_TRIALS; t++) {
    const lvl = createProceduralLevel(levelNum, seed);
    const res = runNoisyBotTrial(lvl, (seed + t * 3571) >>> 0);
    if (res.passed) passes++;
  }
  const rate = Number(((passes / PROC_TRIALS) * 100).toFixed(1));
  const ok =
    m.minClearanceRatio >= TUNING.MIN_CLEARANCE_RATIO &&
    m.minFrameOpenSkyPct >= TUNING.OPEN_SKY_MIN_FRAME_PCT &&
    m.levelOpenSkyPct >= TUNING.OPEN_SKY_MIN_LEVEL_PCT &&
    m.signatureSetPieceCount <= TUNING.MAX_SIGNATURE_SETPIECES_PER_LEVEL &&
    m.firstHazardEdgeM >= TUNING.RUNWAY_SAFE_M &&
    m.D >= 0 &&
    m.D <= 1 &&
    rate >= 15;
  proceduralRows.push({
    levelNumber: levelNum,
    seed,
    dimensionId: m.dimensionId,
    stage: m.stage,
    lengthM: m.lengthM,
    firstHazardEdgeM: Number(m.firstHazardEdgeM.toFixed(1)),
    minFrameOpenSkyPct: Number((m.minFrameOpenSkyPct * 100).toFixed(1)),
    levelOpenSkyPct: Number((m.levelOpenSkyPct * 100).toFixed(1)),
    signatureSetPieceCount: m.signatureSetPieceCount,
    minClearanceRatio: Number(m.minClearanceRatio.toFixed(2)),
    D: Number(m.D.toFixed(4)),
    botPassRatePct: rate,
    passed: ok,
  });
}
const proceduralPassed = proceduralRows.every((p) => p.passed);

// 5. Adversarial -220u Open-Sky Ceiling-Cheese Stress Check
const cheeseLevels = [2, 5, 9, 11, 13, 17, 20];
const cheeseResults = cheeseLevels.map((L) => {
  let passes = 0;
  for (let t = 0; t < 20; t++) {
    if (runCeilingCheeseBotTrial(createLevel(L), (L * 997 + t * 31) >>> 0).passed) {
      passes++;
    }
  }
  return { levelNumber: L, cheesePassPct: Number(((passes / 20) * 100).toFixed(1)) };
});
const meanCheesePassPct = Number(
  (cheeseResults.reduce((s, r) => s + r.cheesePassPct, 0) / cheeseResults.length).toFixed(1),
);
const antiCheesePassed = meanCheesePassPct <= 15.0;

// Verify Bonus Rift is zero-death (100% pass rate)
const bonusRes = runNoisyBotTrial(createBonusRift(3), 99991);

const allLevelsClearance = levelRows.every((r) => r.clearancePassed);
const allLevelsAntiCheat = levelRows.every((r) => r.antiCheatOk);
const allLevelsBand = levelRows.every((r) => r.bandPassed);
const allLevelsD016 = levelRows.every((r) => r.d016Passed);
const noEarlyDensitySaturation = levelRows
  .filter((r) => r.levelNumber < TUNING.HANDCRAFTED_LEVEL_COUNT)
  .every((r) => r.nDensity < 1.0);
const meanVertDeltaL2ToL20 =
  levelRows
    .filter((r) => r.levelNumber >= 2)
    .reduce((acc, r) => acc + r.nVertDelta, 0) /
  Math.max(1, levelRows.length - 1);
const swoopingVertArcsOk = meanVertDeltaL2ToL20 >= 0.15;

const passed =
  contrastAllPassed &&
  sawtoothPassed &&
  allLevelsClearance &&
  allLevelsAntiCheat &&
  allLevelsBand &&
  allLevelsD016 &&
  noEarlyDensitySaturation &&
  swoopingVertArcsOk &&
  proceduralPassed &&
  antiCheesePassed &&
  bonusRes.passed;

const elapsedMs = Math.round(performance.now() - tStart);

const report = {
  gate: "H6'",
  elapsedMs,
  summary: {
    handcraftedLevels: levelRows.length,
    trialsPerHandcraftedLevel: TRIALS_PER_LEVEL,
    totalHandcraftedBotTrials: levelRows.length * TRIALS_PER_LEVEL,
    proceduralSeedsVerified: PROCEDURAL_SEEDS,
    trialsPerProceduralSeed: PROC_TRIALS,
    minWhiteRibbonCR: Math.min(...contrastRows.map((c) => c.minWhiteCR)),
    minHazardRimCR: Math.min(...contrastRows.map((c) => c.minRimCR)),
    minClearanceRatioAcrossAll: Math.min(
      ...levelRows.map((r) => r.minClearanceRatio),
      ...proceduralRows.map((p) => p.minClearanceRatio),
    ),
    minFrameOpenSkyPctAcrossAll: Math.min(
      ...levelRows.map((r) => r.minFrameOpenSkyPct),
      ...proceduralRows.map((p) => p.minFrameOpenSkyPct),
    ),
    minLevelOpenSkyPctAcrossAll: Math.min(
      ...levelRows.map((r) => r.levelOpenSkyPct),
      ...proceduralRows.map((p) => p.levelOpenSkyPct),
    ),
    minRunwayL2PlusM: Math.min(
      ...levelRows.filter((r) => r.levelNumber >= 2).map((r) => r.firstHazardEdgeM),
      ...proceduralRows.map((p) => p.firstHazardEdgeM),
    ),
    maxEarlyDeathUnder5sPct: Math.max(...levelRows.map((r) => r.earlyDeathUnder5sPct)),
    maxSingleHazardRunKillPct: Math.max(...levelRows.map((r) => r.maxSingleHazardRunKillPct)),
    meanCheesePassPct,
    proceduralMinD: Math.min(...proceduralRows.map((p) => p.D)),
    proceduralMaxD: Math.max(...proceduralRows.map((p) => p.D)),
    proceduralMinBotPassPct: Math.min(...proceduralRows.map((p) => p.botPassRatePct)),
    proceduralMaxBotPassPct: Math.max(...proceduralRows.map((p) => p.botPassRatePct)),
    bonusRiftZeroDeathPassed: bonusRes.passed,
    contrastAllPassed,
    sawtoothPassed,
    allLevelsClearance,
    allLevelsAntiCheat,
    allLevelsBand,
    allLevelsD016,
    noEarlyDensitySaturation,
    meanVertDeltaL2ToL20: Number(meanVertDeltaL2ToL20.toFixed(3)),
    swoopingVertArcsOk,
    proceduralPassed,
    antiCheesePassed,
  },
  sawtoothChecks,
  cheeseResults,
  levels: levelRows,
  contrastRows,
  proceduralRows,
  passed,
};

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../test-results');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'h6-results.json'), JSON.stringify(report, null, 2));

console.log('=== H6\' Summary ===');
console.log(JSON.stringify(report.summary, null, 2));
console.log('=== Levels 1-20 D(L), Open-Sky, Runway & Re-Calibrated Bot ===');
for (const r of levelRows) {
  console.log(
    `L${String(r.levelNumber).padStart(2)} [${r.realmName.padEnd(16)}] D${r.dimensionId}S${r.stage} ${r.lengthM}m ` +
      `sky=${r.minFrameOpenSkyPct}%/${r.levelOpenSkyPct}% run=${r.firstHazardEdgeM}m sig=${r.signatureSetPieceCount} ` +
      `gap=${r.minGapU}u(${r.minClearanceRatio}x) D=${r.D.toFixed(4)} ` +
      `bot=${r.botPassRatePct.toFixed(1)}%[t:${r.targetBand[0]}-${r.targetBand[1]}] ` +
      `<5s=${r.earlyDeathUnder5sPct}% top=${r.maxSingleHazardRunKillPct}%run(${r.maxSingleHazardDeathSharePct}%death:${r.topKillerId ?? 'none'}) ` +
      `${r.bandPassed && r.d016Passed && r.clearancePassed ? 'OK' : 'MISS'}`,
  );
}
if (!passed) {
  console.error("H6' FAILED");
  for (const c of sawtoothChecks.filter((s) => !s.passed)) {
    console.error('Sawtooth fail:', c);
  }
  for (const r of levelRows.filter((x) => !x.bandPassed || !x.clearancePassed || !x.d016Passed)) {
    console.error('Level fail:', r);
  }
  for (const p of proceduralRows.filter((x) => !x.passed)) {
    console.error('Procedural fail:', p);
  }
  process.exit(1);
}
console.log("H6' PASSED (D016 Open-Sky + D(L) Sawtooth + 20 Realms WCAG + Anti-Cheese + 4,000 handcrafted & 1,000 procedural bot trials)");
