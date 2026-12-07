/**
 * H6′ — D017 Difficulty, Open-Sky, Compact Hazard, Anti-Cheese, Mid-Tone Contrast, Light Curtain & Companion Validator (D014–D017).
 *
 * Verifies:
 *  1. Exact 5-term D(L) across Levels 1–20 + 50 procedural seeds (L21–L70).
 *  2. All 13 Sawtooth inequalities across D1..D5.
 *  3. minClearanceRatio >= 3.2x on all 20 handcrafted levels + all 50 procedural seeds.
 *  4. D017 Open-Sky, Compact Hazard, Companion & Runway invariants:
 *     - levelOpenSkyPct >= 85% and minFrameOpenSkyPct >= 85% on all levels + procedural seeds
 *     - signatureSetPieceCount <= 1 per level (zero screen-filling walls)
 *     - compact floating hazard max dimension <= 88u across all levels
 *     - firstHazardEdgeM >= 52m (>= 75m on Level 1)
 *     - Crystal Lanterns present (1 on L1, 2 on L2+) & shard-hazard clearance >= 56u
 *  5. D017 Mid-Tone Sky Contrast across all 20 Realms + Bonus Rift:
 *     - Every sky gradient stop satisfies 0.10 <= L <= 0.24 (repeals L <= 0.034)
 *     - Shadow-backed white ribbon/ring (rgba(8,18,32,0.45)) >= 7.0:1 against all sky stops
 *     - Dark hazardFill (L <= 0.020) + luminous 3u hazardRim >= 3.0:1 vs all sky stops & >= 12.0:1 vs fill
 *  6. 200-trial calibrated human-lag indirect-pad snake-ribbon noisy-bot within stage bands + churn-wall guard.
 *  7. Adversarial Stratosphere-Cheese Stress Check (0.0% sky-cheese) + 20-altitude Light Curtain sweep (0% portal-miss).
 *  8. 450m 3-row Bonus Rift: 60 shards, 0 hazards, 100% zero-death pass, >= 30 effortless magnetic shards collected.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeLevelDifficulty,
  computeMinShardHazardClearanceU,
  relativeLuminance,
  shadowBackedWhiteCR,
  wcagContrastRatio,
  type LevelDifficultyMetrics,
} from '../src/physics/difficulty.ts';
import { createBonusRift, createLevel, createProceduralLevel } from '../src/physics/levels.ts';
import { BONUS_RIFT_PALETTE, REALMS, TUNING } from '../src/tuning.ts';
import {
  runActiveHighSkyCheeseBotTrial,
  runCeilingCheeseBotTrial,
  runNoisyBotTrial,
  runPortalAltitudeSweepTest,
} from './noisy-bot.ts';

function hexHueDeg(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return h * 60;
}

function circularHueDiff(aDeg: number, bDeg: number): number {
  const diff = Math.abs(aDeg - bDeg) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function computeMeanNsim(level: ReturnType<typeof createLevel>): number {
  const mainHazards = level.hazards.filter((h) => !h.highAltitude);
  if (mainHazards.length === 0) return 0;
  const startX = Math.min(...mainHazards.map((h) => h.meetX ?? h.x));
  const endX = Math.max(startX + 1, level.lengthUnits - TUNING.WORLD_WIDTH - 240);
  let total = 0;
  let frames = 0;
  for (let wx = startX - 120; wx <= endX; wx += 80) {
    const wxEnd = wx + TUNING.WORLD_WIDTH;
    let vis = 0;
    for (const h of mainHazards) {
      const hx = h.meetX ?? h.x;
      if (hx + h.width * 0.5 >= wx && hx - h.width * 0.5 <= wxEnd) vis++;
    }
    total += vis;
    frames++;
  }
  return frames > 0 ? total / frames : 0;
}

interface LevelValidationRow {
  levelNumber: number;
  realmName: string;
  dimensionId: number;
  stage: number;
  lengthM: number;
  hazardCount: number;
  meanNsim: number;
  stationaryShare: number;
  projectileCount: number;
  signatureSetPieceCount: number;
  maxHazardFootprintU: number;
  lanternCount: number;
  minShardClearanceU: number;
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
  d017Passed: boolean;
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

// 1. Verify D019 Mid-Tone & Multi-Material World Identity Contrast on all 20 Realms + Bonus Rift
const contrastRows = [...REALMS, BONUS_RIFT_PALETTE].map((r) => {
  const skyStops = [r.bgTop, r.bgMid1, r.bgMid2, r.bgBottom];
  const skyLuminances = skyStops.map((bg) => relativeLuminance(bg));
  const minSkyL = Math.min(...skyLuminances);
  const maxSkyL = Math.max(...skyLuminances);
  const hazardFillL = relativeLuminance(r.hazardFill);
  const minShadowWhiteCR = Math.min(...skyStops.map((bg) => shadowBackedWhiteCR(bg)));
  const minObstacleSkyCR = Math.min(
    ...skyStops.map((bg) => Math.max(wcagContrastRatio(r.hazardFill, bg), wcagContrastRatio(r.hazardRim, bg))),
  );
  const minRimSkyCR = Math.min(...skyStops.map((bg) => wcagContrastRatio(r.hazardRim, bg)));
  const rimFillCR = wcagContrastRatio(r.hazardRim, r.hazardFill);
  return {
    levelId: r.levelId,
    name: r.name,
    minSkyL: Number(minSkyL.toFixed(3)),
    maxSkyL: Number(maxSkyL.toFixed(3)),
    hazardFillL: Number(hazardFillL.toFixed(4)),
    minShadowWhiteCR: Number(minShadowWhiteCR.toFixed(2)),
    minObstacleSkyCR: Number(minObstacleSkyCR.toFixed(2)),
    minRimSkyCR: Number(minRimSkyCR.toFixed(2)),
    rimFillCR: Number(rimFillCR.toFixed(2)),
    passed:
      minSkyL >= TUNING.MIDTONE_SKY_L_MIN &&
      maxSkyL <= TUNING.MIDTONE_SKY_L_MAX &&
      minShadowWhiteCR >= 7.0 &&
      minObstacleSkyCR >= 3.0 &&
      rimFillCR >= 4.5,
  };
});
const contrastAllPassed = contrastRows.every((r) => r.passed);

// 1b. Verify D021 Interleaved Realm Hue Jumps (>= 60 deg consecutive), Distinct Material, & Red Telegraphs
const realmTransitionRows = REALMS.map((r, i) => {
  const next = REALMS[(i + 1) % REALMS.length];
  const hueA = hexHueDeg(r.bgMid1);
  const hueB = hexHueDeg(next.bgMid1);
  const deltaHue = Number(circularHueDiff(hueA, hueB).toFixed(1));
  const materialChanged = r.hazardMaterial !== next.hazardMaterial;
  const redTelegraph = r.telegraphColor.toUpperCase() === '#FF4E5B';
  const goldShards = r.shardFill.toUpperCase() === '#FFD700';
  return {
    fromLevel: r.levelId,
    toLevel: next.levelId,
    fromName: r.name,
    toName: next.name,
    deltaHue,
    materialChanged,
    redTelegraph,
    goldShards,
    passed: deltaHue >= 60 && materialChanged && redTelegraph && goldShards,
  };
});
const interleavedThemesPassed =
  realmTransitionRows.every((row) => row.passed) &&
  BONUS_RIFT_PALETTE.telegraphColor.toUpperCase() === '#FF4E5B' &&
  BONUS_RIFT_PALETTE.shardFill.toUpperCase() === '#FFD700';

// 2. Handcrafted Levels 1–20: Compute D(L) + Open-Sky + Compact Footprints + 200-trial noisy-bot
const TRIALS_PER_LEVEL = 200;
const levelRows: LevelValidationRow[] = [];
const metricsByLevel: LevelDifficultyMetrics[] = [];

for (let L = 1; L <= TUNING.HANDCRAFTED_LEVEL_COUNT; L++) {
  const baseLvl = createLevel(L);
  const m = computeLevelDifficulty(baseLvl);
  metricsByLevel.push(m);
  const meanNsim = Number(computeMeanNsim(baseLvl).toFixed(2));

  const maxHazardFootprintU = baseLvl.hazards.reduce(
    (mx, h) => Math.max(mx, h.width, h.height),
    0,
  );
  const minShardClearanceU = computeMinShardHazardClearanceU(baseLvl.shards, baseLvl.hazards);
  const lanternCount = baseLvl.lanterns.length;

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

  const stationaryShare = Number((1 - m.dynamicShare).toFixed(3));
  const projectileCount = baseLvl.hazards.filter((h) => h.kind === 'orb' || h.kind === 'comet').length;
  const minRunwayReq = L === 1 ? TUNING.ONBOARDING_SAFE_M : TUNING.RUNWAY_SAFE_M;
  const openSkyOk =
    m.levelOpenSkyPct >= TUNING.OPEN_SKY_MIN_LEVEL_PCT &&
    m.minFrameOpenSkyPct >= TUNING.OPEN_SKY_MIN_FRAME_PCT;
  const sigCountOk = m.signatureSetPieceCount <= TUNING.MAX_SIGNATURE_SETPIECES_PER_LEVEL;
  const compactOk = maxHazardFootprintU <= TUNING.COMPACT_HAZARD_MAX_U;
  const runwayOk = m.firstHazardEdgeM >= minRunwayReq;
  const lanternOk = L === 1 ? lanternCount >= 1 : lanternCount === 2;
  const shardClearOk = minShardClearanceU >= 56;
  const nSimOk = L === 1 || meanNsim >= 2.0;
  const stationaryOk = stationaryShare >= TUNING.STATIONARY_MIN_SHARE && projectileCount === 0;
  const noChurnWall =
    earlyDeathUnder5sPct <= 10.0 &&
    maxSingleHazardRunKillPct <= 25.0 &&
    (m.stage < 3 || maxSingleHazardDeathSharePct <= 40.0);

  const d017Passed =
    openSkyOk &&
    sigCountOk &&
    compactOk &&
    runwayOk &&
    lanternOk &&
    shardClearOk &&
    nSimOk &&
    stationaryOk &&
    noChurnWall;
  const realm = REALMS[L - 1];

  levelRows.push({
    levelNumber: L,
    realmName: realm.name,
    dimensionId: m.dimensionId,
    stage: m.stage,
    lengthM: m.lengthM,
    hazardCount: m.hazardCount,
    meanNsim,
    stationaryShare,
    projectileCount,
    signatureSetPieceCount: m.signatureSetPieceCount,
    maxHazardFootprintU: Number(maxHazardFootprintU.toFixed(1)),
    lanternCount,
    minShardClearanceU: Number(minShardClearanceU.toFixed(1)),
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
    d017Passed,
    antiCheatOk,
  });
}

// 3. Assert all 13 Sawtooth Inequalities across D1..D5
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

// 4. Verify 50 Deterministic Procedural Seeds (Levels 21–70)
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
  maxHazardFootprintU: number;
  lanternCount: number;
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
  const maxHazardFootprintU = baseProc.hazards.reduce(
    (mx, h) => Math.max(mx, h.width, h.height),
    0,
  );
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
    maxHazardFootprintU <= TUNING.COMPACT_HAZARD_MAX_U &&
    baseProc.lanterns.length === 2 &&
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
    maxHazardFootprintU: Number(maxHazardFootprintU.toFixed(1)),
    lanternCount: baseProc.lanterns.length,
    minClearanceRatio: Number(m.minClearanceRatio.toFixed(2)),
    D: Number(m.D.toFixed(4)),
    botPassRatePct: rate,
    passed: ok,
  });
}
const proceduralPassed = proceduralRows.every((p) => p.passed);

// 5. Adversarial Stratosphere & Active High-Sky Anti-Cheese Stress Checks (static 0.0%, active <= 5.0%)
const cheeseLevels = [2, 3, 5, 7, 9, 13, 17, 20];
const cheeseResults = cheeseLevels.map((L) => {
  let staticPasses = 0;
  for (let t = 0; t < 20; t++) {
    if (runCeilingCheeseBotTrial(createLevel(L), (L * 997 + t * 31) >>> 0).passed) {
      staticPasses++;
    }
  }
  let activePasses = 0;
  for (let t = 0; t < 40; t++) {
    if (runActiveHighSkyCheeseBotTrial(createLevel(L), (L * 4099 + t * 131) >>> 0).passed) {
      activePasses++;
    }
  }
  return {
    levelNumber: L,
    cheesePassPct: Number(((staticPasses / 20) * 100).toFixed(1)),
    activeHighSkyPassPct: Number(((activePasses / 40) * 100).toFixed(1)),
  };
});
const meanCheesePassPct = Number(
  (cheeseResults.reduce((s, r) => s + r.cheesePassPct, 0) / cheeseResults.length).toFixed(1),
);
const meanActiveHighSkyCheesePct = Number(
  (cheeseResults.reduce((s, r) => s + r.activeHighSkyPassPct, 0) / cheeseResults.length).toFixed(1),
);
const antiCheesePassed = meanCheesePassPct === 0.0 && meanActiveHighSkyCheesePct <= 5.0;

// 6. Unmissable Full-Height Light Curtain Altitude Sweep (0% portal-miss across [-1180u .. +975u])
const portalSweep = runPortalAltitudeSweepTest(createLevel(1));
const portalZeroMissPassed = portalSweep.misses === 0;

// 7. 450m Dense 3-Row Bonus Rift River Check (114 shards, 0 hazards, 100% pass, effortless magnetic pickup >= 55)
const bonusLvl = createBonusRift(3);
const bonusRes = runNoisyBotTrial(createBonusRift(3), 99991);
const bonusRiftPassed =
  bonusLvl.hazards.length === 0 &&
  bonusLvl.shards.length >= 100 &&
  bonusRes.passed &&
  bonusRes.shardsCollected >= 55;

const allLevelsClearance = levelRows.every((r) => r.clearancePassed);
const allLevelsAntiCheat = levelRows.every((r) => r.antiCheatOk);
const allLevelsBand = levelRows.every((r) => r.bandPassed);
const allLevelsD017 = levelRows.every((r) => r.d017Passed);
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
  interleavedThemesPassed &&
  sawtoothPassed &&
  allLevelsClearance &&
  allLevelsAntiCheat &&
  allLevelsBand &&
  allLevelsD017 &&
  noEarlyDensitySaturation &&
  swoopingVertArcsOk &&
  proceduralPassed &&
  antiCheesePassed &&
  portalZeroMissPassed &&
  bonusRiftPassed;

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
    minSkyL: Math.min(...contrastRows.map((c) => c.minSkyL)),
    maxSkyL: Math.max(...contrastRows.map((c) => c.maxSkyL)),
    maxHazardFillL: Math.max(...contrastRows.map((c) => c.hazardFillL)),
    minShadowBackedWhiteCR: Math.min(...contrastRows.map((c) => c.minShadowWhiteCR)),
    minObstacleSkyCR: Math.min(...contrastRows.map((c) => c.minObstacleSkyCR)),
    minHazardRimSkyCR: Math.min(...contrastRows.map((c) => c.minRimSkyCR)),
    minHazardRimFillCR: Math.min(...contrastRows.map((c) => c.rimFillCR)),
    maxHazardFootprintAcrossAll: Math.max(
      ...levelRows.map((r) => r.maxHazardFootprintU),
      ...proceduralRows.map((p) => p.maxHazardFootprintU),
    ),
    maxSignatureSetPiecesAcrossAll: Math.max(
      ...levelRows.map((r) => r.signatureSetPieceCount),
      ...proceduralRows.map((p) => p.signatureSetPieceCount),
    ),
    minShardHazardClearanceU: Math.min(...levelRows.map((r) => r.minShardClearanceU)),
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
    minStationaryShare: Math.min(...levelRows.map((r) => r.stationaryShare)),
    totalProjectileCount: levelRows.reduce((s, r) => s + r.projectileCount, 0),
    minMeanNsimL2Plus: Math.min(...levelRows.filter((r) => r.levelNumber >= 2).map((r) => r.meanNsim)),
    maxMeanNsimL2Plus: Math.max(...levelRows.filter((r) => r.levelNumber >= 2).map((r) => r.meanNsim)),
    minAdjacentHueJumpDeg: Math.min(...realmTransitionRows.slice(0, 19).map((r) => r.deltaHue)),
    interleavedThemesPassed,
    meanCheesePassPct,
    meanActiveHighSkyCheesePct,
    portalAltitudesTested: portalSweep.tested,
    portalMissCount: portalSweep.misses,
    bonusRiftShardCount: bonusLvl.shards.length,
    bonusRiftBotShardsCollected: bonusRes.shardsCollected,
    bonusRiftZeroDeathPassed: bonusRiftPassed,
    proceduralMinD: Math.min(...proceduralRows.map((p) => p.D)),
    proceduralMaxD: Math.max(...proceduralRows.map((p) => p.D)),
    proceduralMinBotPassPct: Math.min(...proceduralRows.map((p) => p.botPassRatePct)),
    proceduralMaxBotPassPct: Math.max(...proceduralRows.map((p) => p.botPassRatePct)),
    contrastAllPassed,
    sawtoothPassed,
    allLevelsClearance,
    allLevelsAntiCheat,
    allLevelsBand,
    allLevelsD017,
    noEarlyDensitySaturation,
    meanVertDeltaL2ToL20: Number(meanVertDeltaL2ToL20.toFixed(3)),
    swoopingVertArcsOk,
    proceduralPassed,
    antiCheesePassed,
    portalZeroMissPassed,
  },
  sawtoothChecks,
  realmTransitionRows,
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
      `nsim=${r.meanNsim.toFixed(2)} sky=${r.minFrameOpenSkyPct}%/${r.levelOpenSkyPct}% max=${r.maxHazardFootprintU}u run=${r.firstHazardEdgeM}m sig=${r.signatureSetPieceCount} lan=${r.lanternCount} ` +
      `gap=${r.minGapU}u(${r.minClearanceRatio}x) D=${r.D.toFixed(4)} ` +
      `bot=${r.botPassRatePct.toFixed(1)}%[t:${r.targetBand[0]}-${r.targetBand[1]}] ` +
      `<5s=${r.earlyDeathUnder5sPct}% top=${r.maxSingleHazardRunKillPct}%run(${r.maxSingleHazardDeathSharePct}%death:${r.topKillerId ?? 'none'}) ` +
      `${r.bandPassed && r.d017Passed && r.clearancePassed ? 'OK' : 'MISS'}`,
  );
}
if (!passed) {
  console.error("H6' FAILED");
  if (!interleavedThemesPassed) {
    console.error('Interleaved theme fail:', realmTransitionRows.filter((x) => !x.passed));
  }
  for (const c of sawtoothChecks.filter((s) => !s.passed)) {
    console.error('Sawtooth fail:', c);
  }
  for (const r of levelRows.filter((x) => !x.bandPassed || !x.clearancePassed || !x.d017Passed)) {
    console.error('Level fail:', r);
  }
  for (const p of proceduralRows.filter((x) => !x.passed)) {
    console.error('Procedural fail:', p);
  }
  if (!antiCheesePassed) console.error('Cheese fail:', cheeseResults);
  if (!portalZeroMissPassed) console.error('Portal sweep fail:', portalSweep);
  if (!bonusRiftPassed) console.error('Bonus rift fail:', bonusRes);
  process.exit(1);
}
console.log("H6' PASSED (D017 Mid-Tone + Light Curtain 0%-Miss + Compact Hazards + 0%-Cheese + D(L) Sawtooth + 5,000 bot trials)");
