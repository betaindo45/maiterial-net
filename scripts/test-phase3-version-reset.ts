import assert from 'node:assert/strict';
import type { RatingBreakdown, SongScore } from '../src/types/maimai.js';
import {
  computeResetRecoveryProjection,
  simulateVersionReset,
} from '../src/utils/ratingTools.js';
import { buildDemoAllSongs, buildDemoRatingBreakdown } from '../server/demoData.js';

function makeSong(id: string, title: string, rating: number, isNew: boolean, extra?: Partial<SongScore>): SongScore {
  return {
    id,
    title,
    artist: 'Tester',
    genre: 'maimai',
    difficulty: 'Master',
    chartType: 'DX',
    level: '14',
    levelValue: 14.0,
    achievement: 100.5,
    rank: 'SSS+',
    dxScore: 2000,
    dxScoreMax: 2200,
    dxStars: 3,
    fc: '',
    fs: '',
    rating,
    isNew,
    version: isNew ? 'CiRCLE PLUS' : 'PRiSM',
    ...extra,
  };
}

// 1. Deterministic synthetic dataset: 35 Old charts rated 266..300 (avg 283) + 15 New charts:
//    5 strong New charts (310, 308, 305, 302, 290) and 10 weaker New charts (250..259).
const oldSongs: SongScore[] = Array.from({ length: 35 }, (_, i) =>
  makeSong(`old-${i}`, `Old Song ${i + 1}`, 300 - i, false)
);
const newSongs: SongScore[] = [
  makeSong('new-1', 'New Ace 1', 310, true),
  makeSong('new-2', 'New Ace 2', 308, true),
  makeSong('new-3', 'New Ace 3', 305, true),
  makeSong('new-4', 'New Ace 4', 302, true),
  makeSong('new-5', 'New Solid 5', 290, true),
  ...Array.from({ length: 10 }, (_, i) =>
    makeSong(`new-low-${i}`, `New Low ${i + 1}`, 259 - i, true)
  ),
];

const oldTotal = oldSongs.reduce((s, c) => s + c.rating, 0);
const newTotal = newSongs.reduce((s, c) => s + c.rating, 0);
const syntheticRating: RatingBreakdown = {
  totalRating: oldTotal + newTotal,
  newTotal,
  oldTotal,
  newAvg: Math.round(newTotal / 15),
  oldAvg: Math.round(oldTotal / 35),
  newFloor: newSongs[newSongs.length - 1].rating,
  oldFloor: oldSongs[oldSongs.length - 1].rating,
  newSongs,
  oldSongs,
};

// Include an Utage chart and an unplayed chart in allSongs to ensure both are ignored
const extraPool: SongScore[] = [
  makeSong('utage-x', 'Utage Outlier', 400, false, { chartType: 'UTAGE' }),
  makeSong('unplayed-x', 'Unplayed Outlier', 399, false, { isUnplayed: true }),
];

const preview = simulateVersionReset(syntheticRating, [...oldSongs, ...newSongs, ...extraPool]);

assert.equal(preview.rotatedOldSongs.length, 35, 'Rotated Old B35 must keep 35 charts');
assert.equal(preview.promotedFromB15.length, 5, 'Exactly 5 B15 charts should enter Old B35');
assert.equal(preview.droppedFromB35.length, 5, 'Exactly 5 lowest Old B35 charts should drop out');
assert.equal(preview.leftOutFromB15Count, 10, 'Remaining 10 B15 charts miss the new B35 floor');

// Verify promoted ranks (#1, #2, #3, #4, and #15 since old 300..291 are 10 songs -> 4+10 = 14 above 290)
assert.deepEqual(
  preview.promotedFromB15.map((p) => ({ id: p.song.id, rank: p.rank })),
  [
    { id: 'new-1', rank: 1 },
    { id: 'new-2', rank: 2 },
    { id: 'new-3', rank: 3 },
    { id: 'new-4', rank: 4 },
    { id: 'new-5', rank: 15 },
  ]
);

// Dropped charts should be old-30..old-34 (ratings 270, 269, 268, 267, 266)
assert.deepEqual(
  preview.droppedFromB35.map((d) => d.rating),
  [270, 269, 268, 267, 266]
);

// Verify exact B35 gain: (310+308+305+302+290) - (270+269+268+267+266) = 1515 - 1340 = +175
assert.equal(preview.b35Delta, 175);
assert.equal(preview.rotatedOldTotal, oldTotal + 175);
assert.equal(preview.rotatedOldFloor, 271);
assert.equal(preview.immediateTotal, oldTotal + 175);
assert.equal(preview.immediateDelta, 175 - newTotal);
assert.equal(preview.neededNewB15Total, newTotal - 175);
assert.equal(preview.neededNewB15PerChart, Math.ceil((newTotal - 175) / 15));

// 2. Recovery projections
const day1 = computeResetRecoveryProjection(preview, 0, 15);
assert.equal(day1.projectedTotal, preview.immediateTotal);
assert.equal(day1.deltaFromCurrent, preview.immediateDelta);

const breakEven = computeResetRecoveryProjection(preview, preview.neededNewB15PerChart, 15);
assert.ok(
  breakEven.projectedTotal >= preview.currentTotal,
  'Break-even average across 15 slots must reach or exceed current total'
);

const clamped = computeResetRecoveryProjection(preview, -50, 99);
assert.equal(clamped.avgNewChartRating, 0);
assert.equal(clamped.filledSlots, 15);

// 3. Realistic demo dataset sanity check
const demoSongs = buildDemoAllSongs();
const demoRating = buildDemoRatingBreakdown();
const demoPreview = simulateVersionReset(demoRating, demoSongs);
assert.equal(demoPreview.rotatedOldSongs.length, 35);
assert.ok(demoPreview.b35Delta >= 0, 'Rotated Old B35 should never decrease on full demo pool');
assert.ok(demoPreview.promotedFromB15.length > 0, 'Demo player should have promoted B15 charts');
assert.ok(demoPreview.immediateDelta < 0, 'Day 1 post-reset total should drop below current B50');

console.log('Phase 3 Version Reset Preview unit tests passed!');
