import assert from 'node:assert/strict';
import type { PlayRecord, RatingBreakdown, SongScore } from '../src/types/maimai.js';
import type { CachedSongPlayCount } from '../src/utils/songPlayCountCache.js';
import {
  getAllSongPlayCounts,
  getSongPlayCountKey,
  replaceAllSongPlayCounts,
  saveSongPlayCount,
} from '../src/utils/songPlayCountCache.js';
import {
  buildSongDetailSyncTargets,
  buildTimingSyncTargets,
  DEFAULT_FULL_SYNC_PREFS,
  estimateSyncDurationSec,
  FULL_SYNC_SECTIONS,
} from '../src/utils/accountSync.js';

function makeSong(overrides: Partial<SongScore> & { title: string }): SongScore {
  return {
    id: overrides.id || `${overrides.title}-${overrides.difficulty || 'Master'}`,
    title: overrides.title,
    genre: 'maimai',
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '14',
    levelValue: 14.2,
    achievement: 100.3,
    rank: 'SSS',
    fc: '',
    fs: '',
    dxScore: 2000,
    dxScoreMax: 2200,
    dxStars: 3,
    rating: 306,
    idx: overrides.idx ?? `idx-${overrides.title}`,
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PlayRecord> & { title: string; playedAt: string }): PlayRecord {
  return {
    id: overrides.id || `rec-${overrides.title}-${overrides.playedAt}`,
    idx: overrides.idx ?? `ridx-${overrides.title}`,
    trackNumber: 1,
    playedAt: overrides.playedAt,
    title: overrides.title,
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '14',
    levelValue: 14.2,
    achievement: 100.3,
    rank: 'SSS',
    fc: '',
    fs: '',
    dxScore: 2000,
    dxScoreMax: 2200,
    dxStars: 3,
    rating: 306,
    isNewRecord: false,
    ...overrides,
  };
}

// 1. All 11 sections exist in the plan
assert.equal(FULL_SYNC_SECTIONS.length, 11);
assert.equal(DEFAULT_FULL_SYNC_PREFS.includeTiming, true);
assert.equal(DEFAULT_FULL_SYNC_PREFS.playCountsScope, 'b50_recent');
assert.equal(DEFAULT_FULL_SYNC_PREFS.forceRefreshCached, false);

// 2. buildTimingSyncTargets skips cached records and records that already have inline fast/late unless forceRefresh
const recA = makeRecord({ title: 'Song A', playedAt: '2026/12/25 14:00', idx: 'r1' });
const recB = makeRecord({ title: 'Song B', playedAt: '2026/12/25 14:05', idx: 'r2' });
const recInline = makeRecord({
  title: 'Song C',
  playedAt: '2026/12/25 14:10',
  idx: 'r3',
  fastCount: 10,
  lateCount: 8,
});
const recNoIdx = makeRecord({ title: 'Song D', playedAt: '2026/12/25 14:15', idx: '' });

const timingCache = {
  '2026/12/25 14:00::Song A::Master::100.3000': {
    fastCount: 12,
    lateCount: 5,
    updatedAt: '2026-12-25T14:01:00.000Z',
  },
};

const incTiming = buildTimingSyncTargets([recA, recB, recInline, recNoIdx], timingCache, false);
assert.deepEqual(
  incTiming.map((r) => r.idx),
  ['r2'],
  'Incremental timing sync should skip cached, inline-timed, and missing-idx records'
);

const forcedTiming = buildTimingSyncTargets([recA, recB, recInline, recNoIdx], timingCache, true);
assert.deepEqual(
  forcedTiming.map((r) => r.idx),
  ['r1', 'r2', 'r3'],
  'Force refresh timing sync should include cached and inline records with valid idx'
);

// 3. buildSongDetailSyncTargets deduplicates by (title, chartType), prioritizes Recent -> B50 -> Library,
//    always refreshes Recent songs, skips fully cached non-recent songs, and re-fetches legacy cache entries without lastPlayedByDifficulty
const sRecentMas = makeSong({ title: 'Recent Hit', difficulty: 'Master', idx: 'idx-recent-m' });
const sRecentExp = makeSong({ title: 'Recent Hit', difficulty: 'Expert', idx: 'idx-recent-e' });
const sB50CachedFull = makeSong({ title: 'B50 Cached', difficulty: 'Master', idx: 'idx-b50-cached' });
const sB50LegacyCache = makeSong({ title: 'B50 Legacy', difficulty: 'Master', idx: 'idx-b50-legacy' });
const sB50Uncached = makeSong({ title: 'B50 Fresh', difficulty: 'Master', idx: 'idx-b50-fresh' });
const sLibOnly = makeSong({ title: 'Library Only', difficulty: 'Master', idx: 'idx-lib-only' });
const sUnplayed = makeSong({ title: 'Unplayed Song', difficulty: 'Master', isUnplayed: true, idx: 'idx-unplayed' });

const rating: RatingBreakdown = {
  totalRating: 15000,
  newTotal: 4500,
  oldTotal: 10500,
  newSongs: [sB50CachedFull, sB50LegacyCache],
  oldSongs: [sB50Uncached],
};

const allSongs = [
  sLibOnly,
  sB50Uncached,
  sB50LegacyCache,
  sB50CachedFull,
  sRecentExp,
  sRecentMas,
  sUnplayed,
];

const recentRec = makeRecord({ title: 'Ｒｅｃｅｎｔ Hit', playedAt: '2026/12/28 19:00', idx: 'r-recent' });

const playCountCache: Record<string, CachedSongPlayCount> = {
  [getSongPlayCountKey(sRecentMas)]: {
    byDifficulty: { Master: 5 },
    lastPlayedByDifficulty: { Master: '2026/12/20 12:00' },
    total: 5,
    lastPlayedAt: '2026/12/20 12:00',
    updatedAt: '2026-12-20T12:00:00.000Z',
  },
  [getSongPlayCountKey(sB50CachedFull)]: {
    byDifficulty: { Master: 12 },
    lastPlayedByDifficulty: { Master: '2026/12/22 15:00' },
    total: 12,
    lastPlayedAt: '2026/12/22 15:00',
    updatedAt: '2026-12-22T15:00:00.000Z',
  },
  [getSongPlayCountKey(sB50LegacyCache)]: {
    byDifficulty: { Master: 8 },
    total: 8,
    lastPlayedAt: '2026/12/15 10:00',
    updatedAt: '2026-12-15T10:00:00.000Z',
  },
};

const b50Targets = buildSongDetailSyncTargets({
  scope: 'b50_recent',
  songs: allSongs,
  rating,
  records: [recentRec],
  playCountCache,
  forceRefresh: false,
});
assert.deepEqual(
  b50Targets.map((t) => t.title),
  ['Recent Hit', 'B50 Legacy', 'B50 Fresh'],
  'B50+Recent should prioritize Recent (always refreshed), re-fetch legacy cache missing lastPlayedByDifficulty, include uncached B50, skip fully cached B50 and library-only songs'
);

const allTargets = buildSongDetailSyncTargets({
  scope: 'all',
  songs: allSongs,
  rating,
  records: [recentRec],
  playCountCache,
  forceRefresh: false,
});
assert.deepEqual(
  allTargets.map((t) => t.title),
  ['Recent Hit', 'B50 Legacy', 'B50 Fresh', 'Library Only'],
  'Full library should order Recent -> B50 -> Library, deduplicate Expert+Master of Recent Hit, and exclude unplayed songs'
);

const forcedAllTargets = buildSongDetailSyncTargets({
  scope: 'all',
  songs: allSongs,
  rating,
  records: [recentRec],
  playCountCache,
  forceRefresh: true,
});
assert.deepEqual(
  forcedAllTargets.map((t) => t.title),
  ['Recent Hit', 'B50 Cached', 'B50 Legacy', 'B50 Fresh', 'Library Only'],
  'Force refresh should include already-cached songs'
);

const offTargets = buildSongDetailSyncTargets({
  scope: 'off',
  songs: allSongs,
  rating,
  records: [recentRec],
  playCountCache,
  forceRefresh: true,
});
assert.equal(offTargets.length, 0);

// 4. ETA calculation
const liveEta = estimateSyncDurationSec({
  pendingSections: 11,
  timingTargets: 20,
  songTargets: 40,
  isDemo: false,
});
const demoEta = estimateSyncDurationSec({
  pendingSections: 11,
  timingTargets: 20,
  songTargets: 40,
  isDemo: true,
});
assert.ok(liveEta >= 30 && liveEta <= 120, `Unexpected live ETA: ${liveEta}`);
assert.ok(demoEta <= 5, `Demo ETA should be short: ${demoEta}`);

// 5. Raised songPlayCountCache capacity (> 600 songs do not evict earlier entries)
replaceAllSongPlayCounts({});
for (let i = 0; i < 750; i++) {
  saveSongPlayCount(
    { title: `Capacity Song ${i}`, chartType: 'DX' },
    {
      source: 'live',
      playCountsByDifficulty: { Master: 1 },
      totalPlayCount: 1,
      lastPlayedAt: '2026/12/25 10:00',
      lastPlayedByDifficulty: { Master: '2026/12/25 10:00' },
    }
  );
}
assert.equal(Object.keys(getAllSongPlayCounts('live')).length, 750);

console.log('Full Account Sync planner & cache capacity tests passed!');
