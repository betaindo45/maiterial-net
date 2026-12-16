import type { PlayRecord, SongScore } from '../types/maimai.js';

export type LevelFilterMode = 'level' | 'constant';
export type SortDirection = 'asc' | 'desc';

export const TRADITIONAL_LEVELS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '7+',
  '8',
  '8+',
  '9',
  '9+',
  '10',
  '10+',
  '11',
  '11+',
  '12',
  '12+',
  '13',
  '13+',
  '14',
  '14+',
  '15',
] as const;

export type TraditionalLevel = (typeof TRADITIONAL_LEVELS)[number];

const LEVEL_INDEX_MAP = new Map<string, number>(
  TRADITIONAL_LEVELS.map((lv, idx) => [lv, idx])
);

/**
 * Convert a chart's displayed level (e.g. "13+", "14?", "12") or numeric constant into an index
 * in TRADITIONAL_LEVELS. Returns -1 if unknown (e.g. "*" Utage).
 */
export function levelToBucketIndex(level?: string, levelValue?: number): number {
  if (level) {
    const cleaned = level.replace(/[?\s]/g, '').trim();
    const direct = LEVEL_INDEX_MAP.get(cleaned);
    if (direct !== undefined) return direct;
  }
  if (typeof levelValue === 'number' && Number.isFinite(levelValue) && levelValue >= 1) {
    const base = Math.min(15, Math.max(1, Math.floor(levelValue + 1e-6)));
    const frac = levelValue - Math.floor(levelValue + 1e-6);
    const label = base >= 7 && base <= 14 && frac >= 0.59 ? `${base}+` : String(base);
    return LEVEL_INDEX_MAP.get(label) ?? -1;
  }
  return -1;
}

export interface LevelRangeCriteria {
  mode: LevelFilterMode;
  minLevel: string; // '' means Any
  maxLevel: string; // '' means Any
  minConstant: number | null; // null means Any
  maxConstant: number | null; // null means Any
}

export function matchesLevelRange(
  chart: Pick<SongScore, 'level' | 'levelValue'>,
  criteria: LevelRangeCriteria
): boolean {
  if (criteria.mode === 'constant') {
    const hasMin = criteria.minConstant !== null && Number.isFinite(criteria.minConstant);
    const hasMax = criteria.maxConstant !== null && Number.isFinite(criteria.maxConstant);
    if (!hasMin && !hasMax) return true;
    const val = Math.round(chart.levelValue * 10) / 10;
    if (!Number.isFinite(val) || val <= 0) return false;
    const lo = hasMin ? Math.round((criteria.minConstant as number) * 10) / 10 : -Infinity;
    const hi = hasMax ? Math.round((criteria.maxConstant as number) * 10) / 10 : Infinity;
    const [low, high] = lo <= hi ? [lo, hi] : [hi, lo];
    return val >= low && val <= high;
  }

  const minIdx = criteria.minLevel ? (LEVEL_INDEX_MAP.get(criteria.minLevel) ?? -1) : -1;
  const maxIdx = criteria.maxLevel ? (LEVEL_INDEX_MAP.get(criteria.maxLevel) ?? -1) : -1;
  if (minIdx < 0 && maxIdx < 0) return true;

  const idx = levelToBucketIndex(chart.level, chart.levelValue);
  if (idx < 0) return false;

  const lo = minIdx >= 0 ? minIdx : 0;
  const hi = maxIdx >= 0 ? maxIdx : TRADITIONAL_LEVELS.length - 1;
  const [low, high] = lo <= hi ? [lo, hi] : [hi, lo];
  return idx >= low && idx <= high;
}

export interface FolderStatsSummary {
  count: number;
  playedCount: number;
  unplayedCount: number;
  avgAchievement: number;
  sssCount: number;
  sssPlusCount: number;
  fcCount: number;
  apCount: number;
  fdxCount: number;
  avgRating: number;
}

export function computeFolderStats(songs: SongScore[]): FolderStatsSummary {
  const count = songs.length;
  if (count === 0) {
    return {
      count: 0,
      playedCount: 0,
      unplayedCount: 0,
      avgAchievement: 0,
      sssCount: 0,
      sssPlusCount: 0,
      fcCount: 0,
      apCount: 0,
      fdxCount: 0,
      avgRating: 0,
    };
  }

  let playedCount = 0;
  let unplayedCount = 0;
  let achSum = 0;
  let sssCount = 0;
  let sssPlusCount = 0;
  let fcCount = 0;
  let apCount = 0;
  let fdxCount = 0;
  let ratedSum = 0;
  let ratedCount = 0;

  for (const s of songs) {
    if (s.isUnplayed) {
      unplayedCount += 1;
      continue;
    }
    playedCount += 1;
    achSum += s.achievement;
    if (s.achievement >= 100.0) sssCount += 1;
    if (s.achievement >= 100.5) sssPlusCount += 1;
    if (s.fc) fcCount += 1;
    if (s.fc === 'AP' || s.fc === 'AP+') apCount += 1;
    if (s.fs === 'FDX' || s.fs === 'FDX+') fdxCount += 1;
    if (s.chartType !== 'UTAGE' && s.rating > 0) {
      ratedSum += s.rating;
      ratedCount += 1;
    }
  }

  return {
    count,
    playedCount,
    unplayedCount,
    avgAchievement: playedCount > 0 ? achSum / playedCount : 0,
    sssCount,
    sssPlusCount,
    fcCount,
    apCount,
    fdxCount,
    avgRating: ratedCount > 0 ? Math.round(ratedSum / ratedCount) : 0,
  };
}

export interface ArcadeSessionGroup {
  dateKey: string;
  label: string;
  records: PlayRecord[];
  playCount: number;
  newRecordCount: number;
  avgAchievement: number;
  sssCount: number;
  fcCount: number;
  apCount: number;
}

function extractSessionDateKey(playedAt: string): string {
  const m = (playedAt || '').match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (!m) return 'Recent';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

export function groupRecordsBySession(records: PlayRecord[]): ArcadeSessionGroup[] {
  const map = new Map<string, PlayRecord[]>();
  for (const rec of records) {
    const key = extractSessionDateKey(rec.playedAt);
    const list = map.get(key);
    if (list) list.push(rec);
    else map.set(key, [rec]);
  }

  const groups: ArcadeSessionGroup[] = [];
  for (const [dateKey, list] of map.entries()) {
    let achSum = 0;
    let newRecordCount = 0;
    let sssCount = 0;
    let fcCount = 0;
    let apCount = 0;
    for (const r of list) {
      achSum += r.achievement;
      if (r.isNewRecord) newRecordCount += 1;
      if (r.achievement >= 100.0) sssCount += 1;
      if (r.fc) fcCount += 1;
      if (r.fc === 'AP' || r.fc === 'AP+') apCount += 1;
    }
    groups.push({
      dateKey,
      label: dateKey === 'Recent' ? 'Recent Session' : dateKey.replace(/-/g, '/'),
      records: list,
      playCount: list.length,
      newRecordCount,
      avgAchievement: list.length > 0 ? achSum / list.length : 0,
      sssCount,
      fcCount,
      apCount,
    });
  }

  return groups;
}
