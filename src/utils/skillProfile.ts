import type { SongScore } from '../types/maimai.js';
import { levelToBucketIndex, TRADITIONAL_LEVELS } from './levelFilter.js';

export interface MasteryBucketRow {
  key: string;
  label: string;
  sortOrder: number;
  count: number;
  avgAchievement: number;
  avgRating: number;
  sssCount: number;
  sssPlusCount: number;
  fcCount: number;
  apCount: number;
  sssRate: number;
  sssPlusRate: number;
}

export interface StyleBandRow {
  label: string;
  count: number;
  avgAchievement: number;
  sssPlusRate: number;
}

export interface SkillProfileSummary {
  totalPlayed: number;
  levelRows: MasteryBucketRow[];
  constantRows: MasteryBucketRow[];
  chartTypeRows: StyleBandRow[];
  bpmBands: StyleBandRow[];
}

function finalizeBucket(
  key: string,
  label: string,
  sortOrder: number,
  list: SongScore[]
): MasteryBucketRow {
  const count = list.length;
  let achSum = 0;
  let rtSum = 0;
  let sssCount = 0;
  let sssPlusCount = 0;
  let fcCount = 0;
  let apCount = 0;

  for (const s of list) {
    achSum += s.achievement;
    rtSum += s.rating;
    if (s.achievement >= 100.0) sssCount += 1;
    if (s.achievement >= 100.5) sssPlusCount += 1;
    if (s.fc) fcCount += 1;
    if (s.fc === 'AP' || s.fc === 'AP+') apCount += 1;
  }

  return {
    key,
    label,
    sortOrder,
    count,
    avgAchievement: count > 0 ? achSum / count : 0,
    avgRating: count > 0 ? Math.round(rtSum / count) : 0,
    sssCount,
    sssPlusCount,
    fcCount,
    apCount,
    sssRate: count > 0 ? (sssCount / count) * 100 : 0,
    sssPlusRate: count > 0 ? (sssPlusCount / count) * 100 : 0,
  };
}

function summarizeStyle(label: string, list: SongScore[]): StyleBandRow {
  const count = list.length;
  const achSum = list.reduce((a, s) => a + s.achievement, 0);
  const sssPlus = list.filter((s) => s.achievement >= 100.5).length;
  return {
    label,
    count,
    avgAchievement: count > 0 ? achSum / count : 0,
    sssPlusRate: count > 0 ? (sssPlus / count) * 100 : 0,
  };
}

export function buildSkillProfile(
  songs: SongScore[],
  options: { minLevelBucket?: string; includeLowLevels?: boolean } = {}
): SkillProfileSummary {
  const playable = songs.filter(
    (s) => !s.isUnplayed && s.chartType !== 'UTAGE' && s.achievement > 0
  );

  const levelMap = new Map<number, SongScore[]>();
  const constMap = new Map<number, SongScore[]>();

  const minIdx = options.includeLowLevels
    ? 0
    : Math.max(0, TRADITIONAL_LEVELS.indexOf((options.minLevelBucket || '11') as (typeof TRADITIONAL_LEVELS)[number]));

  for (const s of playable) {
    const lvIdx = levelToBucketIndex(s.level, s.levelValue);
    if (lvIdx >= minIdx) {
      const arr = levelMap.get(lvIdx);
      if (arr) arr.push(s);
      else levelMap.set(lvIdx, [s]);
    }

    const cc = Math.round(s.levelValue * 10) / 10;
    const minCc = options.includeLowLevels ? 1.0 : 11.0;
    if (Number.isFinite(cc) && cc >= minCc) {
      const arr = constMap.get(cc);
      if (arr) arr.push(s);
      else constMap.set(cc, [s]);
    }
  }

  const levelRows = Array.from(levelMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([idx, list]) => finalizeBucket(`lv-${idx}`, `Lv ${TRADITIONAL_LEVELS[idx]}`, idx, list));

  const constantRows = Array.from(constMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([cc, list]) => finalizeBucket(`cc-${cc.toFixed(1)}`, cc.toFixed(1), cc, list));

  const dxSongs = playable.filter((s) => s.chartType === 'DX');
  const stdSongs = playable.filter((s) => s.chartType === 'STD');
  const chartTypeRows = [
    ...(dxSongs.length > 0 ? [summarizeStyle('DX Charts', dxSongs)] : []),
    ...(stdSongs.length > 0 ? [summarizeStyle('Standard Charts', stdSongs)] : []),
  ];

  const withBpm = playable.filter((s) => typeof s.bpm === 'number' && s.bpm > 0);
  const bpmDefs: Array<{ label: string; min: number; max: number }> = [
    { label: 'Slow (< 140 BPM)', min: 0, max: 139.99 },
    { label: 'Mid (140–179 BPM)', min: 140, max: 179.99 },
    { label: 'Fast (180–219 BPM)', min: 180, max: 219.99 },
    { label: 'Speed (220+ BPM)', min: 220, max: 9999 },
  ];
  const bpmBands = bpmDefs
    .map((b) => summarizeStyle(b.label, withBpm.filter((s) => (s.bpm || 0) >= b.min && (s.bpm || 0) <= b.max)))
    .filter((row) => row.count > 0);

  return {
    totalPlayed: playable.length,
    levelRows,
    constantRows,
    chartTypeRows,
    bpmBands,
  };
}
