import type { ChartType, PlayRecord, RatingBreakdown, ServerId, SongScore } from '../types/maimai.js';
import {
  getSongPlayCountKey,
  type CachedSongPlayCount,
} from './songPlayCountCache.js';
import {
  resolveRecordTiming,
  type CachedPlayTiming,
} from './sessionTimingCache.js';
import { findMatchingSongIdx } from './playCardStats.js';

export type FullSyncSectionId =
  | 'profile'
  | 'rating'
  | 'records'
  | 'songs'
  | 'events'
  | 'album'
  | 'shop'
  | 'circle'
  | 'friends'
  | 'collections'
  | 'options';

export type FullSyncStepId = FullSyncSectionId | 'timing' | 'song_details';

export type FullSyncStepStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed';

export type PlayCountsSyncScope = 'off' | 'b50_recent' | 'all';

export interface FullSyncPreferences {
  includeTiming: boolean;
  playCountsScope: PlayCountsSyncScope;
  forceRefreshCached: boolean;
}

export interface FullSyncStepState {
  id: FullSyncStepId;
  label: string;
  status: FullSyncStepStatus;
  detail?: string;
  error?: string;
  done?: number;
  total?: number;
}

export interface FullSyncRunMeta {
  completedAt: string;
  serverId?: ServerId;
  playerName?: string;
  sectionsSynced: number;
  timingSynced: number;
  songDetailsSynced: number;
  failedCount: number;
}

export interface SongDetailSyncTarget {
  key: string;
  idx: string;
  title: string;
  chartType: ChartType;
  priority: 'recent' | 'b50' | 'library';
}

export const FULL_SYNC_SECTIONS: ReadonlyArray<{ id: FullSyncSectionId; label: string }> = [
  { id: 'profile', label: 'Player Profile' },
  { id: 'rating', label: 'B50 Rating' },
  { id: 'records', label: 'Recent Plays' },
  { id: 'songs', label: 'All Song Scores' },
  { id: 'events', label: 'Events & Chihos' },
  { id: 'album', label: 'Photo Album' },
  { id: 'shop', label: 'maimai Mile Shop' },
  { id: 'circle', label: 'Circle' },
  { id: 'friends', label: 'Friends' },
  { id: 'collections', label: 'Collections & Tour' },
  { id: 'options', label: 'Options & Favorites' },
];

export const DEFAULT_FULL_SYNC_PREFS: FullSyncPreferences = {
  includeTiming: true,
  playCountsScope: 'b50_recent',
  forceRefreshCached: false,
};

const PREFS_STORAGE_KEY = 'mdxm_full_sync_prefs_v1';
const META_STORAGE_KEY = 'mdxm_full_sync_meta_v1';

export function loadFullSyncPrefs(): FullSyncPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_FULL_SYNC_PREFS };
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FULL_SYNC_PREFS };
    const parsed = JSON.parse(raw) as Partial<FullSyncPreferences>;
    const scope =
      parsed.playCountsScope === 'off' ||
      parsed.playCountsScope === 'b50_recent' ||
      parsed.playCountsScope === 'all'
        ? parsed.playCountsScope
        : DEFAULT_FULL_SYNC_PREFS.playCountsScope;
    return {
      includeTiming:
        typeof parsed.includeTiming === 'boolean'
          ? parsed.includeTiming
          : DEFAULT_FULL_SYNC_PREFS.includeTiming,
      playCountsScope: scope,
      forceRefreshCached:
        typeof parsed.forceRefreshCached === 'boolean'
          ? parsed.forceRefreshCached
          : DEFAULT_FULL_SYNC_PREFS.forceRefreshCached,
    };
  } catch {
    return { ...DEFAULT_FULL_SYNC_PREFS };
  }
}

export function saveFullSyncPrefs(prefs: FullSyncPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadLastFullSyncMeta(): FullSyncRunMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FullSyncRunMeta;
    return parsed && typeof parsed.completedAt === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastFullSyncMeta(meta: FullSyncRunMeta): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function createInitialSyncSteps(prefs: FullSyncPreferences): FullSyncStepState[] {
  const steps: FullSyncStepState[] = FULL_SYNC_SECTIONS.map((s) => ({
    id: s.id,
    label: s.label,
    status: 'pending',
  }));
  if (prefs.includeTiming) {
    steps.push({
      id: 'timing',
      label: 'Playlog FAST/LATE Timing',
      status: 'pending',
    });
  }
  if (prefs.playCountsScope !== 'off') {
    steps.push({
      id: 'song_details',
      label:
        prefs.playCountsScope === 'all'
          ? 'Full Library Play Counts & Last Played'
          : 'B50 & Recent Play Counts & Last Played',
      status: 'pending',
    });
  }
  return steps;
}

export function buildTimingSyncTargets(
  records: ReadonlyArray<PlayRecord>,
  timingCache: Record<string, CachedPlayTiming>,
  forceRefresh = false
): PlayRecord[] {
  const seenIdx = new Set<string>();
  const out: PlayRecord[] = [];
  for (const rec of records) {
    const idx = typeof rec.idx === 'string' ? rec.idx.trim() : '';
    if (!idx || seenIdx.has(idx)) continue;
    seenIdx.add(idx);
    if (!forceRefresh && resolveRecordTiming(rec, timingCache)) continue;
    out.push(rec);
  }
  return out;
}

function hasCompleteCachedSongDetail(entry?: CachedSongPlayCount): boolean {
  if (!entry) return false;
  const hasCounts = entry.total > 0 || Object.keys(entry.byDifficulty || {}).length > 0;
  const hasPerDiffDates = Boolean(
    entry.lastPlayedByDifficulty && Object.keys(entry.lastPlayedByDifficulty).length > 0
  );
  return hasCounts && hasPerDiffDates;
}

export function buildSongDetailSyncTargets(params: {
  scope: PlayCountsSyncScope;
  songs: ReadonlyArray<SongScore>;
  rating?: RatingBreakdown | null;
  records?: ReadonlyArray<PlayRecord>;
  playCountCache: Record<string, CachedSongPlayCount>;
  forceRefresh?: boolean;
}): SongDetailSyncTarget[] {
  const { scope, songs, rating, records = [], playCountCache, forceRefresh = false } = params;
  if (scope === 'off') return [];

  const lookupPool: SongScore[] = [];
  const addPool = (list?: ReadonlyArray<SongScore>) => {
    if (!list) return;
    for (const s of list) {
      if (!s.isUnplayed) lookupPool.push(s);
    }
  };
  addPool(songs);
  addPool(rating?.newSongs);
  addPool(rating?.oldSongs);

  const recentKeys = new Set<string>();
  const targetsByKey = new Map<string, SongDetailSyncTarget>();

  const consider = (
    song: { title: string; chartType: ChartType; idx?: string },
    priority: 'recent' | 'b50' | 'library',
    alwaysRefresh = false
  ) => {
    const idx = typeof song.idx === 'string' ? song.idx.trim() : '';
    if (!idx) return;
    const key = getSongPlayCountKey(song);
    if (targetsByKey.has(key)) return;
    if (!forceRefresh && !alwaysRefresh && hasCompleteCachedSongDetail(playCountCache[key])) {
      return;
    }
    targetsByKey.set(key, {
      key,
      idx,
      title: song.title,
      chartType: song.chartType,
      priority,
    });
  };

  // Priority 1: Songs appearing in Recent Plays (always refreshed so counts & lastPlayed stay current)
  for (const rec of records) {
    const key = getSongPlayCountKey(rec);
    recentKeys.add(key);
    const matchedIdx = findMatchingSongIdx(rec, lookupPool);
    if (!matchedIdx) continue;
    const matchedSong = lookupPool.find((s) => s.idx === matchedIdx);
    consider(
      {
        title: matchedSong?.title || rec.title,
        chartType: rec.chartType,
        idx: matchedIdx,
      },
      'recent',
      true
    );
  }

  // Priority 2: B50 songs (New B15 + Old B35)
  const b50List = [...(rating?.newSongs || []), ...(rating?.oldSongs || [])];
  for (const song of b50List) {
    if (song.isUnplayed) continue;
    const idx = song.idx || findMatchingSongIdx(song, lookupPool);
    const key = getSongPlayCountKey(song);
    consider({ title: song.title, chartType: song.chartType, idx }, 'b50', recentKeys.has(key));
  }

  // Priority 3: Remaining played library songs (only in Full Library mode)
  if (scope === 'all') {
    for (const song of songs) {
      if (song.isUnplayed) continue;
      const key = getSongPlayCountKey(song);
      consider(
        { title: song.title, chartType: song.chartType, idx: song.idx },
        'library',
        recentKeys.has(key)
      );
    }
  }

  return Array.from(targetsByKey.values());
}

export function estimateSyncDurationSec(params: {
  pendingSections: number;
  timingTargets: number;
  songTargets: number;
  isDemo?: boolean;
}): number {
  if (params.isDemo) {
    return Math.max(1, Math.min(3, Math.ceil((params.pendingSections + params.songTargets) / 40)));
  }
  const sec =
    params.pendingSections * 1.2 + params.timingTargets * 0.45 + params.songTargets * 0.48;
  return Math.max(1, Math.round(sec));
}

export function formatEtaLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 5s';
  if (seconds < 60) return `~${Math.max(1, Math.round(seconds))}s`;
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return rem >= 10 ? `~${mins}m ${rem}s` : `~${mins}m`;
}
