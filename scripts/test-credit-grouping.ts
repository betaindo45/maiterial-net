import assert from 'node:assert/strict';
import type { PlayRecord } from '../src/types/maimai';
import type { ArchivedPlayEntry } from '../src/utils/playlogArchive';
import {
  findCreditForRecord,
  groupArchivedEntriesByCredit,
  groupRecordsByCredit,
} from '../src/utils/creditGrouping';

function makeRec(overrides: Partial<PlayRecord> & { id: string; title: string; trackNumber: number; playedAt: string }): PlayRecord {
  return {
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '13+',
    levelValue: 13.8,
    achievement: 100.5,
    isNewRecord: false,
    rank: 'SSS+',
    fc: 'FC',
    fs: '',
    dxScore: 2100,
    dxScoreMax: 2400,
    dxStars: 2,
    rating: 309,
    ...overrides,
  };
}

// 1. Standard newest-first SEGA playlog with two credits on the same day:
//    Credit #2 (newest, 4-track 2P set): 14:40 Track 4 -> 14:36 Track 3 -> 14:33 Track 2 -> 14:30 Track 1
//    Credit #1 (earlier, 3-track 1P set): 14:15 Track 3 -> 14:11 Track 2 -> 14:08 Track 1
const sameDayRecords: PlayRecord[] = [
  makeRec({ id: 'c2-t4', title: 'Song D', trackNumber: 4, playedAt: '2027/01/02 14:40', achievement: 100.75, isNewRecord: true, ratingDelta: 8 }),
  makeRec({ id: 'c2-t3', title: 'Song C', trackNumber: 3, playedAt: '2027/01/02 14:36', achievement: 100.25, rank: 'SSS', fc: '' }),
  makeRec({ id: 'c2-t2', title: 'Song B', trackNumber: 2, playedAt: '2027/01/02 14:33', achievement: 99.8, rank: 'SS+', fc: '' }),
  makeRec({ id: 'c2-t1', title: 'Song A', trackNumber: 1, playedAt: '2027/01/02 14:30', achievement: 100.6, isNewRecord: true, fc: 'AP', ratingDelta: 5 }),
  makeRec({ id: 'c1-t3', title: 'Warmup 3', trackNumber: 3, playedAt: '2027/01/02 14:15', achievement: 100.1, rank: 'SSS', fc: 'FC+' }),
  makeRec({ id: 'c1-t2', title: 'Warmup 2', trackNumber: 2, playedAt: '2027/01/02 14:11', achievement: 100.0, rank: 'SSS', fc: '' }),
  makeRec({ id: 'c1-t1', title: 'Warmup 1', trackNumber: 1, playedAt: '2027/01/02 14:08', achievement: 99.5, rank: 'SS+', fc: '' }),
];

const credits = groupRecordsByCredit(sameDayRecords);
assert.equal(credits.length, 2);

// Returned newest credit first, numbered chronologically within the day
assert.equal(credits[0].creditIndexInDay, 2);
assert.equal(credits[0].trackCount, 4);
assert.equal(credits[0].timeRangeLabel, '14:30 - 14:40');
assert.deepEqual(
  credits[0].tracks.map((t) => `${t.trackNumber}:${t.id}`),
  ['1:c2-t1', '2:c2-t2', '3:c2-t3', '4:c2-t4']
);
assert.equal(credits[0].newRecordCount, 2);
assert.equal(credits[0].totalRatingDelta, 13);
assert.equal(credits[0].sssCount, 3);
assert.equal(credits[0].sssPlusCount, 2);
assert.equal(credits[0].fcCount, 2);
assert.equal(credits[0].apCount, 1);

assert.equal(credits[1].creditIndexInDay, 1);
assert.equal(credits[1].trackCount, 3);
assert.equal(credits[1].timeRangeLabel, '14:08 - 14:15');
assert.deepEqual(
  credits[1].tracks.map((t) => `${t.trackNumber}:${t.id}`),
  ['1:c1-t1', '2:c1-t2', '3:c1-t3']
);

// 2. Freedom Mode 6-track credit stays intact in a single credit
const freedomRecords: PlayRecord[] = [6, 5, 4, 3, 2, 1].map((n) =>
  makeRec({
    id: `fm-${n}`,
    title: `Freedom ${n}`,
    trackNumber: n,
    playedAt: `2027/01/02 16:${String(n * 2).padStart(2, '0')}`,
  })
);
const freedomCredits = groupRecordsByCredit(freedomRecords);
assert.equal(freedomCredits.length, 1);
assert.equal(freedomCredits[0].trackCount, 6);
assert.deepEqual(
  freedomCredits[0].tracks.map((t) => t.trackNumber),
  [1, 2, 3, 4, 5, 6]
);

// 3. Large time gap (>25 min) splits credits even if track numbers happen to climb (e.g. partial history)
const gapRecords: PlayRecord[] = [
  makeRec({ id: 'late-t2', title: 'Later Song', trackNumber: 2, playedAt: '2027/01/02 18:05' }),
  makeRec({ id: 'early-t1', title: 'Early Song', trackNumber: 1, playedAt: '2027/01/02 17:10' }),
];
const gapCredits = groupRecordsByCredit(gapRecords);
assert.equal(gapCredits.length, 2);
assert.equal(gapCredits[0].tracks[0].id, 'late-t2');
assert.equal(gapCredits[1].tracks[0].id, 'early-t1');

// 4. Partial credit at bottom of 50-play log (Track 2 & Track 3 without Track 1) groups together
const partialRecords: PlayRecord[] = [
  makeRec({ id: 'p-t3', title: 'Partial 3', trackNumber: 3, playedAt: '2027/01/01 11:10' }),
  makeRec({ id: 'p-t2', title: 'Partial 2', trackNumber: 2, playedAt: '2027/01/01 11:06' }),
];
const partialCredits = groupRecordsByCredit(partialRecords);
assert.equal(partialCredits.length, 1);
assert.deepEqual(
  partialCredits[0].tracks.map((t) => t.trackNumber),
  [2, 3]
);

// 5. Same-minute plays preserve exact track order
const sameMinuteRecords: PlayRecord[] = [
  makeRec({ id: 'sm-2', title: 'Fast 2', trackNumber: 2, playedAt: '2027/01/02 19:00' }),
  makeRec({ id: 'sm-1', title: 'Fast 1', trackNumber: 1, playedAt: '2027/01/02 19:00' }),
];
const sameMinCredits = groupRecordsByCredit(sameMinuteRecords);
assert.equal(sameMinCredits.length, 1);
assert.deepEqual(sameMinCredits[0].tracks.map((t) => t.id), ['sm-1', 'sm-2']);
assert.equal(sameMinCredits[0].timeRangeLabel, '19:00');

// 6. Archived entries WITHOUT trackNumber fall back to 15-minute window and get sequential track numbers
const legacyArchived: ArchivedPlayEntry[] = [
  {
    key: '2026-12-20 15:10::song-b',
    playedAt: '2026/12/20 15:10',
    dateKey: '2026-12-20',
    timestampMs: new Date(2026, 11, 20, 15, 10).getTime(),
    title: 'Legacy B',
    difficulty: 'Master',
    chartType: 'DX',
    level: '13',
    levelValue: 13.2,
    achievement: 100.4,
    rank: 'SSS',
    dxScore: 1900,
    dxScoreMax: 2200,
    dxStars: 1,
    fc: '',
    fs: '',
    rating: 285,
  },
  {
    key: '2026-12-20 15:06::song-a',
    playedAt: '2026/12/20 15:06',
    dateKey: '2026-12-20',
    timestampMs: new Date(2026, 11, 20, 15, 6).getTime(),
    title: 'Legacy A',
    difficulty: 'Expert',
    chartType: 'DX',
    level: '12',
    levelValue: 12.1,
    achievement: 100.6,
    rank: 'SSS+',
    dxScore: 1700,
    dxScoreMax: 1800,
    dxStars: 3,
    fc: 'FC',
    fs: '',
    rating: 272,
  },
  {
    key: '2026-12-20 13:00::earlier',
    playedAt: '2026/12/20 13:00',
    dateKey: '2026-12-20',
    timestampMs: new Date(2026, 11, 20, 13, 0).getTime(),
    title: 'Earlier Credit',
    difficulty: 'Master',
    chartType: 'STD',
    level: '14',
    levelValue: 14.1,
    achievement: 99.1,
    rank: 'SS',
    dxScore: 2100,
    dxScoreMax: 2600,
    dxStars: 0,
    fc: '',
    fs: '',
    rating: 294,
  },
];
const archCredits = groupArchivedEntriesByCredit(legacyArchived);
assert.equal(archCredits.length, 2);
assert.equal(archCredits[0].creditIndexInDay, 2);
assert.equal(archCredits[0].trackCount, 2);
assert.deepEqual(
  archCredits[0].tracks.map((t) => `${t.trackNumber}:${t.title}`),
  ['1:Legacy A', '2:Legacy B']
);
assert.equal(archCredits[1].creditIndexInDay, 1);
assert.equal(archCredits[1].trackCount, 1);

// 7. findCreditForRecord matches by ID and also by record signature (cross live/archive)
const foundById = findCreditForRecord(credits, sameDayRecords[1]);
assert.equal(foundById?.id, credits[0].id);
assert.equal(foundById?.trackCount, 4);

const cloneFromArchive = makeRec({
  id: 'arch-different-id',
  title: 'Song C',
  trackNumber: 3,
  playedAt: '2027/01/02 14:36',
  achievement: 100.25,
});
const foundBySig = findCreditForRecord(credits, cloneFromArchive);
assert.equal(foundBySig?.id, credits[0].id);

console.log('All credit grouping assertions passed!');
