import type {
  ChartType,
  ClearRank,
  Difficulty,
  FcStatus,
  FsStatus,
  SongDetailInfo,
  SongScore,
} from '../types/maimai.js';
import { parsePlayedAtDate, type ArchivedPlayEntry } from './playlogArchive.js';
import type { CachedSongPlayCount } from './songPlayCountCache.js';

export interface PlayCardPlayCount {
  chart?: number;
  total?: number;
}

export interface PlayCardDifficultyRow {
  difficulty: Difficulty;
  level: string;
  levelValue: number;
  achievement: number;
  rank: ClearRank;
  fc: FcStatus;
  fs: FsStatus;
  dxScore: number;
  dxScoreMax: number;
  dxStars: number;
  rating: number;
  playCount?: number;
  lastPlayedAt?: string;
  noteDesigner?: string;
  isCurrent?: boolean;
}

export interface ResolvedChartPlayStats {
  playCount: PlayCardPlayCount | null;
  byDifficulty: Partial<Record<Difficulty, number>>;
  chartPlays?: number;
  totalPlays: number;
  lastPlayedAt?: string;
}

function toPositiveInt(raw?: number | null): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const rounded = Math.round(raw);
  return rounded > 0 ? rounded : undefined;
}

/**
 * Format single-chart play count pill (hides song total; falls back to total only when per-chart count is absent).
 */
export function formatPlayCountBadge(
  playCount?: PlayCardPlayCount | null,
  compact = false
): string | null {
  const count = toPositiveInt(playCount?.chart) ?? toPositiveInt(playCount?.total);
  if (!count) return null;
  if (compact) return `${count}P`;
  return `${count} ${count === 1 ? 'PLAY' : 'PLAYS'}`;
}

/**
 * Format single-chart play count prose (matches formatPlayCountBadge across SongsPage, RatingPage, ScoreDetailSheet).
 */
export function formatPlayCountText(playCount?: PlayCardPlayCount | null): string | null {
  const count = toPositiveInt(playCount?.chart) ?? toPositiveInt(playCount?.total);
  if (!count) return null;
  return `${count} ${count === 1 ? 'play' : 'plays'}`;
}

/**
 * Format total song plays pill for All Difficulties overview mode.
 */
export function formatTotalPlaysBadge(total?: number | null, compact = false): string | null {
  const count = toPositiveInt(total);
  if (!count) return null;
  if (compact) return `${count} TOTAL`;
  return `${count} TOTAL ${count === 1 ? 'PLAY' : 'PLAYS'}`;
}

export function computeTotalSongPlays(
  rows: ReadonlyArray<{ playCount?: number }>,
  fallbackTotal = 0
): number {
  const summed = rows.reduce((acc, r) => acc + (toPositiveInt(r.playCount) ?? 0), 0);
  return Math.max(toPositiveInt(fallbackTotal) ?? 0, summed);
}

/**
 * Returns true only when a difficulty row has actual play evidence (excluding unlocked-but-unplayed
 * 0.0000% charts that SEGA NET includes on song list pages).
 */
export function isPlayedDifficultyRow(
  row: Pick<
    PlayCardDifficultyRow,
    'achievement' | 'rank' | 'fc' | 'fs' | 'dxScore' | 'playCount' | 'lastPlayedAt'
  >
): boolean {
  if ((toPositiveInt(row.playCount) ?? 0) > 0) return true;
  if (typeof row.achievement === 'number' && Number.isFinite(row.achievement) && row.achievement > 0) {
    return true;
  }
  if (typeof row.dxScore === 'number' && Number.isFinite(row.dxScore) && row.dxScore > 0) {
    return true;
  }
  if (row.fc || row.fs) return true;
  if (row.rank && row.rank !== 'None') return true;
  if (typeof row.lastPlayedAt === 'string' && row.lastPlayedAt.trim().length > 0) return true;
  return false;
}

export function formatChartMetaLabel(
  stats: Pick<ResolvedChartPlayStats, 'playCount' | 'lastPlayedAt'>
): string | undefined {
  const parts: string[] = [];
  const playText = formatPlayCountText(stats.playCount);
  if (playText) parts.push(playText);
  if (stats.lastPlayedAt) parts.push(`Last played ${stats.lastPlayedAt}`);
  return parts.length > 0 ? parts.join(' • ') : undefined;
}

export function pickNewestPlayedAt(
  ...candidates: Array<string | undefined | null>
): string | undefined {
  let best: string | undefined;
  let bestMs = -1;
  let fallback: string | undefined;

  for (const raw of candidates) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    if (!fallback) fallback = trimmed;
    const { timestampMs } = parsePlayedAtDate(trimmed);
    if (timestampMs > bestMs) {
      bestMs = timestampMs;
      best = trimmed;
    }
  }

  return bestMs > 0 ? best : fallback;
}

export function resolveChartPlayStats(params: {
  difficulty: Difficulty;
  isUnplayed?: boolean;
  songDetail?: Pick<
    SongDetailInfo,
    'playCountsByDifficulty' | 'totalPlayCount' | 'lastPlayedByDifficulty' | 'lastPlayedAt'
  > | null;
  cached?: Pick<
    CachedSongPlayCount,
    'byDifficulty' | 'total' | 'lastPlayedByDifficulty' | 'lastPlayedAt'
  > | null;
  historyLastPlayedAt?: string | null;
  recordPlayedAt?: string | null;
}): ResolvedChartPlayStats {
  const { difficulty, isUnplayed = false, songDetail, cached, historyLastPlayedAt, recordPlayedAt } = params;

  const byDifficulty =
    songDetail && Object.keys(songDetail.playCountsByDifficulty).length > 0
      ? songDetail.playCountsByDifficulty
      : cached?.byDifficulty || {};
  const totalPlays = songDetail?.totalPlayCount || cached?.total || 0;
  const chartPlays = isUnplayed ? undefined : byDifficulty[difficulty];
  const playCount =
    !isUnplayed && (totalPlays > 0 || (chartPlays ?? 0) > 0)
      ? { chart: chartPlays, total: totalPlays }
      : null;

  if (isUnplayed) {
    return { playCount: null, byDifficulty, chartPlays: undefined, totalPlays, lastPlayedAt: undefined };
  }

  const hasPerDiffDates =
    Boolean(songDetail?.lastPlayedByDifficulty && Object.keys(songDetail.lastPlayedByDifficulty).length > 0) ||
    Boolean(cached?.lastPlayedByDifficulty && Object.keys(cached.lastPlayedByDifficulty).length > 0);

  const chartSpecificLastPlayed = pickNewestPlayedAt(
    songDetail?.lastPlayedByDifficulty?.[difficulty],
    cached?.lastPlayedByDifficulty?.[difficulty],
    historyLastPlayedAt,
    recordPlayedAt
  );

  // Only fall back to song-level lastPlayedAt when per-difficulty dates are unavailable (legacy cache / UTAGE)
  const lastPlayedAt =
    chartSpecificLastPlayed ||
    (!hasPerDiffDates ? pickNewestPlayedAt(songDetail?.lastPlayedAt, cached?.lastPlayedAt) : undefined);

  return { playCount, byDifficulty, chartPlays, totalPlays, lastPlayedAt };
}

export function resolvePlayCardLastPlayed(params: {
  recordPlayedAt?: string | null;
  lastPlayedAt?: string | null;
}): string | undefined {
  const last = typeof params.lastPlayedAt === 'string' ? params.lastPlayedAt.trim() : '';
  if (!last) return undefined;

  const rec = typeof params.recordPlayedAt === 'string' ? params.recordPlayedAt.trim() : '';
  if (!rec) return last;

  const lastMs = parsePlayedAtDate(last).timestampMs;
  const recMs = parsePlayedAtDate(rec).timestampMs;
  if (lastMs > 0 && recMs > 0 && lastMs > recMs) {
    return last;
  }
  return undefined;
}

function normalizeTitle(title: string): string {
  return title.normalize('NFKC').trim().toLowerCase();
}

export function getChartPlayedAtKey(item: {
  title: string;
  chartType: ChartType;
  difficulty: Difficulty;
}): string {
  return `${normalizeTitle(item.title)}::${item.chartType}::${item.difficulty}`;
}

export function buildLatestChartPlayedAtMap(
  entries: ReadonlyArray<Pick<ArchivedPlayEntry, 'title' | 'chartType' | 'difficulty' | 'playedAt'>>
): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.playedAt) continue;
    const key = getChartPlayedAtKey(entry);
    const prev = map.get(key);
    const newest = pickNewestPlayedAt(prev, entry.playedAt);
    if (newest) map.set(key, newest);
  }
  return map;
}

export function findMatchingSongIdx(
  target: { title: string; chartType: ChartType; difficulty: Difficulty },
  allSongs: ReadonlyArray<Pick<SongScore, 'title' | 'chartType' | 'difficulty' | 'idx'>>
): string | undefined {
  const normTitle = normalizeTitle(target.title);
  if (!normTitle) return undefined;

  let sameSongFallback: string | undefined;
  for (const song of allSongs) {
    const idx = typeof song.idx === 'string' ? song.idx.trim() : '';
    if (!idx || song.chartType !== target.chartType) continue;
    if (normalizeTitle(song.title) !== normTitle) continue;
    if (song.difficulty === target.difficulty) return idx;
    if (!sameSongFallback) sameSongFallback = idx;
  }
  return sameSongFallback;
}
