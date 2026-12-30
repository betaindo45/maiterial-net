import assert from 'node:assert/strict';
import type { SongScore } from '../src/types/maimai.js';
import {
  buildLevelTierGrid,
  pickDefaultTierLevel,
  TIER_GRID_LEVELS,
} from '../src/utils/tierGrid.js';

function makeSong(overrides: Partial<SongScore> & { id: string; title: string }): SongScore {
  return {
    id: overrides.id,
    title: overrides.title,
    artist: 'Tester',
    genre: 'maimai',
    difficulty: 'Master',
    chartType: 'DX',
    level: '13+',
    levelValue: 13.7,
    achievement: 100.1,
    rank: 'SSS',
    dxScore: 1800,
    dxScoreMax: 2000,
    dxStars: 3,
    fc: '',
    fs: '',
    rating: 296,
    isNew: false,
    version: 'PRiSM',
    ...overrides,
  };
}

const sampleSongs: SongScore[] = [
  makeSong({
    id: 'a-139',
    title: 'Alpha',
    level: '13+',
    levelValue: 13.9,
    achievement: 100.62,
    rank: 'SSS+',
    fc: 'AP',
    chartType: 'DX',
  }),
  makeSong({
    id: 'b-139',
    title: 'Beta',
    level: '13+?',
    levelValue: 13.9,
    achievement: 100.2,
    rank: 'SSS',
    fc: 'FC+',
    chartType: 'STD',
  }),
  makeSong({
    id: 'c-136',
    title: 'Gamma',
    level: '13+',
    levelValue: 13.6,
    achievement: 99.4,
    rank: 'SS',
    fc: '',
    chartType: 'DX',
  }),
  // Duplicate id as unplayed should lose to the played version
  makeSong({
    id: 'a-139',
    title: 'Alpha',
    level: '13+',
    levelValue: 13.9,
    achievement: 0,
    rank: 'None',
    isUnplayed: true,
  }),
  // Legitimate unplayed chart in 13.9
  makeSong({
    id: 'u-139',
    title: 'Unplayed Zeta',
    level: '13+',
    levelValue: 13.9,
    achievement: 0,
    rank: 'None',
    isUnplayed: true,
    chartType: 'DX',
  }),
  // Utage chart should always be ignored
  makeSong({
    id: 'ut-13',
    title: 'Utage Song',
    level: '13+',
    levelValue: 13.8,
    chartType: 'UTAGE',
    achievement: 100.5,
    rank: 'SSS+',
  }),
  // Different level (14)
  makeSong({
    id: 'lv14-1',
    title: 'Fourteen One',
    level: '14',
    levelValue: 14.2,
    achievement: 99.8,
    rank: 'SS+',
  }),
];

// 1. Default played-only tier grid for 13+
const playedGrid = buildLevelTierGrid(sampleSongs, {
  level: '13+',
  chartType: 'ALL',
  includeUnplayed: false,
});
assert.equal(playedGrid.rows.length, 2, 'Expected 2 constant rows (13.9 and 13.6)');
assert.equal(playedGrid.rows[0].constantLabel, '13.9');
assert.equal(playedGrid.rows[1].constantLabel, '13.6');
assert.deepEqual(
  playedGrid.rows[0].charts.map((c) => c.id),
  ['a-139', 'b-139'],
  'Played charts in same constant row should sort by achievement desc'
);
assert.equal(playedGrid.summary.played, 3);
assert.equal(playedGrid.summary.unplayed, 0);
assert.equal(playedGrid.summary.total, 3);
assert.equal(playedGrid.summary.sssPlus, 1);
assert.equal(playedGrid.summary.sss, 2);
assert.equal(playedGrid.summary.fc, 2);
assert.equal(playedGrid.summary.ap, 1);
assert.ok(Math.abs(playedGrid.summary.avgAchievement - (100.62 + 100.2 + 99.4) / 3) < 1e-6);

// 2. Include unplayed charts and verify played dedupe + sort order
const withUnplayed = buildLevelTierGrid(sampleSongs, {
  level: '13+',
  chartType: 'ALL',
  includeUnplayed: true,
});
assert.equal(withUnplayed.summary.played, 3);
assert.equal(withUnplayed.summary.unplayed, 1);
assert.equal(withUnplayed.summary.total, 4);
assert.deepEqual(
  withUnplayed.rows[0].charts.map((c) => c.id),
  ['a-139', 'b-139', 'u-139'],
  'Unplayed charts must follow played charts and played must win duplicate id'
);

// 3. Chart type filtering (DX vs STD)
const dxOnly = buildLevelTierGrid(sampleSongs, {
  level: '13+',
  chartType: 'DX',
  includeUnplayed: true,
});
assert.equal(dxOnly.summary.total, 3);
assert.ok(dxOnly.rows.every((r) => r.charts.every((c) => c.chartType === 'DX')));

const stdOnly = buildLevelTierGrid(sampleSongs, {
  level: '13+',
  chartType: 'STD',
  includeUnplayed: true,
});
assert.equal(stdOnly.summary.total, 1);
assert.equal(stdOnly.rows[0].charts[0].id, 'b-139');

// 4. Default level picker
assert.equal(
  pickDefaultTierLevel(sampleSongs),
  '13+',
  'Should pick level with most played charts when none reaches 6 (13+ has 3, 14 has 1)'
);
const richSongs: SongScore[] = [
  ...sampleSongs,
  ...Array.from({ length: 6 }, (_, i) =>
    makeSong({ id: `lv14-rich-${i}`, title: `Rich 14 #${i}`, level: '14', levelValue: 14.3 })
  ),
  ...Array.from({ length: 3 }, (_, i) =>
    makeSong({ id: `lv15-few-${i}`, title: `Few 15 #${i}`, level: '15', levelValue: 15.0 })
  ),
];
assert.equal(
  pickDefaultTierLevel(richSongs),
  '14',
  'Should pick highest level with >= 6 plays (14) instead of sparse 15 (3 plays)'
);
assert.equal(
  pickDefaultTierLevel([sampleSongs[sampleSongs.length - 1]]),
  '14',
  'Should fall back to highest played level when only 1 chart exists'
);
assert.equal(
  pickDefaultTierLevel([]),
  '13+',
  'Should fall back to 13+ when song list is empty'
);

assert.equal(TIER_GRID_LEVELS[0], '15');
assert.equal(TIER_GRID_LEVELS[TIER_GRID_LEVELS.length - 1], '1');

console.log('Phase 2 Tier Grid unit tests passed!');
