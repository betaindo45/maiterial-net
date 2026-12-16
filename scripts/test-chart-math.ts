import assert from 'node:assert/strict';
import {
  buildYouTubeChartSearchUrl,
  computeChartTolerances,
  computeJudgementLosses,
  formatLossCell,
} from '../src/utils/chartMath.js';
import { computeFolderStats } from '../src/utils/levelFilter.js';
import type { NoteJudgementRow, SongScore } from '../src/types/maimai.js';

function approx(actual: number, expected: number, eps = 1e-4, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg || 'approx'}: expected ${expected}, got ${actual}`
  );
}

// Case 1: 100 Taps (base 50000) + 2 Breaks (base 5000) => S = 55000, B = 0.5%
// 1 Tap Great (-0.181818%) + 1 Break 2550 (-0.1250%) => achievement = 100.6932%
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 99, perfect: 0, great: 1, good: 0, miss: 0 },
    { type: 'Hold', critical: 0, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Slide', critical: 0, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Touch', critical: 0, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Break', critical: 1, perfect: 1, great: 0, good: 0, miss: 0 },
  ];
  const ach = 101 - (100 / 55000) * 100 - 0.125;
  const res = computeJudgementLosses(judgements, Number(ach.toFixed(4)));
  assert.ok(res);
  approx(res.rows.Tap!.great!.min, (100 / 55000) * 100, 1e-4, 'Tap great');
  assert.equal(res.rows.Break!.perfect!.exact, true, 'Break perf exact when great == 0');
  approx(res.rows.Break!.perfect!.min, 0.125, 2e-4, 'Break 2550 exact residual');
  approx(res.rows.Break!.rowTotal.min, 0.125, 2e-4, 'Break row total');
}

// Case 2: Both Break PERF (1) and Break GRT (1) non-zero -> exact row total + tightened range
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 100, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Break', critical: 0, perfect: 1, great: 1, good: 0, miss: 0 },
  ];
  // 1 Break 2500 (-0.25%) + 1 Break 2000 (-(500/55000*100 + 0.30%) = -1.209091%) => total = -1.4591%
  const ach = Number((101 - 0.25 - ((500 / 55000) * 100 + 0.3)).toFixed(4));
  const res = computeJudgementLosses(judgements, ach);
  assert.ok(res);
  const brk = res.rows.Break!;
  approx(brk.rowTotal.min, 101 - ach, 1e-4, 'Break exact row total');
  assert.ok(brk.perfect && brk.great);
  assert.ok(brk.perfect.min <= 0.25 + 1e-3 && brk.perfect.max >= 0.25 - 1e-3, 'Break perf contains true 0.25');
  assert.ok(brk.great.min <= 1.2091 + 1e-3 && brk.great.max >= 1.2091 - 1e-3, 'Break great contains true 1.2091');
  assert.ok(formatLossCell(brk.great, true).includes('~') || brk.great.exact);
}

// Case 3: Zero-break chart maxes at 100.0%
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 9, perfect: 0, great: 0, good: 0, miss: 1 },
  ];
  const res = computeJudgementLosses(judgements, 90.0);
  assert.ok(res);
  assert.equal(res.maxAchievement, 100.0);
  approx(res.rows.Tap!.miss!.min, 10.0, 1e-4);
}

// Case 4: Tolerance calculator
{
  const tol = computeChartTolerances(
    { tap: 100, hold: 10, slide: 10, touch: 0, break: 2, total: 122 },
    100.5
  );
  assert.ok(tol);
  approx(tol.lossBudget, 0.5, 1e-6);
  // Total base = 50000 + 10000 + 15000 + 5000 = 80000 -> tapGreat = 100/80000*100 = 0.125% -> 4 allowed
  approx(tol.unitLoss.tapGreat, 0.125, 1e-6);
  assert.equal(tol.allowed.tapGreats, 4);
  assert.equal(tol.allowed.holdGreats, 2);
  assert.equal(tol.allowed.slideGreats, 1);
  assert.equal(tol.allowed.break2550, 2); // capped at break count (2)
}

// Case 5: YouTube URL encoding
{
  const url = buildYouTubeChartSearchUrl('系ぎて', 'Master', 'DX');
  assert.ok(url.startsWith('https://www.youtube.com/results?search_query='));
  assert.ok(decodeURIComponent(url).includes('系ぎて maimai MASTER DX'));
}

// Case 6: Folder stats excludes unplayed from avgAchievement
{
  const mk = (overrides: Partial<SongScore>): SongScore => ({
    id: '1',
    title: 'Test',
    genre: 'maimai',
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '13+',
    levelValue: 13.7,
    achievement: 100.5,
    rank: 'SSS+',
    fc: 'FC',
    fs: '',
    dxScore: 1000,
    dxScoreMax: 1100,
    dxStars: 2,
    rating: 308,
    ...overrides,
  });
  const stats = computeFolderStats([
    mk({ id: '1', achievement: 100.5 }),
    mk({ id: '2', achievement: 0, rank: 'None', fc: '', rating: 0, isUnplayed: true }),
  ]);
  assert.equal(stats.count, 2);
  assert.equal(stats.playedCount, 1);
  assert.equal(stats.unplayedCount, 1);
  approx(stats.avgAchievement, 100.5, 1e-6, 'Unplayed must not dilute average');
}

console.log('All Phase 1 chart math & folder stats assertions passed!');
