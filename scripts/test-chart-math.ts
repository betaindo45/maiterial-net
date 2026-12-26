import assert from 'node:assert/strict';
import {
  buildYouTubeChartSearchUrl,
  computeChartTolerances,
  computeDxScoreTolerances,
  computeJudgementLosses,
  formatLossCell,
} from '../src/utils/chartMath.js';
import { computeFolderStats } from '../src/utils/levelFilter.js';
import {
  detectActiveNewsMaintenance,
  detectMaintenanceCause,
  isDailySegaMaintenanceWindow,
} from '../src/utils/maintenanceDetector.js';
import { buildDemoAllSongs, buildDemoRatingBreakdown, buildDemoRecords } from '../server/demoData.js';
import { parseFriendVsPage, parseMusicDetail } from '../server/parser.js';
import { getNextDxStarInfo, isNearNextDxStar } from '../src/utils/rating.js';
import { summarizeSessionTiming } from '../src/utils/sessionTimingCache.js';
import {
  compareSongsWithRival,
  parseRivalJsonText,
  summarizeRivalComparison,
} from '../src/utils/rivalCompare.js';
import { generateQrMatrix } from '../src/utils/qrCode.js';
import { parseLocalBackupText } from '../src/utils/localBackup.js';
import { buildSkillProfile } from '../src/utils/skillProfile.js';
import { buildGoalRatingPlan, getDefaultGoalRating } from '../src/utils/goalPlanner.js';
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

// Case 6: DX Achievement % and DX Score (★) tolerance calculators
{
  const counts = { tap: 100, hold: 10, slide: 10, touch: 0, break: 2, total: 122 };
  const tol = computeChartTolerances(counts, 100.5);
  assert.ok(tol);
  approx(tol.lossBudget, 0.5, 1e-6);
  approx(tol.unitLoss.tapGreat, 0.125, 1e-6);
  approx(tol.unitLoss.tapGood, 0.3125, 1e-6);
  assert.equal(tol.allowed.tapGreats, 4);
  assert.equal(tol.allowed.tapGoods, 1);
  assert.equal(tol.allowed.holdGreats, 2);
  assert.equal(tol.allowed.slideGreats, 1);
  assert.equal(tol.allowed.breakPerfHigh, 2);
  assert.equal(tol.allowed.breakPerfLow, 2);
  assert.equal(tol.allowed.breakGreatHigh, 0);
  assert.equal(tol.allowed.breakMiss, 0);

  // DX Score ★ tolerances: 122 notes -> maxDxScore = 366, 5★ (97%) min = ceil(355.02) = 356 -> budget = 10 pts
  const dx5 = computeDxScoreTolerances(counts, 5);
  assert.ok(dx5);
  assert.equal(dx5.maxDxScore, 366);
  assert.equal(dx5.minDxScore, 356);
  assert.equal(dx5.pointBudget, 10);
  assert.equal(dx5.allowed.perfects, 10);
  assert.equal(dx5.allowed.greats, 5);
  assert.equal(dx5.allowed.goodsOrMisses, 3);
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

// Case 9: Maintenance detection (region-aware daily JST windows + dated news post + restored suppression)
{
  // Before 2026-09-01 JST (2026-08-31 05:30 JST == 2026-08-30 20:30 UTC): INTL still uses 04:00-07:00 JST
  const preCutoffDaily = new Date('2026-08-30T20:30:00Z');
  assert.equal(isDailySegaMaintenanceWindow(preCutoffDaily, 'intl').active, true);
  assert.equal(isDailySegaMaintenanceWindow(preCutoffDaily, 'intl').windowLabel, '04:00-07:00 JST');

  // After 2026-09-01 JST (Thu 2026-12-17 01:30 JST == 2026-12-16 16:30 UTC): INTL daily 01:00-02:00 JST
  const intlRegularWindow = new Date('2026-12-16T16:30:00Z');
  assert.equal(isDailySegaMaintenanceWindow(intlRegularWindow, 'intl').active, true);
  assert.equal(isDailySegaMaintenanceWindow(intlRegularWindow, 'intl').windowLabel, '01:00-02:00 JST');
  assert.equal(detectMaintenanceCause([], intlRegularWindow, 'intl')?.kind, 'daily');
  assert.equal(isDailySegaMaintenanceWindow(intlRegularWindow, 'jp').active, false);

  // Thu 2026-12-17 03:00 JST == 2026-12-16 18:00 UTC: NOT Wednesday -> INTL inactive
  const intlThu3am = new Date('2026-12-16T18:00:00Z');
  assert.equal(isDailySegaMaintenanceWindow(intlThu3am, 'intl').active, false);

  // Wed 2026-12-16 03:00 JST == 2026-12-15 18:00 UTC: Wednesday extended 01:00-04:00 JST on INTL
  const intlWed3am = new Date('2026-12-15T18:00:00Z');
  assert.equal(isDailySegaMaintenanceWindow(intlWed3am, 'intl').active, true);
  assert.equal(isDailySegaMaintenanceWindow(intlWed3am, 'intl').windowLabel, 'Wed 01:00-04:00 JST');
  assert.equal(detectMaintenanceCause([], intlWed3am, 'intl')?.title.includes('Wed 01:00-04:00 JST'), true);

  // 2026-12-17 05:30 JST == 2026-12-16 20:30 UTC: JP still uses 04:00-07:00 JST, INTL is online
  const jpDailyWindow = new Date('2026-12-16T20:30:00Z');
  assert.equal(isDailySegaMaintenanceWindow(jpDailyWindow, 'jp').active, true);
  assert.equal(detectMaintenanceCause([], jpDailyWindow, 'jp')?.kind, 'daily');
  assert.equal(isDailySegaMaintenanceWindow(jpDailyWindow, 'intl').active, false);

  // 2026-12-17 10:00 JST == 2026-12-17 01:00 UTC (outside all daily windows)
  const outsideDaily = new Date('2026-12-17T01:00:00Z');
  assert.equal(isDailySegaMaintenanceWindow(outsideDaily, 'intl').active, false);
  assert.equal(isDailySegaMaintenanceWindow(outsideDaily, 'jp').active, false);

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

// Case 13: SEGA NET Friend VS HTML parser
{
  const html = `
    <div class="main_wrapper t_c">
      <div class="screw_block m_15">maimai</div>
      <div class="w_450 m_15 p_3 f_0">
        <img class="music_kind_icon" src="/maimai-mobile/img/music_dx.png" />
        <div class="music_lv_block">14</div>
        <div class="music_name_block">系ぎて</div>
        <table><tr><td class="w_120 f_b">100.4200%</td><td class="w_120 f_b">100.1800%</td></tr></table>
      </div>
      <div class="w_450 m_15 p_3 f_0">
        <img class="music_kind_icon" src="/maimai-mobile/img/music_standard.png" />
        <div class="music_lv_block">13+</div>
        <div class="music_name_block">ゴーストルール</div>
        <table><tr><td class="w_120 f_b">― %</td><td class="w_120 f_b">99.8500%</td></tr></table>
      </div>
    </div>
  `;
  const rows = parseFriendVsPage(html, 3);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, '系ぎて');
  assert.equal(rows[0].chartType, 'DX');
  assert.equal(rows[0].outcome, 'win');
  approx(rows[0].diff!, 0.24, 1e-4);
  assert.equal(rows[1].title, 'ゴーストルール');
  assert.equal(rows[1].chartType, 'STD');
  assert.equal(rows[1].outcome, 'only-rival');
  assert.equal(rows[1].myAchievement, null);
  approx(rows[1].rivalAchievement!, 99.85, 1e-4);
}

// Case 14: Rival JSON import + comparison
{
  const rivalJson = JSON.stringify({
    app: 'Maiterial Net',
    profile: { name: 'RIVAL_X', rating: 15200 },
    songs: [
      { title: 'Song A', difficulty: 'Master', chartType: 'DX', level: '13+', levelValue: 13.7, achievement: 100.2 },
      { title: 'Song B', difficulty: 'Master', chartType: 'STD', level: '14', levelValue: 14.1, achievement: 100.6 },
    ],
  });
  const parsed = parseRivalJsonText(rivalJson);
  assert.equal(parsed.rivalName, 'RIVAL_X');
  assert.equal(parsed.songs.length, 2);
  const mySongs: SongScore[] = [
    {
      id: 'm1', title: 'Song A', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX',
      level: '13+', levelValue: 13.7, achievement: 100.5, rank: 'SSS+', fc: 'FC', fs: '',
      dxScore: 1000, dxScoreMax: 1100, dxStars: 2, rating: 308,
    },
    {
      id: 'm2', title: 'Song B', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD',
      level: '14', levelValue: 14.1, achievement: 100.1, rank: 'SSS', fc: '', fs: '',
      dxScore: 1000, dxScoreMax: 1100, dxStars: 2, rating: 304,
    },
  ];
  const entries = compareSongsWithRival(mySongs, parsed.songs);
  const sum = summarizeRivalComparison(entries);
  assert.equal(sum.wins, 1);
  assert.equal(sum.losses, 1);
  assert.equal(sum.sharedCount, 2);
}

// Case 15: Version 2-M QR Code structure check
{
  const grid = generateQrMatrix('123456789012345');
  assert.equal(grid.length, 25);
  assert.equal(grid[0].length, 25);
  // Finder centers & borders
  assert.equal(grid[0][0], true);
  assert.equal(grid[3][3], true);
  assert.equal(grid[0][24], true);
  assert.equal(grid[24][0], true);
  // Alignment pattern center (18, 18) & dark module (17, 8)
  assert.equal(grid[18][18], true);
  assert.equal(grid[17][8], true);
}

// Case 16: Local Backup JSON validation & prototype-pollution guard
{
  const validRaw = JSON.stringify({
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: '2026-12-17T00:00:00.000Z',
    grindQueue: ['song a::Master::DX', ''],
    chartNotes: { 'song a::Master::DX': 'mirror + slide +0.5', __proto__: 'evil' },
    sessionTiming: {
      '2026/12/17 12:00::Song A::Master::100.5000': { fastCount: 12, lateCount: 9, updatedAt: '2026-12-17T00:00:00Z' },
    },
    progressHistory: {
      PLAYER: {
        playerName: 'PLAYER',
        snapshots: [{ timestamp: '2026-12-17T00:00:00Z', totalRating: 15200, newTotal: 4500, oldTotal: 10700, playCount: 120, b50: {} }],
        gains: [],
      },
    },
    preferences: { mode: 'dark', seedId: 'master', startupAnimationEnabled: false },
  });
  const parsed = parseLocalBackupText(validRaw);
  assert.equal(parsed.summary.grindCount, 1);
  assert.equal(parsed.summary.notesCount, 1);
  assert.equal(parsed.summary.timingCount, 1);
  assert.equal(parsed.summary.historySnapshots, 1);
  assert.equal(parsed.backup.preferences.mode, 'dark');
  assert.equal(parsed.backup.preferences.seedId, 'master');
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.backup.chartNotes, '__proto__'), false);

  assert.throws(() => parseLocalBackupText(JSON.stringify({ app: 'Other', kind: 'local-backup' })));
}

// Case 17: parseMusicDetail extracts per-difficulty playcounts, scores (including Basic/Advanced), and favorite toggle form
{
  const intlHtml = `
    <div class="basic_block">
      <div class="m_5 f_15 break">Xaleid◆scopiX</div>
      <img src="/maimai-mobile/img/music_dx.png" />
      <form action="/maimai-mobile/record/musicDetail/favoriteDrop/">
        <input type="hidden" name="idx" value="abc123" />
        <input type="hidden" name="token" value="tok999" />
      </form>
    </div>
    <div class="music_basic_score_back">
      <div class="music_lv_block">5</div>
      <div class="music_score_block">100.8500%</div>
      <div class="music_score_block w_190">610 / 630</div>
      <img src="/maimai-mobile/img/music_icon_ap.png" />
      <div>Play Count：1 times</div>
    </div>
    <div class="music_expert_score_back">
      <div class="music_lv_block">12+</div>
      <div class="music_score_block">100.4200%</div>
      <div class="music_score_block w_190">1,820 / 2,010</div>
      <img src="/maimai-mobile/img/music_icon_fcp.png" />
      <div>Play Count：3 times</div>
    </div>
    <div class="music_master_score_back">
      <div class="music_lv_block">14+</div>
      <div class="music_score_block">100.1234%</div>
      <div>Play Count：19 times</div>
    </div>
  `;
  const parsedIntl = parseMusicDetail(intlHtml, 'abc123');
  assert.equal(parsedIntl.title, 'Xaleid◆scopiX');
  assert.equal(parsedIntl.playCountsByDifficulty.Basic, 1);
  assert.equal(parsedIntl.playCountsByDifficulty.Expert, 3);
  assert.equal(parsedIntl.playCountsByDifficulty.Master, 19);
  assert.equal(parsedIntl.totalPlayCount, 23);
  assert.equal(parsedIntl.scoresByDifficulty?.Basic?.achievement, 100.85);
  assert.equal(parsedIntl.scoresByDifficulty?.Basic?.fc, 'AP');
  assert.equal(parsedIntl.scoresByDifficulty?.Basic?.level, '5');
  assert.equal(parsedIntl.scoresByDifficulty?.Expert?.achievement, 100.42);
  assert.equal(parsedIntl.scoresByDifficulty?.Expert?.dxScore, 1820);
  assert.equal(parsedIntl.scoresByDifficulty?.Expert?.dxScoreMax, 2010);
  assert.equal(parsedIntl.scoresByDifficulty?.Expert?.fc, 'FC+');
  assert.equal(parsedIntl.scoresByDifficulty?.Master?.achievement, 100.1234);
  assert.equal(parsedIntl.isFavorite, true);
  assert.equal(parsedIntl.canToggleFavorite, true);
  assert.equal(parsedIntl.favoriteFields?.token, 'tok999');

  const jpHtml = `
    <div class="basic_block">
      <div class="m_5 f_15 break">ゴーストルール</div>
      <form action="/maimai-mobile/record/musicDetail/favoriteAdd/">
        <input type="hidden" name="idx" value="jp1" />
      </form>
    </div>
    <div class="music_master_score_back">プレイ回数：12回</div>
    <div class="music_remaster_score_back">プレイ回数：8回</div>
  `;
  const parsedJp = parseMusicDetail(jpHtml, 'jp1');
  assert.equal(parsedJp.playCountsByDifficulty.Master, 12);
  assert.equal(parsedJp.playCountsByDifficulty['Re:MASTER'], 8);
  assert.equal(parsedJp.totalPlayCount, 20);
  assert.equal(parsedJp.isFavorite, false);
  assert.equal(parsedJp.canToggleFavorite, true);
}

// Case 18: Level Mastery Skill Profile & Goal Rating Planner
{
  const demoSongs = buildDemoAllSongs();
  const sp = buildSkillProfile(demoSongs);
  assert.ok(sp.totalPlayed > 0);
  assert.ok(sp.levelRows.length > 0);
  assert.ok(sp.constantRows.length > 0);
  assert.ok(sp.levelRows[0].sortOrder >= sp.levelRows[sp.levelRows.length - 1].sortOrder);

  const demoRating = buildDemoRatingBreakdown();
  const nextGoal = getDefaultGoalRating(demoRating.totalRating);
  assert.ok(nextGoal > demoRating.totalRating);
  const plan = buildGoalRatingPlan(demoRating, nextGoal);
  assert.equal(plan.neededTotal, nextGoal - demoRating.totalRating);
  assert.equal(plan.requiredPerChartAvg, Math.ceil(nextGoal / 50));
  assert.ok(plan.benchmarks.length > 0);
}

console.log('All Phase 1-4 + Batch A + Batch B assertions passed!');
