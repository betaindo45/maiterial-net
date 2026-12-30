import { useCallback, useEffect, useState } from 'react';
import type {
  ChartType,
  ClearRank,
  Difficulty,
  DifficultyIndex,
  FcStatus,
  FsStatus,
  PlayRecord,
  SongScore,
} from '../types/maimai.js';
import { DIFFICULTY_META } from './rating.js';
import { songChartKey } from './ratingTools.js';

export const PLAYLOG_ARCHIVE_STORAGE_KEY = 'mdxm_playlog_archive_v1';
export const MAX_ARCHIVED_PLAYS_PER_PLAYER = 2000;
const CHANGE_EVENT = 'mdxm:playlog-archive-changed';

export interface ArchivedPlayEntry {
  key: string;
  playedAt: string;
  dateKey: string;
  timestampMs: number;
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
  utageType?: string;
  level: string;
  levelValue: number;
  achievement: number;
  rank: ClearRank;
  dxScore: number;
  dxScoreMax: number;
  dxStars: number;
  fc: FcStatus;
  fs: FsStatus;
  rating: number;
  isNewRecord?: boolean;
  jacketUrl?: string;
  fastCount?: number;
  lateCount?: number;
  trackNumber?: number;
}

export type PlaylogArchiveStore = Record<string, ArchivedPlayEntry[]>;

export interface HeatmapCell {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  inRange: boolean;
}

export interface ActivityHeatmapData {
  weeks: HeatmapCell[][];
  monthLabels: Array<{ weekIndex: number; label: string }>;
  totalPlays: number;
  activeDays: number;
  longestStreak: number;
  currentStreak: number;
  bestDay: { dateKey: string; count: number } | null;
  countsByDate: Record<string, number>;
}

export interface ChartHistoryPoint {
  entry: ArchivedPlayEntry;
  deltaFromPrevious: number | null;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function cleanPlayerKey(playerName?: string | null): string {
  const cleaned = (playerName || '').trim();
  return cleaned || 'PLAYER';
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parsePlayedAtDate(playedAt: string): { dateKey: string; timestampMs: number } {
  const raw = (playedAt || '').trim();
  const match = raw.match(
    /(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (!match) {
    return { dateKey: '', timestampMs: 0 };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] ? Number(match[4]) : 0;
  const minute = match[5] ? Number(match[5]) : 0;
  const second = match[6] ? Number(match[6]) : 0;
  const dt = new Date(year, month - 1, day, hour, minute, second);
  if (Number.isNaN(dt.getTime())) {
    return { dateKey: '', timestampMs: 0 };
  }
  return {
    dateKey: `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timestampMs: dt.getTime(),
  };
}

export function buildArchivedPlayKey(
  record: Pick<PlayRecord, 'playedAt' | 'title' | 'difficulty' | 'chartType' | 'achievement' | 'dxScore' | 'trackNumber'>
): string {
  const playedNorm = (record.playedAt || '').trim().replace(/\s+/g, ' ').replace(/\//g, '-');
  const chart = songChartKey(record);
  const ach = Number.isFinite(record.achievement) ? record.achievement.toFixed(4) : '0.0000';
  if (playedNorm) {
    return `${playedNorm}::${chart}::${ach}`;
  }
  return `track-${record.trackNumber || 0}::${chart}::${ach}::${record.dxScore || 0}`;
}

export function playRecordToArchivedEntry(rec: PlayRecord): ArchivedPlayEntry {
  const { dateKey, timestampMs } = parsePlayedAtDate(rec.playedAt);
  return {
    key: buildArchivedPlayKey(rec),
    playedAt: rec.playedAt || '',
    dateKey,
    timestampMs,
    title: rec.title,
    difficulty: rec.difficulty,
    chartType: rec.chartType,
    ...(rec.utageType ? { utageType: rec.utageType } : {}),
    level: rec.level || '—',
    levelValue: Number.isFinite(rec.levelValue) ? rec.levelValue : 0,
    achievement: Number.isFinite(rec.achievement) ? rec.achievement : 0,
    rank: rec.rank,
    dxScore: rec.dxScore || 0,
    dxScoreMax: rec.dxScoreMax || 0,
    dxStars: rec.dxStars || 0,
    fc: rec.fc || '',
    fs: rec.fs || '',
    rating: rec.rating || 0,
    ...(rec.isNewRecord ? { isNewRecord: true } : {}),
    ...(rec.jacketUrl ? { jacketUrl: rec.jacketUrl } : {}),
    ...(typeof rec.fastCount === 'number' ? { fastCount: rec.fastCount } : {}),
    ...(typeof rec.lateCount === 'number' ? { lateCount: rec.lateCount } : {}),
    ...(typeof rec.trackNumber === 'number' ? { trackNumber: rec.trackNumber } : {}),
  };
}

export function archivedEntryToPlayRecord(entry: ArchivedPlayEntry): PlayRecord {
  return {
    id: `arch-${entry.key}`,
    title: entry.title,
    difficulty: entry.difficulty,
    diffIndex: (DIFFICULTY_META[entry.difficulty]?.index ?? 3) as DifficultyIndex,
    chartType: entry.chartType,
    ...(entry.utageType ? { utageType: entry.utageType } : {}),
    level: entry.level,
    levelValue: entry.levelValue,
    achievement: entry.achievement,
    rank: entry.rank,
    dxScore: entry.dxScore,
    dxScoreMax: entry.dxScoreMax,
    dxStars: entry.dxStars,
    fc: entry.fc,
    fs: entry.fs,
    rating: entry.rating,
    playedAt: entry.playedAt,
    trackNumber: entry.trackNumber || 1,
    isNewRecord: Boolean(entry.isNewRecord),
    ...(entry.jacketUrl ? { jacketUrl: entry.jacketUrl } : {}),
    ...(typeof entry.fastCount === 'number' ? { fastCount: entry.fastCount } : {}),
    ...(typeof entry.lateCount === 'number' ? { lateCount: entry.lateCount } : {}),
  };
}

export function mergePlaylogArchiveEntries(
  existing: ArchivedPlayEntry[],
  incoming: ArchivedPlayEntry[],
  maxEntries = MAX_ARCHIVED_PLAYS_PER_PLAYER
): ArchivedPlayEntry[] {
  const byKey = new Map<string, ArchivedPlayEntry>();
  for (const item of existing) {
    if (item && item.key && item.title) {
      byKey.set(item.key, item);
    }
  }
  for (const item of incoming) {
    if (!item || !item.key || !item.title) continue;
    const prev = byKey.get(item.key);
    if (!prev) {
      byKey.set(item.key, item);
    } else {
      byKey.set(item.key, {
        ...prev,
        ...item,
        jacketUrl: item.jacketUrl || prev.jacketUrl,
        fastCount: item.fastCount ?? prev.fastCount,
        lateCount: item.lateCount ?? prev.lateCount,
        isNewRecord: prev.isNewRecord || item.isNewRecord || undefined,
      });
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => {
      if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
      const trackDiff = (b.trackNumber || 0) - (a.trackNumber || 0);
      if (trackDiff !== 0) return trackDiff;
      return b.achievement - a.achievement;
    })
    .slice(0, maxEntries);
}

function readStore(): PlaylogArchiveStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PLAYLOG_ARCHIVE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: PlaylogArchiveStore = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        out[k] = v.filter(
          (entry): entry is ArchivedPlayEntry =>
            Boolean(entry && typeof entry === 'object' && typeof (entry as ArchivedPlayEntry).key === 'string')
        );
      }
    }
    return out;
  } catch {
    return {};
  }
}

function notifyChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

function writeStore(store: PlaylogArchiveStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PLAYLOG_ARCHIVE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage quota full: trim to newest 1,000 plays per player and retry once.
    try {
      const trimmed: PlaylogArchiveStore = {};
      for (const [k, list] of Object.entries(store)) {
        trimmed[k] = list.slice(0, 1000);
      }
      localStorage.setItem(PLAYLOG_ARCHIVE_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore if storage remains unavailable
    }
  }
  notifyChanged();
}

export function loadPlaylogArchive(playerName?: string | null): ArchivedPlayEntry[] {
  const key = cleanPlayerKey(playerName);
  const store = readStore();
  return store[key] || [];
}

/**
 * Archive synced live plays for a player, deduplicating against existing entries
 * and capping at 2,000 plays. Returns the updated archive list.
 */
export function archiveLivePlayRecords(
  playerName: string,
  records: PlayRecord[]
): ArchivedPlayEntry[] {
  if (!records.length) return loadPlaylogArchive(playerName);
  const key = cleanPlayerKey(playerName);
  const store = readStore();
  const existing = store[key] || [];
  const incoming = records.map(playRecordToArchivedEntry);
  const merged = mergePlaylogArchiveEntries(existing, incoming, MAX_ARCHIVED_PLAYS_PER_PLAYER);
  store[key] = merged;
  writeStore(store);
  return merged;
}

export function clearPlaylogArchive(playerName?: string | null): void {
  const key = cleanPlayerKey(playerName);
  const store = readStore();
  if (key in store) {
    delete store[key];
    writeStore(store);
  }
}

export function exportAllPlaylogArchives(): PlaylogArchiveStore {
  return readStore();
}

export function importAllPlaylogArchives(
  incoming: PlaylogArchiveStore,
  strategy: 'merge' | 'replace'
): void {
  if (strategy === 'replace') {
    const cleaned: PlaylogArchiveStore = {};
    for (const [player, list] of Object.entries(incoming)) {
      if (!player || !Array.isArray(list)) continue;
      cleaned[player] = mergePlaylogArchiveEntries([], list, MAX_ARCHIVED_PLAYS_PER_PLAYER);
    }
    writeStore(cleaned);
    return;
  }

  const current = readStore();
  for (const [player, list] of Object.entries(incoming)) {
    if (!player || !Array.isArray(list)) continue;
    current[player] = mergePlaylogArchiveEntries(
      current[player] || [],
      list,
      MAX_ARCHIVED_PLAYS_PER_PLAYER
    );
  }
  writeStore(current);
}

export function usePlaylogArchive(playerName?: string | null) {
  const cleanName = cleanPlayerKey(playerName);
  const [entries, setEntries] = useState<ArchivedPlayEntry[]>(() => loadPlaylogArchive(cleanName));

  const reload = useCallback(() => {
    setEntries(loadPlaylogArchive(cleanName));
  }, [cleanName]);

  useEffect(() => {
    reload();
    if (typeof window === 'undefined') return;
    const onChange = () => reload();
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [reload]);

  const clear = useCallback(() => {
    clearPlaylogArchive(cleanName);
  }, [cleanName]);

  return { entries, clear, reload };
}

function playCountToLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 3) return 1;
  if (count <= 8) return 2;
  if (count <= 15) return 3;
  return 4;
}

function parseDateKeyUtcDays(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Build a GitHub-style calendar activity heatmap (Sunday..Saturday columns) and streak stats.
 */
export function buildActivityHeatmap(
  entries: ArchivedPlayEntry[],
  options?: { weeks?: number; endDate?: Date }
): ActivityHeatmapData {
  const weekCount = Math.max(4, Math.min(52, options?.weeks ?? 26));
  const countsByDate: Record<string, number> = {};
  let latestEntryDateKey = '';

  for (const entry of entries) {
    const dk = entry.dateKey || parsePlayedAtDate(entry.playedAt).dateKey;
    if (!dk) continue;
    countsByDate[dk] = (countsByDate[dk] || 0) + 1;
    if (dk > latestEntryDateKey) latestEntryDateKey = dk;
  }

  const activeDateKeys = Object.keys(countsByDate).sort();
  let bestDay: { dateKey: string; count: number } | null = null;
  for (const dk of activeDateKeys) {
    const cnt = countsByDate[dk];
    if (!bestDay || cnt > bestDay.count || (cnt === bestDay.count && dk > bestDay.dateKey)) {
      bestDay = { dateKey: dk, count: cnt };
    }
  }

  // Compute longest consecutive-day streak across all archived dates.
  let longestStreak = 0;
  let run = 0;
  let prevDayNum = NaN;
  for (const dk of activeDateKeys) {
    const dayNum = parseDateKeyUtcDays(dk);
    if (!Number.isFinite(dayNum)) continue;
    if (Number.isFinite(prevDayNum) && dayNum === prevDayNum + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDayNum = dayNum;
  }

  const anchor = options?.endDate ? new Date(options.endDate) : new Date();
  anchor.setHours(0, 0, 0, 0);
  // If timezone differences place a recent play one day ahead of local date, include it.
  if (latestEntryDateKey) {
    const [ly, lm, ld] = latestEntryDateKey.split('-').map(Number);
    if (ly && lm && ld) {
      const latestDt = new Date(ly, lm - 1, ld);
      if (latestDt.getTime() > anchor.getTime()) {
        anchor.setTime(latestDt.getTime());
      }
    }
  }

  // Current streak counts backwards from anchor (allowing today to be empty if yesterday was active).
  let currentStreak = 0;
  const cursorStreak = new Date(anchor);
  if (!countsByDate[formatLocalDateKey(cursorStreak)]) {
    cursorStreak.setDate(cursorStreak.getDate() - 1);
  }
  while (countsByDate[formatLocalDateKey(cursorStreak)]) {
    currentStreak += 1;
    cursorStreak.setDate(cursorStreak.getDate() - 1);
  }

  // End the last column on the Saturday of anchor's week so grid rows stay Sun..Sat aligned.
  const endSaturday = new Date(anchor);
  endSaturday.setDate(endSaturday.getDate() + (6 - endSaturday.getDay()));

  const startSunday = new Date(endSaturday);
  startSunday.setDate(startSunday.getDate() - (weekCount * 7 - 1));

  const weeks: HeatmapCell[][] = [];
  const monthLabels: Array<{ weekIndex: number; label: string }> = [];
  let lastMonth = -1;

  const cursor = new Date(startSunday);
  for (let w = 0; w < weekCount; w += 1) {
    const weekCells: HeatmapCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const dk = formatLocalDateKey(cursor);
      const inRange = cursor.getTime() <= anchor.getTime();
      const count = inRange ? countsByDate[dk] || 0 : 0;
      if (d === 0 || (w === 0 && d === 0)) {
        const m = cursor.getMonth();
        if (m !== lastMonth) {
          monthLabels.push({ weekIndex: w, label: MONTH_SHORT[m] });
          lastMonth = m;
        }
      }
      weekCells.push({
        dateKey: dk,
        count,
        level: playCountToLevel(count),
        inRange,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(weekCells);
  }

  return {
    weeks,
    monthLabels,
    totalPlays: entries.length,
    activeDays: activeDateKeys.length,
    longestStreak,
    currentStreak,
    bestDay,
    countsByDate,
  };
}

/**
 * Extract chronological score history for a specific chart, returning newest-first
 * entries annotated with signed achievement delta against the immediately preceding play.
 */
export function getChartScoreHistory(
  entries: ArchivedPlayEntry[],
  chart: Pick<SongScore, 'title' | 'difficulty' | 'chartType'>
): ChartHistoryPoint[] {
  const targetKey = songChartKey(chart);
  const matching = entries
    .filter((entry) => songChartKey(entry) === targetKey)
    .sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
      return (a.trackNumber || 0) - (b.trackNumber || 0);
    });

  const chronological: ChartHistoryPoint[] = matching.map((entry, idx) => ({
    entry,
    deltaFromPrevious:
      idx > 0
        ? Number((entry.achievement - matching[idx - 1].achievement).toFixed(4))
        : null,
  }));

  return chronological.reverse();
}
