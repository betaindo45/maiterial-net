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
  perfect: LossCell | null;
  great: LossCell | null;
  good: LossCell | null;
  miss: LossCell | null;
  rowTotal: LossCell;
}

export interface PlayLossBreakdown {
  maxAchievement: number;
  totalLost: number;
  rows: Partial<Record<NoteJudgementRow['type'], JudgementRowLoss>>;
}

export interface ChartToleranceSummary {
  maxAchievement: number;
  targetAchievement: number;
  lossBudget: number;
  unitLoss: {
    tapGreat: number;
    holdGreat: number;
    slideGreat: number;
    tapGood: number;
    tapMiss: number;
    break2550: number;
    break2500: number;
    break2000: number;
  };
  allowed: {
    tapGreats: number;
    holdGreats: number | null;
    slideGreats: number | null;
    tapMisses: number;
    break2550: number | null;
    break2000: number | null;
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
  const exact = hi - lo < 0.0004;
  return { min: lo, max: exact ? lo : hi, exact };
}

/**
 * Compute per-note-type and per-judgement achievement % lost on a maimai DX play.
 * Uses exact DX scoring weights for Tap/Hold/Slide/Touch/Break Good/Break Miss,
 * and derives exact total Break loss from (maxAchievement - achievement - nonBreakLoss).
 */
export function computeJudgementLosses(
  judgements: NoteJudgementRow[] | undefined,
  achievement: number
): PlayLossBreakdown | null {
  if (!judgements || judgements.length === 0 || !Number.isFinite(achievement)) {
    return null;
  }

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

  for (const row of judgements) {
    if (row.type === 'Break') continue;
    const w = BASE_WEIGHT[row.type];
    const greatLoss = (row.great || 0) * pct(w * 0.2);
    const goodLoss = (row.good || 0) * pct(w * 0.5);
    const missLoss = (row.miss || 0) * pct(w);
    const sum = greatLoss + goodLoss + missLoss;
    nonBreakLost += sum;

    rows[row.type] = {
      type: row.type,
      perfect: null,
      great: exactCell(greatLoss),
      good: exactCell(goodLoss),
      miss: exactCell(missLoss),
      rowTotal: { min: sum, max: sum, exact: true },
    };
  }

  const breakRow = judgements.find((r) => r.type === 'Break');
  if (breakRow) {
    if (breakCount <= 0) {
      rows.Break = {
        type: 'Break',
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
      const breakTotalLost = Math.max(0, totalLost - nonBreakLost);
      const residual = Math.max(0, breakTotalLost - goodLoss - missLoss);

      const perfCnt = breakRow.perfect || 0;
      const greatCnt = breakRow.great || 0;

      let perfCell: LossCell | null = null;
      let greatCell: LossCell | null = null;

      if (perfCnt > 0 && greatCnt === 0) {
        perfCell = exactCell(residual);
      } else if (greatCnt > 0 && perfCnt === 0) {
        greatCell = exactCell(residual);
      } else if (perfCnt > 0 && greatCnt > 0) {
        const pMin = perfCnt * 0.25 * bBonus;
        const pMax = perfCnt * 0.5 * bBonus;
        const gMin = greatCnt * (pct(500) + 0.6 * bBonus);
        const gMax = greatCnt * (pct(1250) + 0.6 * bBonus);

        const tightPMin = Math.max(pMin, residual - gMax);
        const tightPMax = Math.min(pMax, residual - gMin);
        const tightGMin = Math.max(gMin, residual - pMax);
        const tightGMax = Math.min(gMax, residual - pMin);

        perfCell =
          tightPMin <= tightPMax + 1e-4
            ? rangeCell(tightPMin, tightPMax)
            : rangeCell(pMin, pMax);
        greatCell =
          tightGMin <= tightGMax + 1e-4
            ? rangeCell(tightGMin, tightGMax)
            : rangeCell(gMin, gMax);
      }

      rows.Break = {
        type: 'Break',
        perfect: perfCell,
        great: greatCell,
        good: exactCell(goodLoss),
        miss: exactCell(missLoss),
        rowTotal: { min: breakTotalLost, max: breakTotalLost, exact: true },
      };
    }
  }

  return {
    maxAchievement,
    totalLost,
    rows,
  };
}

function fmtNum(val: number, compact: boolean): string {
  if (!compact) return val.toFixed(4);
  if (val < 0.01) return val.toFixed(3);
  return val.toFixed(2);
}

export function formatLossCell(cell: LossCell | null | undefined, compact = true): string {
  if (!cell || cell.max < 0.00005) return '';
  if (cell.exact || Math.abs(cell.max - cell.min) < 0.0005) {
    return `-${fmtNum(cell.min, compact)}%`;
  }
  return `-${fmtNum(cell.min, compact)}~${fmtNum(cell.max, compact)}%`;
}

/**
 * Compute exact Great / Miss / Break allowances for a target achievement on a chart.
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
  const holdGreat = pct(200);
  const slideGreat = pct(300);
  const tapGood = pct(250);
  const tapMiss = pct(500);
  const bBonus = brk > 0 ? 1.0 / brk : 0;
  const break2550 = brk > 0 ? 0.25 * bBonus : 0;
  const break2500 = brk > 0 ? 0.5 * bBonus : 0;
  const break2000 = brk > 0 ? pct(500) + 0.6 * bBonus : 0;

  const safeFloor = (unit: number, cap: number) =>
    unit > 0 ? Math.min(cap, Math.floor((lossBudget + 1e-9) / unit)) : 0;

  return {
    maxAchievement,
    targetAchievement,
    lossBudget,
    unitLoss: {
      tapGreat,
      holdGreat,
      slideGreat,
      tapGood,
      tapMiss,
      break2550,
      break2500,
      break2000,
    },
    allowed: {
      tapGreats: safeFloor(tapGreat, tap + touch),
      holdGreats: hold > 0 ? safeFloor(holdGreat, hold) : null,
      slideGreats: slide > 0 ? safeFloor(slideGreat, slide) : null,
      tapMisses: safeFloor(tapMiss, tap + touch),
      break2550: brk > 0 ? safeFloor(break2550, brk) : null,
      break2000: brk > 0 ? safeFloor(break2000, brk) : null,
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
