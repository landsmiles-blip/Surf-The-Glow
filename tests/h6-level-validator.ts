/**
 * H6′ — Upgraded Automated Difficulty, Sawtooth Ordering, WCAG Contrast & Noisy-Bot Validator (D014 / D015).
 *
 * Verifies:
 *  1. Exact 5-term D(L) across Levels 1–20 + 50 procedural seeds (L21–L70).
 *  2. All Sawtooth inequalities:
 *     - D(d, 1) < D(d, 2) < D(d, 3) < D(d, 4) for d = 1..5
 *     - D(d+1, 1) < D(d, 4) AND levelLengthM(d+1, 1) < levelLengthM(d, 4) for d = 1..4
 *     - D(d+1, 1) > D(d, 1) AND D(d+1, 4) > D(d, 4) for d = 1..4
 *  3. minClearanceRatio >= 3.2x on all 20 handcrafted levels + all 50 procedural seeds.
 *  4. WCAG 2.1 contrast across all 20 Realms + Bonus Rift:
 *     - White ribbon (#FFFFFF) >= 12.0:1 against all sky gradient stops
 *     - Luminous 3u hazardRim >= 3.0:1 against all sky stops and hazardFill
 *  5. 200-trial level-agnostic indirect-pad snake-ribbon noisy-bot (180–260ms lag + jitter)
 *     pass rates inside stage target bands & >= 15% hard floor everywhere.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeLevelDifficulty, wcagContrastRatio, type LevelDifficultyMetrics } from '../src/physics/difficulty.ts';
import { createBonusRift, createLevel, createProceduralLevel } from '../src/physics/levels.ts';
import { BONUS_RIFT_PALETTE, REALMS, TUNING } from '../src/tuning.ts';
import { runNoisyBotTrial } from './noisy-bot.ts';

interface LevelValidationRow {
  levelNumber: number;
  realmName: string;
  dimensionId: number;
  stage: number;
  lengthM: number;
  hazardCount: number;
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
  targetBand: [number, number];
  bandPassed: boolean;
  clearancePassed: boolean;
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

// 2. Handcrafted Levels 1–20: Compute D(L) + run 200-trial noisy-bot per level
const TRIALS_PER_LEVEL = 200;
const levelRows: LevelValidationRow[] = [];
const metricsByLevel: LevelDifficultyMetrics[] = [];

for (let L = 1; L <= TUNING.HANDCRAFTED_LEVEL_COUNT; L++) {
  const baseLvl = createLevel(L);
  const m = computeLevelDifficulty(baseLvl);
  metricsByLevel.push(m);

  let passes = 0;
  let antiCheatOk = true;
  for (let trial = 0; trial < TRIALS_PER_LEVEL; trial++) {
    // Re-create fresh level state for each trial because hazards/shards mutate during stepPhysics
    const lvl = createLevel(L);
    const seed = (L * 10007 + trial * 7919 + 20261129) >>> 0;
    const res = runNoisyBotTrial(lvl, seed);
    if (res.passed) passes++;
    if (!res.antiCheatOk || res.segmentsCreated === 0) antiCheatOk = false;
  }

  const passRatePct = Number(((passes / TRIALS_PER_LEVEL) * 100).toFixed(1));
  const band = getTargetBand(L, m.stage);
  const clearancePassed = m.minClearanceRatio >= TUNING.MIN_CLEARANCE_RATIO;
  const bandPassed = passRatePct >= band[0] && passRatePct <= band[1] && passRatePct >= 15;
  const realm = REALMS[L - 1];

  levelRows.push({
    levelNumber: L,
    realmName: realm.name,
    dimensionId: m.dimensionId,
    stage: m.stage,
    lengthM: m.lengthM,
    hazardCount: m.hazardCount,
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
    targetBand: band,
    bandPassed,
    clearancePassed,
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
    m.D >= 0 &&
    m.D <= 1 &&
    rate >= 15;
  proceduralRows.push({
    levelNumber: levelNum,
    seed,
    dimensionId: m.dimensionId,
    stage: m.stage,
    lengthM: m.lengthM,
    minClearanceRatio: Number(m.minClearanceRatio.toFixed(2)),
    D: Number(m.D.toFixed(4)),
    botPassRatePct: rate,
    passed: ok,
  });
}
const proceduralPassed = proceduralRows.every((p) => p.passed);

// Verify Bonus Rift is zero-death (100% pass rate)
const bonusRes = runNoisyBotTrial(createBonusRift(3), 99991);

const allLevelsClearance = levelRows.every((r) => r.clearancePassed);
const allLevelsAntiCheat = levelRows.every((r) => r.antiCheatOk);
const allLevelsBand = levelRows.every((r) => r.bandPassed);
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
  noEarlyDensitySaturation &&
  swoopingVertArcsOk &&
  proceduralPassed &&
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
    noEarlyDensitySaturation,
    meanVertDeltaL2ToL20: Number(meanVertDeltaL2ToL20.toFixed(3)),
    swoopingVertArcsOk,
    proceduralPassed,
  },
  sawtoothChecks,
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
console.log('=== Levels 1-20 D(L) & Bot Pass Rates ===');
for (const r of levelRows) {
  console.log(
    `L${String(r.levelNumber).padStart(2)} [${r.realmName.padEnd(16)}] D${r.dimensionId}S${r.stage} ${r.lengthM}m ` +
      `gap=${r.minGapU}u(${r.minClearanceRatio}x) D=${r.D.toFixed(4)} ` +
      `bot=${r.botPassRatePct.toFixed(1)}% (target ${r.targetBand[0]}-${r.targetBand[1]}%) ` +
      `band=${r.bandPassed ? 'OK' : 'MISS'}`,
  );
}
if (!passed) {
  console.error("H6' FAILED");
  for (const c of sawtoothChecks.filter((s) => !s.passed)) {
    console.error('Sawtooth fail:', c);
  }
  for (const r of levelRows.filter((x) => !x.bandPassed || !x.clearancePassed)) {
    console.error('Level fail:', r.levelNumber, r.botPassRatePct, r.targetBand, r.minClearanceRatio);
  }
  for (const p of proceduralRows.filter((x) => !x.passed)) {
    console.error('Procedural fail:', p);
  }
  process.exit(1);
}
console.log("H6' PASSED (D(L) Sawtooth + 20 Realms WCAG + 4,000 handcrafted & 1,000 procedural bot trials)");
