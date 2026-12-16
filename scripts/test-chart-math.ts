import assert from 'node:assert/strict';
import {
  buildYouTubeChartSearchUrl,
  computeChartTolerances,
  computeJudgementLosses,
  formatLossCell,
} from '../src/utils/chartMath.js';
import { computeFolderStats } from '../src/utils/levelFilter.js';
import {
  detectActiveNewsMaintenance,
  detectMaintenanceCause,
  isDailySegaMaintenanceWindow,
} from '../src/utils/maintenanceDetector.js';
import { buildDemoRecords } from '../server/demoData.js';
import { getNextDxStarInfo, isNearNextDxStar } from '../src/utils/rating.js';
import { summarizeSessionTiming } from '../src/utils/sessionTimingCache.js';
import type { NewsArticleItem, NoteJudgementRow, SongScore } from '../src/types/maimai.js';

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
  const ach = Number((101 - (100 / 55000) * 100 - 0.125).toFixed(4));
  const res = computeJudgementLosses(judgements, ach);
  assert.ok(res);
  assert.equal(res.breakSolved, true);
  approx(res.rows.Tap!.great!.min, (100 / 55000) * 100, 1e-4, 'Tap great');
  assert.equal(res.rows.Break!.perfect!.exact, true, 'Break perf exact');
  approx(res.rows.Break!.perfect!.min, 0.125, 2e-4, 'Break 2550 exact residual');
  approx(res.rows.Break!.rowTotal.min, 0.125, 2e-4, 'Break row total');
}

// Case 2: Both Break PERF (1) and Break GRT (1) non-zero -> discrete solver finds exact unique split!
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 100, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Break', critical: 0, perfect: 1, great: 1, good: 0, miss: 0 },
  ];
  // 1 Break 2500 (-0.25%) + 1 Break 2000 (-(500/55000*100 + 0.30%) = -1.209091%) => total = -1.4591%
  const ach = Number((101 - 0.25 - ((500 / 55000) * 100 + 0.3)).toFixed(4));
  const res = computeJudgementLosses(judgements, ach);
  assert.ok(res);
  assert.equal(res.breakSolved, true);
  const brk = res.rows.Break!;
  assert.equal(brk.perfect!.exact, true, 'Unique integer split solves Break PERF exactly');
  assert.equal(brk.great!.exact, true, 'Unique integer split solves Break GRT exactly');
  approx(brk.perfect!.min, 0.25, 1e-4);
  approx(brk.great!.min, (500 / 55000) * 100 + 0.3, 1e-4);
  assert.equal(formatLossCell(brk.perfect, 4), '-0.2500%');
}

// Case 3: Physically inconsistent score never dumps bogus loss into Break
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 500, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Break', critical: 55, perfect: 9, great: 0, good: 0, miss: 0 },
  ];
  // Max possible loss for 9 Break Perfects out of 64 breaks is 9 * 0.5 / 64 = 0.0703125%
  const res = computeJudgementLosses(judgements, 100.5); // bogus 0.5% gap
  assert.ok(res);
  assert.equal(res.breakSolved, false);
  assert.ok(res.rows.Break!.perfect!.max <= 0.071, 'Must stay within physical Break bounds');
  assert.ok(res.rows.Break!.rowTotal.max <= 0.071, 'Row total must stay within physical Break bounds');
}

// Case 4: Every Demo Mode play record is mathematically self-consistent!
{
  const demoRecs = buildDemoRecords();
  assert.ok(demoRecs.length > 0);
  for (const rec of demoRecs) {
    const res = computeJudgementLosses(rec.judgements, rec.achievement);
    assert.ok(res, `Demo record ${rec.title} has loss breakdown`);
    assert.equal(res.breakSolved, true, `Demo record ${rec.title} must match exact DX math`);
  }
}

// Case 5: Zero-break chart maxes at 100.0%
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 9, perfect: 0, great: 0, good: 0, miss: 1 },
  ];
  const res = computeJudgementLosses(judgements, 90.0);
  assert.ok(res);
  assert.equal(res.maxAchievement, 100.0);
  approx(res.rows.Tap!.miss!.min, 10.0, 1e-4);
}

// Case 6: Tolerance calculator
{
  const tol = computeChartTolerances(
    { tap: 100, hold: 10, slide: 10, touch: 0, break: 2, total: 122 },
    100.5
  );
  assert.ok(tol);
  approx(tol.lossBudget, 0.5, 1e-6);
  approx(tol.unitLoss.tapGreat, 0.125, 1e-6);
  assert.equal(tol.allowed.tapGreats, 4);
  assert.equal(tol.allowed.holdGreats, 2);
  assert.equal(tol.allowed.slideGreats, 1);
  assert.equal(tol.allowed.break2550, 2);
}

// Case 7: YouTube URL encoding
{
  const url = buildYouTubeChartSearchUrl('系ぎて', 'Master', 'DX');
  assert.ok(url.startsWith('https://www.youtube.com/results?search_query='));
  assert.ok(decodeURIComponent(url).includes('系ぎて maimai MASTER DX'));
}

// Case 8: Folder stats excludes unplayed from avgAchievement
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
  approx(stats.avgAchievement, 100.5, 1e-6);
}

// Case 9: Maintenance detection (daily JST window + dated news post + restored suppression)
{
  // 2026-12-17 05:30 JST == 2026-12-16 20:30 UTC
  const duringDaily = new Date('2026-12-16T20:30:00Z');
  assert.equal(isDailySegaMaintenanceWindow(duringDaily).active, true);
  assert.equal(detectMaintenanceCause([], duringDaily)?.kind, 'daily');

  // 2026-12-17 10:00 JST == 2026-12-17 01:00 UTC (outside daily 04:00-07:00 JST)
  const outsideDaily = new Date('2026-12-17T01:00:00Z');
  assert.equal(isDailySegaMaintenanceWindow(outsideDaily).active, false);

  const scheduledPost: NewsArticleItem = {
    id: 'fb-maint-1',
    region: 'intl',
    title: 'Important Notice: Scheduled Maintenance on Dec 17',
    publishedAt: '2026-12-16T06:00:00Z',
    dateLabel: '2026-12-16',
    category: 'Maintenance',
    sourceKind: 'maintenance',
    isMaintenance: true,
    summary: 'maimai DX NET maintenance will be held on Dec 17, 2026 from 04:00 - 11:00 JST.',
    paragraphs: ['Maintenance window: 2026/12/17 04:00 - 11:00 JST.'],
  };
  const detected = detectActiveNewsMaintenance([scheduledPost], outsideDaily);
  assert.equal(detected?.kind, 'news');

  // Superseded by a newer "Service Restored" post -> should return null
  const restoredPost: NewsArticleItem = {
    id: 'fb-restored-2',
    region: 'intl',
    title: 'Important Notice: maimai DX NET Service Restored',
    publishedAt: '2026-12-17T00:30:00Z',
    dateLabel: '2026-12-17',
    category: 'Maintenance',
    sourceKind: 'maintenance',
    isMaintenance: true,
    summary: 'Please note that maimai DX NET service is resumed.',
    paragraphs: ['Please note that maimai DX NET service is resumed.'],
  };
  assert.equal(detectActiveNewsMaintenance([restoredPost, scheduledPost], outsideDaily), null);
}

// Case 10: Real play from screenshot (97.5681%) -> Break splits (11-8) & (2-0-1), weights, and column totals
{
  const judgements: NoteJudgementRow[] = [
    { type: 'Tap', critical: 290, perfect: 245, great: 67, good: 2, miss: 12 },
    { type: 'Hold', critical: 12, perfect: 7, great: 1, good: 1, miss: 0 },
    { type: 'Slide', critical: 163, perfect: 0, great: 1, good: 3, miss: 0 },
    { type: 'Touch', critical: 0, perfect: 0, great: 0, good: 0, miss: 0 },
    { type: 'Break', critical: 13, perfect: 19, great: 3, good: 0, miss: 1 },
  ];
  const res = computeJudgementLosses(judgements, 97.5681);
  assert.ok(res);
  assert.equal(res.breakSolved, true);
  assert.deepEqual(res.rows.Break!.perfectSplit, [11, 8]);
  assert.deepEqual(res.rows.Break!.greatSplit, [2, 0, 1]);
  approx(res.rows.Tap!.weightPct, 46.0045, 1e-3);
  approx(res.rows.Hold!.weightPct, 3.1367, 1e-3);
  approx(res.rows.Slide!.weightPct, 37.4160, 1e-3);
  approx(res.rows.Break!.weightPct, 14.4429, 1e-3);
  // Column totals include Break Great (-1.0754% + -0.3861% = -1.4615%)
  approx(res.columnTotals.perfect!.min, 0.1875, 1e-4);
  approx(res.columnTotals.great!.min, 1.4615, 2e-4);
  approx(res.columnTotals.good!.min, 0.4854, 2e-4);
  approx(res.columnTotals.miss!.min, 1.2974, 2e-4);
}

// Case 11: Next DX Star calculation & Near Next ★ threshold
{
  // 845 / 1000 => 84.5% (0★) -> needs 5 pts for 1★ (850)
  const info1 = getNextDxStarInfo(845, 1000);
  assert.ok(info1);
  assert.equal(info1.currentStars, 0);
  assert.equal(info1.nextStar, 1);
  assert.equal(info1.pointsNeeded, 5);
  assert.equal(isNearNextDxStar(845, 1000), true);

  // 969 / 1000 => 96.9% (4★) -> needs 1 pt for 5★ (970)
  const info5 = getNextDxStarInfo(969, 1000);
  assert.ok(info5);
  assert.equal(info5.currentStars, 4);
  assert.equal(info5.nextStar, 5);
  assert.equal(info5.pointsNeeded, 1);

  // 970 / 1000 => already 5★ -> null
  assert.equal(getNextDxStarInfo(970, 1000), null);
  assert.equal(isNearNextDxStar(970, 1000), false);
}

// Case 12: Session timing summary & chronological trend
{
  const demoRecs = buildDemoRecords().slice(0, 4);
  const summary = summarizeSessionTiming(demoRecs, {});
  assert.equal(summary.loadedCount, 4);
  assert.equal(summary.tracks.length, 4);
  assert.ok(summary.totalFast > 0 && summary.totalLate > 0);
  assert.ok(summary.fastPct > 0 && summary.fastPct < 100);
}

console.log('All Phase 1 + Phase 2 assertions passed!');
