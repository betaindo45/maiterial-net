import type { Difficulty, SongScore } from '../types/maimai';

export type PlateGoal = 'fc' | 'sss' | 'ap' | 'fdx';

export interface PlateGoalMeta {
  id: PlateGoal;
  kanji: string;
  label: string;
  requirement: string;
  color: string;
}

export const PLATE_GOALS: PlateGoalMeta[] = [
  { id: 'fc', kanji: '極', label: 'Full Combo', requirement: 'FC or higher', color: '#16a34a' },
  { id: 'sss', kanji: '将', label: 'SSS Clear', requirement: '100.0000%+', color: '#f59e0b' },
  { id: 'ap', kanji: '神', label: 'All Perfect', requirement: 'AP or AP+', color: '#ec4899' },
  { id: 'fdx', kanji: '舞舞', label: 'Full Sync DX', requirement: 'FDX or FDX+', color: '#0284c7' },
];

export interface VersionPlateMeta {
  key: string;
  label: string;
  platePrefix: string;
  order: number;
  matches: string[];
}

const KNOWN_VERSIONS: VersionPlateMeta[] = [
  { key: 'maimai', label: 'Classic (Original / PLUS)', platePrefix: '真', order: 1, matches: ['maimai', 'maimai plus'] },
  { key: 'green', label: 'GReeN', platePrefix: '超', order: 2, matches: ['green'] },
  { key: 'green-plus', label: 'GReeN PLUS', platePrefix: '檄', order: 3, matches: ['green plus'] },
  { key: 'orange', label: 'ORANGE', platePrefix: '橙', order: 4, matches: ['orange'] },
  { key: 'orange-plus', label: 'ORANGE PLUS', platePrefix: '暁', order: 5, matches: ['orange plus'] },
  { key: 'pink', label: 'PiNK', platePrefix: '桃', order: 6, matches: ['pink'] },
  { key: 'pink-plus', label: 'PiNK PLUS', platePrefix: '櫻', order: 7, matches: ['pink plus'] },
  { key: 'murasaki', label: 'MURASAKi', platePrefix: '紫', order: 8, matches: ['murasaki'] },
  { key: 'murasaki-plus', label: 'MURASAKi PLUS', platePrefix: '菫', order: 9, matches: ['murasaki plus'] },
  { key: 'milk', label: 'MiLK', platePrefix: '白', order: 10, matches: ['milk'] },
  { key: 'milk-plus', label: 'MiLK PLUS', platePrefix: '雪', order: 11, matches: ['milk plus'] },
  { key: 'finale', label: 'FiNALE', platePrefix: '輝', order: 12, matches: ['finale'] },
  { key: 'dx', label: 'DX', platePrefix: '熊', order: 13, matches: ['dx', 'deluxe', 'でらっくす'] },
  { key: 'dx-plus', label: 'DX PLUS', platePrefix: '華', order: 14, matches: ['dx plus', 'deluxe plus', 'でらっくす plus'] },
  { key: 'splash', label: 'Splash', platePrefix: '爽', order: 15, matches: ['splash'] },
  { key: 'splash-plus', label: 'Splash PLUS', platePrefix: '煌', order: 16, matches: ['splash plus'] },
  { key: 'universe', label: 'UNiVERSE', platePrefix: '宙', order: 17, matches: ['universe'] },
  { key: 'universe-plus', label: 'UNiVERSE PLUS', platePrefix: '星', order: 18, matches: ['universe plus'] },
  { key: 'festival', label: 'FESTiVAL', platePrefix: '祭', order: 19, matches: ['festival'] },
  { key: 'festival-plus', label: 'FESTiVAL PLUS', platePrefix: '祝', order: 20, matches: ['festival plus'] },
  { key: 'buddies', label: 'BUDDiES', platePrefix: '双', order: 21, matches: ['buddies'] },
  { key: 'buddies-plus', label: 'BUDDiES PLUS', platePrefix: '宴', order: 22, matches: ['buddies plus'] },
  { key: 'prism', label: 'PRiSM', platePrefix: '鏡', order: 23, matches: ['prism'] },
  { key: 'prism-plus', label: 'PRiSM PLUS', platePrefix: '彩', order: 24, matches: ['prism plus'] },
  { key: 'circle', label: 'CiRCLE', platePrefix: '輪', order: 25, matches: ['circle'] },
  { key: 'circle-plus', label: 'CiRCLE PLUS', platePrefix: '環', order: 26, matches: ['circle plus'] },
  { key: 'magical', label: 'MAGiCAL', platePrefix: '魔', order: 27, matches: ['magical'] },
];

export function normalizeVersionKey(raw?: string): VersionPlateMeta {
  const cleaned = (raw || '')
    .replace(/^maimai\s*(?:dx\s*|でらっくす\s*)?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = cleaned.toLowerCase();

  for (const v of KNOWN_VERSIONS) {
    if (v.matches.includes(lower)) return v;
  }

  // Also check bare "maimai" / "maimai PLUS"
  const rawLower = (raw || '').trim().toLowerCase();
  if (rawLower === 'maimai' || rawLower === 'maimai plus') {
    return KNOWN_VERSIONS[0];
  }
  if (rawLower === 'maimai でらっくす' || rawLower === 'maimai dx') {
    return KNOWN_VERSIONS[12];
  }
  if (rawLower === 'maimai でらっくす plus' || rawLower === 'maimai dx plus') {
    return KNOWN_VERSIONS[13];
  }

  const label = cleaned || raw?.trim() || 'Other';
  return {
    key: `other-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    label,
    platePrefix: label.slice(0, 1).toUpperCase() || '?',
    order: 99,
    matches: [label.toLowerCase()],
  };
}

export function chartMeetsPlateGoal(song: SongScore, goal: PlateGoal): boolean {
  switch (goal) {
    case 'fc':
      return song.fc === 'FC' || song.fc === 'FC+' || song.fc === 'AP' || song.fc === 'AP+';
    case 'sss':
      return song.achievement >= 100.0;
    case 'ap':
      return song.fc === 'AP' || song.fc === 'AP+';
    case 'fdx':
      return song.fs === 'FDX' || song.fs === 'FDX+';
  }
}

export interface PlateProgressSummary {
  version: VersionPlateMeta;
  totalCharts: number;
  counts: Record<PlateGoal, number>;
  byDifficulty: Record<Difficulty, { total: number; done: Record<PlateGoal, number> }>;
  charts: SongScore[];
}

const ALL_DIFFS: Difficulty[] = ['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER'];

export function buildVersionPlateSummaries(
  songs: SongScore[],
  includeReMaster = false
): PlateProgressSummary[] {
  const buckets = new Map<string, { meta: VersionPlateMeta; charts: SongScore[] }>();

  for (const song of songs) {
    if (song.chartType === 'UTAGE') continue;
    if (!includeReMaster && song.difficulty === 'Re:MASTER') continue;
    const meta = normalizeVersionKey(song.version);
    const existing = buckets.get(meta.key);
    if (existing) {
      existing.charts.push(song);
    } else {
      buckets.set(meta.key, { meta, charts: [song] });
    }
  }

  const summaries: PlateProgressSummary[] = [];
  for (const { meta, charts } of buckets.values()) {
    const counts: Record<PlateGoal, number> = { fc: 0, sss: 0, ap: 0, fdx: 0 };
    const byDifficulty = {} as Record<Difficulty, { total: number; done: Record<PlateGoal, number> }>;
    for (const d of ALL_DIFFS) {
      byDifficulty[d] = { total: 0, done: { fc: 0, sss: 0, ap: 0, fdx: 0 } };
    }

    for (const chart of charts) {
      const diffBucket = byDifficulty[chart.difficulty];
      if (diffBucket) diffBucket.total += 1;

      for (const goal of ['fc', 'sss', 'ap', 'fdx'] as const) {
        if (chartMeetsPlateGoal(chart, goal)) {
          counts[goal] += 1;
          if (diffBucket) diffBucket.done[goal] += 1;
        }
      }
    }

    summaries.push({
      version: meta,
      totalCharts: charts.length,
      counts,
      byDifficulty,
      charts,
    });
  }

  return summaries.sort((a, b) => b.version.order - a.version.order || a.version.label.localeCompare(b.version.label));
}
