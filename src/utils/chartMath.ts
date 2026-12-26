import type {
  ChartNoteCounts,
  ChartType,
  Difficulty,
  NoteJudgementRow,
} from '../types/maimai.js';

export interface LossCell {
  min: number;
  max: number;
  exact: boolean;
}

export interface JudgementRowLoss {
  type: NoteJudgementRow['type'];
  weightPct: number;
  perfect: LossCell | null;
  great: LossCell | null;
  good: LossCell | null;
  miss: LossCell | null;
  rowTotal: LossCell;
  perfectSplit?: [number, number]; // [2550, 2500] when uniquely solved
  greatSplit?: [number, number, number]; // [2000, 1500, 1250] when uniquely solved
}

export interface PlayLossBreakdown {
  maxAchievement: number;
  totalLost: number;
  breakSolved: boolean;
  rows: Partial<Record<NoteJudgementRow['type'], JudgementRowLoss>>;
  columnTotals: {
    perfect: LossCell | null;
    great: LossCell | null;
    good: LossCell | null;
    miss: LossCell | null;
  };
}

export interface ChartToleranceSummary {
  maxAchievement: number;
  targetAchievement: number;
  lossBudget: number;
  unitLoss: {
    tapGreat: number;
    tapGood: number;
    holdGreat: number;
    slideGreat: number;
    tapMiss: number;
    breakPerfHigh: number;
    breakPerfLow: number;
    breakGreatHigh: number;
    breakGreatMid: number;
    breakGreatLow: number;
    breakGood: number;
    breakMiss: number;
  };
  allowed: {
    tapGreats: number;
    tapGoods: number;
    holdGreats: number | null;
    slideGreats: number | null;
    tapMisses: number;
    breakPerfHigh: number | null;
    breakPerfLow: number | null;
    breakGreatHigh: number | null;
    breakGreatMid: number | null;
    breakGreatLow: number | null;
    breakGood: number | null;
    breakMiss: number | null;
  };
}

export type DxStarTarget = 1 | 2 | 3 | 4 | 5;

export interface DxScoreToleranceSummary {
  targetStars: DxStarTarget;
  thresholdPct: number;
  maxDxScore: number;
  minDxScore: number;
  pointBudget: number;
  allowed: {
    perfects: number;
    greats: number;
    goodsOrMisses: number;
  };
}

const BASE_WEIGHT: Record<NoteJudgementRow['type'], number> = {
  Tap: 500,
  Hold: 1000,
  Slide: 1500,
  Touch: 500,
  Break: 2500,
};

function exactCell(val: number): LossCell | null {
  if (!Number.isFinite(val) || val <= 1e-7) return null;
  return { min: val, max: val, exact: true };
}

function rangeCell(minVal: number, maxVal: number): LossCell | null {
  const lo = Math.max(0, minVal);
  const hi = Math.max(lo, maxVal);
  if (hi <= 1e-7) return null;
  const exact = hi - lo < 0.00005;
  return { min: lo, max: exact ? lo : hi, exact };
}

/**
 * Solve discrete integer Break splits (2550/2500 for Perfect, 2000/1500/1250 for Great)
 * whose combined loss matches `targetResidual` within maimai DX's 0.0001% rounding tolerance.
 * Mirrors mai-tools backtracing, bounded for fast worst-case runtime on break-heavy charts.
 */
function solveDiscreteBreakSplits(
  perfCnt: number,
  greatCnt: number,
  targetResidual: number,
  basePctPer500: number,
  bBonus: number
): {
  solved: boolean;
  perfMin: number;
  perfMax: number;
  greatMin: number;
  greatMax: number;
  perfectSplit?: [number, number];
  greatSplit?: [number, number, number];
} {
  // Base losses for Break Great tiers: 2000 (-500), 1500 (-1000), 1250 (-1250)
  const g2000 = basePctPer500 + 0.6 * bBonus;
  const g1500 = 2 * basePctPer500 + 0.6 * bBonus;
  const g1250 = 2.5 * basePctPer500 + 0.6 * bBonus;
  const p2550 = 0.25 * bBonus;
  const p2500 = 0.5 * bBonus;

  const pAbsMin = perfCnt * p2550;
  const pAbsMax = perfCnt * p2500;
  const gAbsMin = greatCnt * g2000;
  const gAbsMax = greatCnt * g1250;

  // Quick physical-bounds rejection (protects against mismatched / 2P UTAGE scores)
  if (
    targetResidual < pAbsMin + gAbsMin - 0.0005 ||
    targetResidual > pAbsMax + gAbsMax + 0.0005
  ) {
    return {
      solved: false,
      perfMin: pAbsMin,
      perfMax: pAbsMax,
      greatMin: gAbsMin,
      greatMax: gAbsMax,
    };
  }

  let perfMin = Infinity;
  let perfMax = -Infinity;
  let greatMin = Infinity;
  let greatMax = -Infinity;
  let matchCount = 0;

  let uniquePerf: [number, number] | null = null;
  let perfMultiple = false;
  let uniqueGreat: [number, number, number] | null = null;
  let greatMultiple = false;

  const recordSolution = (
    pLoss: number,
    gLoss: number,
    pSplit: [number, number],
    gSplit: [number, number, number]
  ) => {
    matchCount += 1;
    if (pLoss < perfMin) perfMin = pLoss;
    if (pLoss > perfMax) perfMax = pLoss;
    if (gLoss < greatMin) greatMin = gLoss;
    if (gLoss > greatMax) greatMax = gLoss;

    if (!perfMultiple) {
      if (!uniquePerf) uniquePerf = pSplit;
      else if (uniquePerf[0] !== pSplit[0] || uniquePerf[1] !== pSplit[1]) perfMultiple = true;
    }
    if (!greatMultiple) {
      if (!uniqueGreat) uniqueGreat = gSplit;
      else if (
        uniqueGreat[0] !== gSplit[0] ||
        uniqueGreat[1] !== gSplit[1] ||
        uniqueGreat[2] !== gSplit[2]
      ) {
        greatMultiple = true;
      }
    }
  };

  // For any fixed (n2000, n1500, n1250), n2500 is uniquely determined algebraically!
  const stepP = 0.25 * bBonus;
  const maxGreatIter = 120; // shortcut: caps O(G^2) search on extreme break-great plays, falls back to tightened bounds

  if (greatCnt <= maxGreatIter) {
    for (let n2000 = greatCnt; n2000 >= 0; n2000--) {
      const remAfter2000 = greatCnt - n2000;
      for (let n1500 = remAfter2000; n1500 >= 0; n1500--) {
        const n1250 = remAfter2000 - n1500;
        const gLoss = n2000 * g2000 + n1500 * g1500 + n1250 * g1250;
        const neededP = targetResidual - gLoss;
        if (neededP < pAbsMin - 0.0002 || neededP > pAbsMax + 0.0002) continue;

        if (perfCnt === 0) {
          if (Math.abs(neededP) <= 0.00015) {
            recordSolution(0, gLoss, [0, 0], [n2000, n1500, n1250]);
          }
          continue;
        }

        const estN2500 = stepP > 0 ? Math.round((neededP - pAbsMin) / stepP) : 0;
        for (let n2500 = Math.max(0, estN2500 - 1); n2500 <= Math.min(perfCnt, estN2500 + 1); n2500++) {
          const pLoss = pAbsMin + n2500 * stepP;
          if (Math.abs(pLoss + gLoss - targetResidual) <= 0.00015) {
            recordSolution(pLoss, gLoss, [perfCnt - n2500, n2500], [n2000, n1500, n1250]);
          }
        }
      }
    }
  }

  if (matchCount > 0) {
    return {
      solved: true,
      perfMin,
      perfMax,
      greatMin,
      greatMax,
      ...(perfCnt > 0 && !perfMultiple && uniquePerf ? { perfectSplit: uniquePerf } : {}),
      ...(greatCnt > 0 && !greatMultiple && uniqueGreat ? { greatSplit: uniqueGreat } : {}),
    };
  }

  // Fallback within valid physical bounds: tighten intervals against targetResidual
  const tPMin = Math.max(pAbsMin, targetResidual - gAbsMax);
  const tPMax = Math.min(pAbsMax, targetResidual - gAbsMin);
  const tGMin = Math.max(gAbsMin, targetResidual - pAbsMax);
  const tGMax = Math.min(gAbsMax, targetResidual - pAbsMin);
  return {
    solved: false,
    perfMin: tPMin <= tPMax + 1e-4 ? tPMin : pAbsMin,
    perfMax: tPMin <= tPMax + 1e-4 ? tPMax : pAbsMax,
    greatMin: tGMin <= tGMax + 1e-4 ? tGMin : gAbsMin,
    greatMax: tGMin <= tGMax + 1e-4 ? tGMax : gAbsMax,
  };
}

/**
 * Compute per-note-type and per-judgement achievement % lost on a maimai DX play.
 * Uses exact DX scoring weights (Tap=500, Hold=1000, Slide=1500, Touch=500, Break=2500 + 1% bonus pool)
 * and solves exact discrete Break splits (2550/2500, 2000/1500/1250) matching the play's achievement.
 */
export function computeJudgementLosses(
  judgements: NoteJudgementRow[] | undefined,
  achievement: number
): PlayLossBreakdown | null {
  if (!judgements || judgements.length === 0 || !Number.isFinite(achievement)) {
    return null;
  }
  // 2P Buddy UTAGE charts can exceed 101% (up to 202%) with different scoring
  if (achievement > 101.0001) return null;

  let totalBase = 0;
  let breakCount = 0;
  for (const row of judgements) {
    const count =
      (row.critical || 0) +
      (row.perfect || 0) +
      (row.great || 0) +
      (row.good || 0) +
      (row.miss || 0);
    totalBase += count * BASE_WEIGHT[row.type];
    if (row.type === 'Break') {
      breakCount += count;
    }
  }
  if (totalBase <= 0) return null;

  const pct = (pts: number) => (pts / totalBase) * 100;
  const maxAchievement = breakCount > 0 ? 101.0 : 100.0;
  const totalLost = Math.max(0, maxAchievement - achievement);

  const rows: Partial<Record<NoteJudgementRow['type'], JudgementRowLoss>> = {};
  let nonBreakLost = 0;
  let nonBreakGreatLost = 0;
  let totalGoodLost = 0;
  let totalMissLost = 0;

  for (const row of judgements) {
    if (row.type === 'Break') continue;
    const count =
      (row.critical || 0) +
      (row.perfect || 0) +
      (row.great || 0) +
      (row.good || 0) +
      (row.miss || 0);
    const w = BASE_WEIGHT[row.type];
    const greatLoss = (row.great || 0) * pct(w * 0.2);
    const goodLoss = (row.good || 0) * pct(w * 0.5);
    const missLoss = (row.miss || 0) * pct(w);
    const sum = greatLoss + goodLoss + missLoss;
    nonBreakLost += sum;
    nonBreakGreatLost += greatLoss;
    totalGoodLost += goodLoss;
    totalMissLost += missLoss;

    rows[row.type] = {
      type: row.type,
      weightPct: pct(count * w),
      perfect: null,
      great: exactCell(greatLoss),
      good: exactCell(goodLoss),
      miss: exactCell(missLoss),
      rowTotal: { min: sum, max: sum, exact: true },
    };
  }

  let breakSolved = true;
  let breakPerfCell: LossCell | null = null;
  let breakGreatCell: LossCell | null = null;
  const breakRow = judgements.find((r) => r.type === 'Break');
  if (breakRow) {
    if (breakCount <= 0) {
      rows.Break = {
        type: 'Break',
        weightPct: 0,
        perfect: null,
        great: null,
        good: null,
        miss: null,
        rowTotal: { min: 0, max: 0, exact: true },
      };
    } else {
      const bBonus = 1.0 / breakCount;
      const goodLoss = (breakRow.good || 0) * (pct(1500) + 0.7 * bBonus);
      const missLoss = (breakRow.miss || 0) * (pct(2500) + 1.0 * bBonus);
      totalGoodLost += goodLoss;
      totalMissLost += missLoss;

      const perfCnt = breakRow.perfect || 0;
      const greatCnt = breakRow.great || 0;

      const rawBreakTotal = Math.max(0, totalLost - nonBreakLost);
      const rawResidual = rawBreakTotal - goodLoss - missLoss;

      let perfCell: LossCell | null = null;
      let greatCell: LossCell | null = null;
      let perfectSplit: [number, number] | undefined;
      let greatSplit: [number, number, number] | undefined;
      let rowTotalCell: LossCell;

      if (perfCnt === 0 && greatCnt === 0) {
        const exactBreak = goodLoss + missLoss;
        rowTotalCell = { min: exactBreak, max: exactBreak, exact: true };
      } else {
        const solved = solveDiscreteBreakSplits(
          perfCnt,
          greatCnt,
          rawResidual,
          pct(500),
          bBonus
        );
        breakSolved = solved.solved;
        perfCell = perfCnt > 0 ? rangeCell(solved.perfMin, solved.perfMax) : null;
        greatCell = greatCnt > 0 ? rangeCell(solved.greatMin, solved.greatMax) : null;
        perfectSplit = solved.perfectSplit;
        greatSplit = solved.greatSplit;

        if (solved.solved) {
          rowTotalCell = { min: rawBreakTotal, max: rawBreakTotal, exact: true };
        } else {
          // Score didn't match judgements physically: report true physical Break bounds instead of nonsense
          const lo = goodLoss + missLoss + solved.perfMin + solved.greatMin;
          const hi = goodLoss + missLoss + solved.perfMax + solved.greatMax;
          rowTotalCell = rangeCell(lo, hi) || { min: 0, max: 0, exact: true };
        }
      }

      breakPerfCell = perfCell;
      breakGreatCell = greatCell;

      rows.Break = {
        type: 'Break',
        weightPct: pct(breakCount * BASE_WEIGHT.Break) + 1.0,
        perfect: perfCell,
        great: greatCell,
        good: exactCell(goodLoss),
        miss: exactCell(missLoss),
        rowTotal: rowTotalCell,
        ...(perfectSplit ? { perfectSplit } : {}),
        ...(greatSplit ? { greatSplit } : {}),
      };
    }
  }

  const totalGreatCell = breakGreatCell
    ? rangeCell(nonBreakGreatLost + breakGreatCell.min, nonBreakGreatLost + breakGreatCell.max)
    : exactCell(nonBreakGreatLost);

  return {
    maxAchievement,
    totalLost,
    breakSolved,
    rows,
    columnTotals: {
      perfect: breakPerfCell,
      great: totalGreatCell,
      good: exactCell(totalGoodLost),
      miss: exactCell(totalMissLost),
    },
  };
}

export function formatLossCell(cell: LossCell | null | undefined, decimals = 4): string {
  if (!cell || cell.max < 0.00005) return '';
  if (cell.exact || Math.abs(cell.max - cell.min) < 0.00005) {
    return `-${cell.min.toFixed(decimals)}%`;
  }
  return `-${cell.min.toFixed(decimals)}~${cell.max.toFixed(decimals)}%`;
}

/**
 * Compute maimai DX (101% scale: 100% base + 1% Break bonus pool) judgement tolerances
 * for a target achievement on a chart.
 */
export function computeChartTolerances(
  noteCounts: ChartNoteCounts | undefined,
  targetAchievement: number
): ChartToleranceSummary | null {
  if (!noteCounts || noteCounts.total <= 0) return null;

  const tap = noteCounts.tap || 0;
  const hold = noteCounts.hold || 0;
  const slide = noteCounts.slide || 0;
  const touch = noteCounts.touch || 0;
  const brk = noteCounts.break || 0;

  const totalBase = 500 * (tap + touch) + 1000 * hold + 1500 * slide + 2500 * brk;
  if (totalBase <= 0) return null;

  const pct = (pts: number) => (pts / totalBase) * 100;
  const maxAchievement = brk > 0 ? 101.0 : 100.0;
  const lossBudget = Math.max(0, maxAchievement - targetAchievement);

  const tapGreat = pct(100);
  const tapGood = pct(250);
  const holdGreat = pct(200);
  const slideGreat = pct(300);
  const tapMiss = pct(500);
  const bBonus = brk > 0 ? 1.0 / brk : 0;
  const breakPerfHigh = brk > 0 ? 0.25 * bBonus : 0;
  const breakPerfLow = brk > 0 ? 0.5 * bBonus : 0;
  const breakGreatHigh = brk > 0 ? pct(500) + 0.6 * bBonus : 0;
  const breakGreatMid = brk > 0 ? pct(1000) + 0.6 * bBonus : 0;
  const breakGreatLow = brk > 0 ? pct(1250) + 0.6 * bBonus : 0;
  const breakGood = brk > 0 ? pct(1500) + 0.7 * bBonus : 0;
  const breakMiss = brk > 0 ? pct(2500) + 1.0 * bBonus : 0;

  const safeFloor = (unit: number, cap: number) =>
    unit > 0 ? Math.min(cap, Math.floor((lossBudget + 1e-9) / unit)) : 0;

  return {
    maxAchievement,
    targetAchievement,
    lossBudget,
    unitLoss: {
      tapGreat,
      tapGood,
      holdGreat,
      slideGreat,
      tapMiss,
      breakPerfHigh,
      breakPerfLow,
      breakGreatHigh,
      breakGreatMid,
      breakGreatLow,
      breakGood,
      breakMiss,
    },
    allowed: {
      tapGreats: safeFloor(tapGreat, tap + touch),
      tapGoods: safeFloor(tapGood, tap + touch),
      holdGreats: hold > 0 ? safeFloor(holdGreat, hold) : null,
      slideGreats: slide > 0 ? safeFloor(slideGreat, slide) : null,
      tapMisses: safeFloor(tapMiss, tap + touch),
      breakPerfHigh: brk > 0 ? safeFloor(breakPerfHigh, brk) : null,
      breakPerfLow: brk > 0 ? safeFloor(breakPerfLow, brk) : null,
      breakGreatHigh: brk > 0 ? safeFloor(breakGreatHigh, brk) : null,
      breakGreatMid: brk > 0 ? safeFloor(breakGreatMid, brk) : null,
      breakGreatLow: brk > 0 ? safeFloor(breakGreatLow, brk) : null,
      breakGood: brk > 0 ? safeFloor(breakGood, brk) : null,
      breakMiss: brk > 0 ? safeFloor(breakMiss, brk) : null,
    },
  };
}

const DX_STAR_RATIOS: Record<DxStarTarget, number> = {
  1: 0.85,
  2: 0.9,
  3: 0.93,
  4: 0.95,
  5: 0.97,
};

/**
 * Compute maimai DX Score (3/2/1/0 per note) loss tolerances for a target DX Star tier (1★-5★).
 */
export function computeDxScoreTolerances(
  noteCounts: ChartNoteCounts | undefined,
  targetStars: DxStarTarget
): DxScoreToleranceSummary | null {
  if (!noteCounts || noteCounts.total <= 0) return null;
  const totalNotes = noteCounts.total;
  const maxDxScore = totalNotes * 3;
  const ratio = DX_STAR_RATIOS[targetStars];
  const minDxScore = Math.ceil(ratio * maxDxScore - 1e-9);
  const pointBudget = Math.max(0, maxDxScore - minDxScore);

  return {
    targetStars,
    thresholdPct: Math.round(ratio * 100),
    maxDxScore,
    minDxScore,
    pointBudget,
    allowed: {
      perfects: Math.min(totalNotes, pointBudget),
      greats: Math.min(totalNotes, Math.floor(pointBudget / 2)),
      goodsOrMisses: Math.min(totalNotes, Math.floor(pointBudget / 3)),
    },
  };
}

export function buildYouTubeChartSearchUrl(
  title: string,
  difficulty: Difficulty,
  chartType: ChartType
): string {
  const diffLabel = chartType === 'UTAGE' ? '宴' : difficulty.toUpperCase();
  const typeLabel = chartType === 'UTAGE' ? '' : ` ${chartType}`;
  const q = `${title} maimai ${diffLabel}${typeLabel}`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}
