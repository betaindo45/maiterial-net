import assert from 'node:assert/strict';
import type { PlayRecord } from '../src/types/maimai.js';
import {
  archivedEntryToPlayRecord,
  buildActivityHeatmap,
  getChartScoreHistory,
  mergePlaylogArchiveEntries,
  parsePlayedAtDate,
  playRecordToArchivedEntry,
} from '../src/utils/playlogArchive.js';
import { parseLocalBackupText } from '../src/utils/localBackup.js';

function makeRecord(overrides: Partial<PlayRecord> & { title: string; playedAt: string }): PlayRecord {
  return {
    id: overrides.id || `${overrides.title}-${overrides.playedAt}`,
    title: overrides.title,
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '14',
    levelValue: 14.2,
    achievement: 100.1,
    rank: 'SSS',
    dxScore: 2000,
    dxScoreMax: 2200,
    dxStars: 3,
    fc: '',
    fs: '',
    rating: 306,
    playedAt: overrides.playedAt,
    trackNumber: 1,
    isNewRecord: false,
    ...overrides,
  };
}

// 1. Date parsing
const d1 = parsePlayedAtDate('2026/11/29 15:30');
assert.equal(d1.dateKey, '2026-11-29');
assert.ok(d1.timestampMs > 0);
const d2 = parsePlayedAtDate('2026-12-01 09:05:12');
assert.equal(d2.dateKey, '2026-12-01');
assert.ok(d2.timestampMs > d1.timestampMs);
assert.equal(parsePlayedAtDate('invalid').dateKey, '');

// 2. Deduplication, metadata preservation, sorting, and cap
const r1 = makeRecord({
  title: 'Test Song',
  playedAt: '2026/12/20 14:10',
  achievement: 99.8123,
  rank: 'SS+',
  trackNumber: 1,
});
const r1Enriched = makeRecord({
  title: 'Test Song',
  playedAt: '2026/12/20 14:10',
  achievement: 99.8123,
  rank: 'SS+',
  jacketUrl: 'https://example.com/j.png',
  fastCount: 12,
  lateCount: 8,
  trackNumber: 1,
});
const r2 = makeRecord({
  title: 'Test Song',
  playedAt: '2026/12/22 18:00',
  achievement: 100.25,
  rank: 'SSS',
  trackNumber: 2,
});
const r3 = makeRecord({
  title: 'Test Song',
  playedAt: '2026/12/25 19:20',
  achievement: 100.61,
  rank: 'SSS+',
  fc: 'FC',
  trackNumber: 3,
});
const rDiff = makeRecord({
  title: 'Test Song',
  difficulty: 'Expert',
  playedAt: '2026/12/25 19:25',
  achievement: 100.8,
  rank: 'SSS+',
  trackNumber: 4,
});

const merged1 = mergePlaylogArchiveEntries([], [playRecordToArchivedEntry(r1), playRecordToArchivedEntry(r2)]);
const merged2 = mergePlaylogArchiveEntries(merged1, [
  playRecordToArchivedEntry(r1Enriched),
  playRecordToArchivedEntry(r3),
  playRecordToArchivedEntry(rDiff),
]);

assert.equal(merged2.length, 4, 'Duplicate play across syncs must deduplicate cleanly');
const oldestMatch = merged2.find((e) => e.playedAt === '2026/12/20 14:10');
assert.equal(oldestMatch?.jacketUrl, 'https://example.com/j.png');
assert.equal(oldestMatch?.fastCount, 12);
assert.equal(merged2[0].playedAt, '2026/12/25 19:25', 'Archive must sort newest first');

// Roundtrip back to PlayRecord
const roundtrip = archivedEntryToPlayRecord(merged2[0]);
assert.equal(roundtrip.title, 'Test Song');
assert.equal(roundtrip.difficulty, 'Expert');
assert.equal(roundtrip.achievement, 100.8);

// Cap test (maxEntries = 10)
const many = Array.from({ length: 25 }, (_, i) =>
  playRecordToArchivedEntry(
    makeRecord({
      title: `Track ${i}`,
      playedAt: `2026/12/${String((i % 28) + 1).padStart(2, '0')} 12:${String(i).padStart(2, '0')}`,
      achievement: 99 + i * 0.01,
    })
  )
);
const capped = mergePlaylogArchiveEntries([], many, 10);
assert.equal(capped.length, 10, 'Archive must enforce maxEntries cap');

// 3. Per-song score history & chronological deltas
const history = getChartScoreHistory(merged2, {
  title: 'Test Song',
  difficulty: 'Master',
  chartType: 'DX',
});
assert.equal(history.length, 3, 'Should include only Master DX plays of Test Song');
assert.equal(history[0].entry.achievement, 100.61);
assert.equal(history[0].deltaFromPrevious, Number((100.61 - 100.25).toFixed(4)));
assert.equal(history[1].entry.achievement, 100.25);
assert.equal(history[1].deltaFromPrevious, Number((100.25 - 99.8123).toFixed(4)));
assert.equal(history[2].deltaFromPrevious, null, 'Oldest play has null previous delta');

// 4. Activity heatmap & streaks
const streakEntries = [
  playRecordToArchivedEntry(makeRecord({ title: 'A', playedAt: '2026/12/20 10:00' })),
  playRecordToArchivedEntry(makeRecord({ title: 'B', playedAt: '2026/12/21 10:00' })),
  playRecordToArchivedEntry(makeRecord({ title: 'C', playedAt: '2026/12/22 10:00' })),
  // 2-day gap then 2-day streak with 4 plays on Dec 29
  playRecordToArchivedEntry(makeRecord({ title: 'D1', playedAt: '2026/12/29 10:00' })),
  playRecordToArchivedEntry(makeRecord({ title: 'D2', playedAt: '2026/12/29 10:05' })),
  playRecordToArchivedEntry(makeRecord({ title: 'D3', playedAt: '2026/12/29 10:10' })),
  playRecordToArchivedEntry(makeRecord({ title: 'D4', playedAt: '2026/12/29 10:15' })),
  playRecordToArchivedEntry(makeRecord({ title: 'E1', playedAt: '2026/12/30 11:00' })),
];

const hm = buildActivityHeatmap(streakEntries, {
  weeks: 12,
  endDate: new Date(2026, 11, 30),
});
assert.equal(hm.weeks.length, 12);
assert.ok(hm.weeks.every((w) => w.length === 7), 'Every heatmap week column must have 7 days');
assert.equal(hm.totalPlays, 8);
assert.equal(hm.activeDays, 5);
assert.equal(hm.longestStreak, 3, 'Dec 20-22 is a 3-day longest streak');
assert.equal(hm.currentStreak, 2, 'Dec 29-30 is a 2-day current streak');
assert.deepEqual(hm.bestDay, { dateKey: '2026-12-29', count: 4 });
const dec29Cell = hm.weeks.flat().find((c) => c.dateKey === '2026-12-29');
assert.equal(dec29Cell?.count, 4);
assert.equal(dec29Cell?.level, 2, '4 plays should map to intensity level 2');

// 5. Local backup roundtrip & legacy compatibility
const backupWithArchive = parseLocalBackupText(
  JSON.stringify({
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: '2026-12-30T00:00:00.000Z',
    grindQueue: [],
    chartNotes: {},
    sessionTiming: {},
    progressHistory: {},
    playlogArchive: { PLAYER: merged2 },
    preferences: {},
  })
);
assert.equal(backupWithArchive.summary.archivedPlays, 4);
assert.equal(backupWithArchive.backup.playlogArchive?.PLAYER.length, 4);

const legacyBackup = parseLocalBackupText(
  JSON.stringify({
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: '2026-12-30T00:00:00.000Z',
    grindQueue: [],
    chartNotes: {},
    sessionTiming: {},
    progressHistory: {},
    preferences: {},
  })
);
assert.equal(legacyBackup.summary.archivedPlays, 0);

console.log('Phase 4 Playlog Archive & Activity Heatmap unit tests passed!');
