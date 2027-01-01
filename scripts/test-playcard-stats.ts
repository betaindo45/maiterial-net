import assert from 'node:assert/strict';
import { parseMusicDetail } from '../server/parser.js';
import { buildDemoSongDetail } from '../server/demoData.js';
import { parseLocalBackupText } from '../src/utils/localBackup.js';
import {
  getAllSongPlayCounts,
  getSongPlayCountKey,
  replaceAllSongPlayCounts,
  saveSongPlayCount,
} from '../src/utils/songPlayCountCache.js';
import {
  buildLatestChartPlayedAtMap,
  computeTotalSongPlays,
  findMatchingSongIdx,
  formatChartMetaLabel,
  formatPlayCountBadge,
  formatPlayCountText,
  formatTotalPlaysBadge,
  getChartPlayedAtKey,
  isPlayedDifficultyRow,
  pickNewestPlayedAt,
  resolveChartPlayStats,
  resolvePlayCardLastPlayed,
} from '../src/utils/playCardStats.js';

// 1. parseMusicDetail extracts per-difficulty lastPlayedByDifficulty and picks the newest song-level lastPlayedAt
const sampleMusicDetailHtml = `
<html><body>
  <div class="basic_block">
    <div class="m_5 f_15 break">Test Song</div>
    <img src="music_dx.png" />
  </div>
  <div class="music_basic_score_back">
    <div class="music_lv_block">5</div>
    <div class="music_score_block">100.5000%</div>
    <div>Play Count: 2</div>
    <div>Last Played: 2025/04/10 11:00</div>
  </div>
  <div class="music_expert_score_back">
    <div class="music_lv_block">12+</div>
    <div class="music_score_block">100.2100%</div>
    <div>Play Count: 5</div>
    <div>Last Played: 2026/08/19 16:45</div>
  </div>
  <div class="music_master_score_back">
    <div class="music_lv_block">14</div>
    <div class="music_score_block">100.6234%</div>
    <div>Play Count: 14</div>
    <div>Last Played: 2026/12/25 19:20</div>
  </div>
</body></html>
`;

const parsedDetail = parseMusicDetail(sampleMusicDetailHtml, 'idx-test-1');
assert.deepEqual(parsedDetail.playCountsByDifficulty, {
  Basic: 2,
  Expert: 5,
  Master: 14,
});
assert.equal(parsedDetail.totalPlayCount, 21);
assert.deepEqual(parsedDetail.lastPlayedByDifficulty, {
  Basic: '2025/04/10 11:00',
  Expert: '2026/08/19 16:45',
  Master: '2026/12/25 19:20',
});
assert.equal(parsedDetail.lastPlayedAt, '2026/12/25 19:20');

// 1b. Body-only timestamp fallback picks newest timestamp on page
const fallbackDetailHtml = `
<html><body>
  <div class="basic_block"><div class="m_5 f_15 break">Old Page</div></div>
  <div>Last Played: 2024/01/02 10:00</div>
  <div>Last Played: 2026/11/03 21:15</div>
</body></html>
`;
const fallbackDetail = parseMusicDetail(fallbackDetailHtml, 'idx-fallback');
assert.equal(fallbackDetail.lastPlayedAt, '2026/11/03 21:15');

// 1c. 0.0000% played chart with Play Count > 0 still populates scoresByDifficulty (DX max, FS, level)
const zeroScoreHtml = `
<html><body>
  <div class="basic_block"><div class="m_5 f_15 break">Zero Test</div><img src="music_dx.png" /></div>
  <div class="music_basic_score_back">
    <div class="music_lv_block">6</div>
    <div class="music_score_block">0.0000%</div>
    <div class="music_score_block w_190">0 / 960</div>
    <img src="music_icon_sync.png" />
    <div>Play Count: 1</div>
    <div>Last Played: 2026/07/08 21:36</div>
  </div>
</body></html>
`;
const zeroDetail = parseMusicDetail(zeroScoreHtml, 'idx-zero');
assert.equal(zeroDetail.playCountsByDifficulty.Basic, 1);
assert.equal(zeroDetail.scoresByDifficulty?.Basic?.achievement, 0);
assert.equal(zeroDetail.scoresByDifficulty?.Basic?.dxScoreMax, 960);
assert.equal(zeroDetail.scoresByDifficulty?.Basic?.fs, 'SYNC');
assert.equal(zeroDetail.scoresByDifficulty?.Basic?.level, '6');

// 2. buildDemoSongDetail provides per-difficulty lastPlayedByDifficulty and newest lastPlayedAt
const demoDetail = buildDemoSongDetail('demo-1', new Set());
assert.ok(demoDetail.lastPlayedByDifficulty, 'demo detail should include lastPlayedByDifficulty');
const demoDiffs = Object.keys(demoDetail.playCountsByDifficulty);
assert.ok(demoDiffs.length > 0);
for (const d of demoDiffs) {
  assert.ok(
    demoDetail.lastPlayedByDifficulty?.[d as keyof typeof demoDetail.lastPlayedByDifficulty],
    `demo detail should include lastPlayedByDifficulty for ${d}`
  );
}
assert.equal(
  demoDetail.lastPlayedAt,
  pickNewestPlayedAt(...Object.values(demoDetail.lastPlayedByDifficulty || {}))
);

// 3. formatPlayCountBadge hides total song playcount in single-chart mode (only falls back to total when chart count absent)
assert.equal(formatPlayCountBadge({ chart: 14, total: 17 }), '14 PLAYS');
assert.equal(formatPlayCountBadge({ chart: 14, total: 17 }, true), '14P');
assert.equal(formatPlayCountBadge({ chart: 1, total: 4 }), '1 PLAY');
assert.equal(formatPlayCountBadge({ chart: 1, total: 4 }, true), '1P');
assert.equal(formatPlayCountBadge({ chart: 14, total: 14 }), '14 PLAYS');
assert.equal(formatPlayCountBadge({ chart: 1, total: 1 }), '1 PLAY');
assert.equal(formatPlayCountBadge({ total: 6 }), '6 PLAYS');
assert.equal(formatPlayCountBadge({ chart: 3 }), '3 PLAYS');
assert.equal(formatPlayCountBadge({ chart: 0, total: 0 }), null);
assert.equal(formatPlayCountBadge(undefined), null);
assert.equal(formatPlayCountBadge(null), null);

// 3b. Total song plays badge for All Difficulties mode
assert.equal(formatTotalPlaysBadge(7), '7 TOTAL PLAYS');
assert.equal(formatTotalPlaysBadge(1), '1 TOTAL PLAY');
assert.equal(formatTotalPlaysBadge(7, true), '7 TOTAL');
assert.equal(formatTotalPlaysBadge(0), null);
assert.equal(formatTotalPlaysBadge(undefined), null);
assert.equal(computeTotalSongPlays([{ playCount: 1 }, { playCount: 4 }, { playCount: 1 }], 5), 6);
assert.equal(computeTotalSongPlays([{ playCount: 1 }], 7), 7);

// 4. pickNewestPlayedAt
assert.equal(
  pickNewestPlayedAt('2026/12/05 14:20', undefined, '2026/12/25 19:20', '2026/12/10 09:00'),
  '2026/12/25 19:20'
);
assert.equal(pickNewestPlayedAt(undefined, '', '  '), undefined);

// 5. resolvePlayCardLastPlayed deduplication vs record.playedAt
assert.equal(
  resolvePlayCardLastPlayed({ lastPlayedAt: '2026/12/25 14:20' }),
  '2026/12/25 14:20'
);
assert.equal(
  resolvePlayCardLastPlayed({
    recordPlayedAt: '2026/12/25 14:20',
    lastPlayedAt: '2026/12/25 14:20',
  }),
  undefined
);
assert.equal(
  resolvePlayCardLastPlayed({
    recordPlayedAt: '2026/12/25 14:20',
    lastPlayedAt: '2026/12/20 11:00',
  }),
  undefined
);
assert.equal(
  resolvePlayCardLastPlayed({
    recordPlayedAt: '2026/12/20 14:00',
    lastPlayedAt: '2026/12/25 19:20',
  }),
  '2026/12/25 19:20'
);
assert.equal(resolvePlayCardLastPlayed({ recordPlayedAt: '2026/12/25 14:20' }), undefined);

// 6. findMatchingSongIdx for Recent Plays
const songPool = [
  { title: 'ＱＺＫａｇｏ', chartType: 'DX' as const, difficulty: 'Expert' as const, idx: 'idx-exp' },
  { title: 'QZKago', chartType: 'DX' as const, difficulty: 'Master' as const, idx: 'idx-mas' },
  { title: 'QZKago', chartType: 'STD' as const, difficulty: 'Master' as const, idx: 'idx-std' },
  { title: 'Only Expert', chartType: 'DX' as const, difficulty: 'Expert' as const, idx: 'idx-only-exp' },
  { title: 'No Idx Song', chartType: 'DX' as const, difficulty: 'Master' as const, idx: undefined },
];

assert.equal(
  findMatchingSongIdx({ title: 'qzkago', chartType: 'DX', difficulty: 'Master' }, songPool),
  'idx-mas'
);
assert.equal(
  findMatchingSongIdx({ title: 'Only Expert', chartType: 'DX', difficulty: 'Master' }, songPool),
  'idx-only-exp'
);
assert.equal(
  findMatchingSongIdx({ title: 'Only Expert', chartType: 'STD', difficulty: 'Expert' }, songPool),
  undefined
);
assert.equal(
  findMatchingSongIdx({ title: 'No Idx Song', chartType: 'DX', difficulty: 'Master' }, songPool),
  undefined
);

// 7. localBackup preserves sanitized lastPlayedByDifficulty
const backupPayload = JSON.stringify({
  schemaVersion: 2,
  exportedAt: '2027-01-01T00:00:00.000Z',
  app: 'Maiterial Net',
  kind: 'local-backup',
  folders: [],
  aliases: {},
  chartNotes: {},
  sessionTiming: {},
  songPlayCounts: {
    'test song::DX': {
      byDifficulty: { Master: 14, Expert: 5 },
      total: 19,
      lastPlayedAt: '2026/12/25 19:20',
      lastPlayedByDifficulty: {
        Master: '2026/12/25 19:20',
        Expert: '2026/12/10 10:00',
        InvalidDiff: '2026/01/01 00:00',
        __proto__: 'evil',
      },
      updatedAt: '2026-12-25T19:20:00.000Z',
    },
  },
  preferences: {},
});
const parsedBackup = parseLocalBackupText(backupPayload);
assert.deepEqual(parsedBackup.backup.songPlayCounts?.['test song::DX']?.lastPlayedByDifficulty, {
  Master: '2026/12/25 19:20',
  Expert: '2026/12/10 10:00',
});

// 8. formatPlayCountText hides total song playcount consistently with formatPlayCountBadge
assert.equal(formatPlayCountText({ chart: 14, total: 17 }), '14 plays');
assert.equal(formatPlayCountText({ chart: 1, total: 4 }), '1 play');
assert.equal(formatPlayCountText({ chart: 14, total: 14 }), '14 plays');
assert.equal(formatPlayCountText({ chart: 1, total: 1 }), '1 play');
assert.equal(formatPlayCountText({ total: 6 }), '6 plays');
assert.equal(formatPlayCountText({ chart: 0, total: 0 }), null);
assert.equal(
  formatChartMetaLabel({ playCount: { chart: 14, total: 17 }, lastPlayedAt: '2026/12/25 19:20' }),
  '14 plays • Last played 2026/12/25 19:20'
);

// 9. resolveChartPlayStats prevents cross-difficulty lastPlayed leakage while preserving legacy fallback
const noLeakStats = resolveChartPlayStats({
  difficulty: 'Master',
  songDetail: {
    playCountsByDifficulty: { Expert: 5, Master: 14 },
    totalPlayCount: 19,
    lastPlayedByDifficulty: { Expert: '2026/12/25 19:20' },
    lastPlayedAt: '2026/12/25 19:20',
  },
});
assert.deepEqual(noLeakStats.playCount, { chart: 14, total: 19 });
assert.equal(
  noLeakStats.lastPlayedAt,
  undefined,
  'Must not leak Expert lastPlayedAt onto Master when per-difficulty map exists'
);

const legacyFallbackStats = resolveChartPlayStats({
  difficulty: 'Master',
  cached: {
    byDifficulty: { Master: 8 },
    total: 8,
    lastPlayedAt: '2026/12/18 11:30',
  },
});
assert.equal(legacyFallbackStats.lastPlayedAt, '2026/12/18 11:30');

const mergedHistoryStats = resolveChartPlayStats({
  difficulty: 'Master',
  cached: {
    byDifficulty: { Master: 14, Expert: 5 },
    total: 19,
    lastPlayedByDifficulty: { Master: '2026/12/20 12:00', Expert: '2026/12/25 19:20' },
    lastPlayedAt: '2026/12/25 19:20',
  },
  historyLastPlayedAt: '2026/12/26 09:15',
  recordPlayedAt: '2026/12/27 18:45',
});
assert.equal(mergedHistoryStats.lastPlayedAt, '2026/12/27 18:45');

const unplayedStats = resolveChartPlayStats({
  difficulty: 'Master',
  isUnplayed: true,
  cached: {
    byDifficulty: { Expert: 5 },
    total: 5,
    lastPlayedAt: '2026/12/25 19:20',
  },
});
assert.equal(unplayedStats.playCount, null);
assert.equal(unplayedStats.lastPlayedAt, undefined);
assert.equal(unplayedStats.totalPlays, 5);

// 10. buildLatestChartPlayedAtMap uses NFKC normalization and keeps newest timestamp
const latestMap = buildLatestChartPlayedAtMap([
  { title: 'ＱＺＫａｇｏ', chartType: 'DX', difficulty: 'Master', playedAt: '2026/12/20 10:00' },
  { title: 'qzkago', chartType: 'DX', difficulty: 'Master', playedAt: '2026/12/25 19:30' },
  { title: 'QZKago', chartType: 'DX', difficulty: 'Expert', playedAt: '2026/12/26 11:00' },
]);
assert.equal(
  latestMap.get(getChartPlayedAtKey({ title: 'QZKago', chartType: 'DX', difficulty: 'Master' })),
  '2026/12/25 19:30'
);
assert.equal(
  latestMap.get(getChartPlayedAtKey({ title: 'QZKago', chartType: 'DX', difficulty: 'Expert' })),
  '2026/12/26 11:00'
);

// 11. songPlayCountCache NFKC normalization & live vs demo isolation
assert.equal(
  getSongPlayCountKey({ title: 'ＱＺＫａｇｏ', chartType: 'DX' }),
  getSongPlayCountKey({ title: 'qzkago', chartType: 'DX' })
);
replaceAllSongPlayCounts({});
saveSongPlayCount(
  { title: 'Demo Isolated Song', chartType: 'DX' },
  {
    source: 'demo',
    playCountsByDifficulty: { Master: 9 },
    totalPlayCount: 9,
    lastPlayedAt: '2026/12/05 14:20',
    lastPlayedByDifficulty: { Master: '2026/12/05 14:20' },
  }
);
assert.equal(
  getAllSongPlayCounts('live')[getSongPlayCountKey({ title: 'Demo Isolated Song', chartType: 'DX' })],
  undefined,
  'Demo song details must not pollute the live play count store'
);
assert.equal(
  getAllSongPlayCounts('demo')[getSongPlayCountKey({ title: 'Demo Isolated Song', chartType: 'DX' })]?.total,
  9
);
saveSongPlayCount(
  { title: 'Live Song', chartType: 'DX' },
  {
    source: 'live',
    playCountsByDifficulty: { Master: 12 },
    totalPlayCount: 12,
    lastPlayedAt: '2026/12/28 20:00',
    lastPlayedByDifficulty: { Master: '2026/12/28 20:00' },
  }
);
assert.equal(
  getAllSongPlayCounts('live')[getSongPlayCountKey({ title: 'Live Song', chartType: 'DX' })]?.total,
  12
);

// 12. isPlayedDifficultyRow filters out unlocked-but-unplayed 0% charts while keeping real 0% plays
assert.equal(
  isPlayedDifficultyRow({
    achievement: 0,
    rank: 'None',
    fc: '',
    fs: '',
    dxScore: 0,
    playCount: undefined,
    lastPlayedAt: undefined,
  }),
  false,
  'Unlocked 0% chart with no rank, no playCount, and no lastPlayedAt must be excluded'
);
assert.equal(
  isPlayedDifficultyRow({
    achievement: 0,
    rank: 'None',
    fc: '',
    fs: '',
    dxScore: 0,
    playCount: 0,
    lastPlayedAt: '',
  }),
  false
);
assert.equal(
  isPlayedDifficultyRow({
    achievement: 0,
    rank: 'D',
    fc: '',
    fs: 'SYNC',
    dxScore: 0,
    playCount: 1,
    lastPlayedAt: '2026/07/08 21:36',
  }),
  true,
  'Genuine 0.0000% play with playCount > 0 must still be included'
);
assert.equal(
  isPlayedDifficultyRow({
    achievement: 100.7482,
    rank: 'SSS+',
    fc: 'FC',
    fs: '',
    dxScore: 1816,
    playCount: undefined,
    lastPlayedAt: undefined,
  }),
  true,
  'Played chart with score > 0 must be included even before musicDetail finishes loading'
);

console.log('Play Card stats & per-difficulty lastPlayed tests passed!');
