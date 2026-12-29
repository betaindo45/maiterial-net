import assert from 'node:assert/strict';
import { parsePlaylogDetail } from '../server/parser.js';
import {
  analyzeTimingOffset,
  computeFastLateStats,
  type CachedPlayTiming,
} from '../src/utils/sessionTimingCache.js';
import type { PlayRecord } from '../src/types/maimai.js';

// 1. Live SEGA NET playlogDetail HTML formats for .playlog_fl_block
const segaIconHtml = `
  <div class="playlog_fl_block m_5 f_r f_12">
    <div class="w_96 f_l t_r">
      <img src="https://maimaidx-eng.com/maimai-mobile/img/playlog/fast.png" class="h_14 m_r_5 f_l">
      <div class="p_t_5">12</div>
    </div>
    <div class="w_96 f_l t_r">
      <img src="https://maimaidx-eng.com/maimai-mobile/img/playlog/late.png" class="h_14 m_r_5 f_l">
      <div class="p_t_5">23</div>
    </div>
  </div>
`;
const parsedIcon = parsePlaylogDetail(segaIconHtml);
assert.equal(parsedIcon.fastCount, 12);
assert.equal(parsedIcon.lateCount, 23);

const siblingIconHtml = `
  <div class="playlog_fl_block">
    <img src="/maimai-mobile/img/playlog/fast.png"><span>7</span>
    <img src="/maimai-mobile/img/playlog/late.png"><span>19</span>
  </div>
`;
const parsedSibling = parsePlaylogDetail(siblingIconHtml);
assert.equal(parsedSibling.fastCount, 7);
assert.equal(parsedSibling.lateCount, 19);

const textLabelHtml = `<div class="playlog_fl_block">FAST 14 LATE 9</div>`;
const parsedText = parsePlaylogDetail(textLabelHtml);
assert.equal(parsedText.fastCount, 14);
assert.equal(parsedText.lateCount, 9);

const zeroApHtml = `
  <div class="playlog_fl_block">
    <div class="w_96"><img src="/maimai-mobile/img/playlog/fast.png"><div class="p_t_5">0</div></div>
    <div class="w_96"><img src="/maimai-mobile/img/playlog/late.png"><div class="p_t_5">0</div></div>
  </div>
`;
const parsedZero = parsePlaylogDetail(zeroApHtml);
assert.equal(parsedZero.fastCount, 0);
assert.equal(parsedZero.lateCount, 0);

const renamedOuterHtml = `
  <div class="result_timing_wrap">
    <div><img src="https://maimaidx-eng.com/maimai-mobile/img/playlog/fast.png"><div>31</div></div>
    <div><img src="https://maimaidx-eng.com/maimai-mobile/img/playlog/late.png"><div>15</div></div>
  </div>
`;
const parsedRenamed = parsePlaylogDetail(renamedOuterHtml);
assert.equal(parsedRenamed.fastCount, 31);
assert.equal(parsedRenamed.lateCount, 15);

// 2. Fast / Late ratio formatting
const fastLean = computeFastLateStats(18, 12);
assert.equal(Math.round(fastLean.fastPct), 60);
assert.equal(fastLean.ratioText, '1.5:1');
assert.equal(fastLean.summaryLabel, '1.5:1 Fast');
assert.equal(fastLean.compactCardLabel, 'F:18 / L:12 (60% F)');

const lateLean = computeFastLateStats(10, 25);
assert.equal(Math.round(lateLean.latePct), 71);
assert.equal(lateLean.ratioText, '1:2.5');
assert.equal(lateLean.summaryLabel, '1:2.5 Late');
assert.equal(lateLean.compactCardLabel, 'F:10 / L:25 (71% L)');

const balanced = computeFastLateStats(15, 16);
assert.equal(balanced.lean, 'balanced');
assert.equal(balanced.summaryLabel, '1:1.1 Balanced');

const zeroStats = computeFastLateStats(0, 0);
assert.equal(zeroStats.summaryLabel, 'Perfect (0 / 0)');
assert.equal(zeroStats.compactCardLabel, 'F:0 / L:0');

assert.equal(computeFastLateStats(12, 0).summaryLabel, 'All Fast');
assert.equal(computeFastLateStats(0, 9).summaryLabel, 'All Late');

// 3. Offset analyzer (maimai DX Judge Timing B: LATE -> +, FAST -> -)
function makeRec(
  id: string,
  achievement: number,
  fastCount?: number,
  lateCount?: number
): PlayRecord {
  return {
    id,
    idx: id,
    trackNumber: 1,
    playedAt: '2026/12/29 19:00',
    title: `Song ${id}`,
    difficulty: 'Master',
    diffIndex: 3,
    chartType: 'DX',
    level: '13+',
    levelValue: 13.7,
    achievement,
    isNewRecord: false,
    rank: 'SSS',
    fc: '',
    fs: '',
    dxScore: 2000,
    dxScoreMax: 2200,
    dxStars: 2,
    rating: 295,
    fastCount,
    lateCount,
  };
}

const emptyTimings: Record<string, CachedPlayTiming> = {};

// Heavy LATE -> positive (+0.3)
const lateRecs = [
  makeRec('1', 100.2, 4, 16),
  makeRec('2', 100.1, 3, 14),
  makeRec('3', 99.8, 3, 15),
  makeRec('4', 100.3, 2, 13),
];
const lateRes = analyzeTimingOffset(lateRecs, emptyTimings);
assert.equal(lateRes.delta, 0.3, 'Heavy LATE skew must recommend positive Timing B (+0.3)');
assert.equal(lateRes.deltaLabel, '+0.3');
assert.equal(lateRes.confidence, 'high');

// Moderate FAST -> negative (-0.2)
const fastRecs = [
  makeRec('1', 100.1, 14, 6),
  makeRec('2', 99.9, 13, 6),
  makeRec('3', 100.2, 13, 6),
  makeRec('4', 100.0, 12, 6),
];
const fastRes = analyzeTimingOffset(fastRecs, emptyTimings);
assert.equal(fastRes.delta, -0.2, 'Moderate FAST skew (~68%) must recommend -0.2');
assert.equal(fastRes.deltaLabel, '-0.2');

// Balanced -> 0.0
const balRecs = [
  makeRec('1', 100.3, 10, 11),
  makeRec('2', 100.4, 12, 11),
  makeRec('3', 100.2, 11, 12),
];
const balRes = analyzeTimingOffset(balRecs, emptyTimings);
assert.equal(balRes.delta, 0);
assert.equal(balRes.headline, 'Balanced (0.0)');

// Excludes < 97% sightreads by default
const withSightread = [
  makeRec('1', 100.2, 10, 10),
  makeRec('2', 100.1, 10, 10),
  makeRec('3', 94.5, 0, 80), // sightread
];
const filteredRes = analyzeTimingOffset(withSightread, emptyTimings, { excludeLowAccuracy: true });
assert.equal(filteredRes.excludedCount, 1);
assert.equal(filteredRes.delta, 0);
const unfilteredRes = analyzeTimingOffset(withSightread, emptyTimings, { excludeLowAccuracy: false });
assert.equal(unfilteredRes.excludedCount, 0);
assert.equal(unfilteredRes.delta, 0.3);

// Low confidence on single small play
const tinyRes = analyzeTimingOffset([makeRec('1', 100.5, 5, 1)], emptyTimings);
assert.equal(tinyRes.confidence, 'low');

// Mixed chart direction consistency warning
const mixedRecs = [
  makeRec('1', 100.1, 20, 4),
  makeRec('2', 100.1, 18, 5),
  makeRec('3', 100.1, 4, 22),
  makeRec('4', 100.1, 5, 20),
];
const mixedRes = analyzeTimingOffset(mixedRecs, emptyTimings);
assert.equal(mixedRes.mixedConsistency, true);

console.log('All playlog timing parser, Fast/Late ratio & offset analyzer assertions passed!');
