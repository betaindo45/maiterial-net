import type { SongScore } from '../types/maimai.js';
import { levelToBucketIndex, TRADITIONAL_LEVELS, type TraditionalLevel } from './levelFilter.js';
import { DIFFICULTY_META } from './rating.js';

export type TierGridChartType = 'ALL' | 'DX' | 'STD';

export const TIER_GRID_LEVELS: readonly TraditionalLevel[] = [...TRADITIONAL_LEVELS].reverse();

export interface TierGridRow {
  constant: number;
  constantLabel: string;
  charts: SongScore[];
  playedCount: number;
  sssPlusCount: number;
}

export interface TierGridSummary {
  level: string;
  total: number;
  played: number;
  unplayed: number;
  sssPlus: number;
  sss: number;
  fc: number;
  ap: number;
  avgAchievement: number;
}

export interface TierGridData {
  level: string;
  rows: TierGridRow[];
  summary: TierGridSummary;
}

export interface BuildTierGridOptions {
  level: string;
  chartType?: TierGridChartType;
  includeUnplayed?: boolean;
}

function parseFallbackConstant(level: string): number {
  const cleaned = level.replace(/[?\s]/g, '').trim();
  const isPlus = cleaned.endsWith('+');
  const num = Number.parseInt(cleaned.replace('+', ''), 10);
  if (!Number.isFinite(num) || num < 1) return 0;
  return isPlus ? num + 0.6 : num;
}

function resolveChartConstant(song: SongScore, targetLevel: string): number {
  if (typeof song.levelValue === 'number' && Number.isFinite(song.levelValue) && song.levelValue > 0) {
    return Math.round(song.levelValue * 10) / 10;
  }
  return parseFallbackConstant(targetLevel);
}

/**
 * Group non-UTAGE charts matching a traditional level (e.g. "13+") into descending
 * 0.1 chart-constant rows (e.g. 13.9, 13.8, 13.7, 13.6).
 */
export function buildLevelTierGrid(
  songs: SongScore[],
  options: BuildTierGridOptions
): TierGridData {
  const chartType = options.chartType ?? 'ALL';
  const includeUnplayed = options.includeUnplayed ?? false;
  const targetIdx = levelToBucketIndex(options.level);

  // Deduplicate by chart id, always keeping the played record over an unplayed placeholder.
  const deduped = new Map<string, SongScore>();
  for (const song of songs) {
    if (song.chartType === 'UTAGE') continue;
    if (chartType !== 'ALL' && song.chartType !== chartType) continue;
    if (!includeUnplayed && song.isUnplayed) continue;

    const bucketIdx = levelToBucketIndex(song.level, song.levelValue);
    if (targetIdx < 0 || bucketIdx !== targetIdx) continue;

    const existing = deduped.get(song.id);
    if (!existing || (existing.isUnplayed && !song.isUnplayed)) {
      deduped.set(song.id, song);
    }
  }

  const byConstant = new Map<number, SongScore[]>();
  let played = 0;
  let unplayed = 0;
  let sssPlus = 0;
  let sss = 0;
  let fc = 0;
  let ap = 0;
  let achievementSum = 0;

  for (const song of deduped.values()) {
    const constant = resolveChartConstant(song, options.level);
    const list = byConstant.get(constant);
    if (list) {
      list.push(song);
    } else {
      byConstant.set(constant, [song]);
    }

    if (song.isUnplayed) {
      unplayed += 1;
    } else {
      played += 1;
      achievementSum += song.achievement;
      if (song.achievement >= 100.5 || song.rank === 'SSS+') {
        sssPlus += 1;
      }
      if (song.achievement >= 100.0 || song.rank === 'SSS' || song.rank === 'SSS+') {
        sss += 1;
      }
      if (song.fc === 'FC' || song.fc === 'FC+' || song.fc === 'AP' || song.fc === 'AP+') {
        fc += 1;
      }
      if (song.fc === 'AP' || song.fc === 'AP+') {
        ap += 1;
      }
    }
  }

  const constants = Array.from(byConstant.keys()).sort((a, b) => b - a);
  const rows: TierGridRow[] = constants.map((constant) => {
    const charts = (byConstant.get(constant) || []).sort((a, b) => {
      const aUnplayed = Boolean(a.isUnplayed);
      const bUnplayed = Boolean(b.isUnplayed);
      if (aUnplayed !== bUnplayed) return aUnplayed ? 1 : -1;
      if (!aUnplayed && b.achievement !== a.achievement) {
        return b.achievement - a.achievement;
      }
      const titleCmp = a.title.localeCompare(b.title);
      if (titleCmp !== 0) return titleCmp;
      return (DIFFICULTY_META[b.difficulty]?.index ?? 0) - (DIFFICULTY_META[a.difficulty]?.index ?? 0);
    });

    let rowPlayed = 0;
    let rowSssPlus = 0;
    for (const c of charts) {
      if (!c.isUnplayed) {
        rowPlayed += 1;
        if (c.achievement >= 100.5 || c.rank === 'SSS+') rowSssPlus += 1;
      }
    }

    return {
      constant,
      constantLabel: constant.toFixed(1),
      charts,
      playedCount: rowPlayed,
      sssPlusCount: rowSssPlus,
    };
  });

  return {
    level: options.level,
    rows,
    summary: {
      level: options.level,
      total: played + unplayed,
      played,
      unplayed,
      sssPlus,
      sss,
      fc,
      ap,
      avgAchievement: played > 0 ? achievementSum / played : 0,
    },
  };
}

/**
 * Pick a sensible default level for the Tier Grid: the highest level with at least 6 played
 * charts, otherwise the level with the most played charts (preferring higher on ties),
 * falling back to "13+".
 */
export function pickDefaultTierLevel(songs: SongScore[]): TraditionalLevel {
  const counts = new Map<number, number>();
  for (const song of songs) {
    if (song.isUnplayed || song.chartType === 'UTAGE') continue;
    const idx = levelToBucketIndex(song.level, song.levelValue);
    if (idx >= 0) {
      counts.set(idx, (counts.get(idx) || 0) + 1);
    }
  }

  for (let i = TRADITIONAL_LEVELS.length - 1; i >= 0; i -= 1) {
    if ((counts.get(i) || 0) >= 6) {
      return TRADITIONAL_LEVELS[i];
    }
  }
  let bestIdx = -1;
  let bestCount = 0;
  for (let i = TRADITIONAL_LEVELS.length - 1; i >= 0; i -= 1) {
    const cnt = counts.get(i) || 0;
    if (cnt > bestCount) {
      bestCount = cnt;
      bestIdx = i;
    }
  }
  if (bestIdx >= 0) {
    return TRADITIONAL_LEVELS[bestIdx];
  }
  return '13+';
}
