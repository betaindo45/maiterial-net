import { useEffect, useState } from 'react';
import type { ChartType, Difficulty, SongDetailInfo } from '../types/maimai.js';

const PLAYCOUNT_STORAGE_KEY = 'mdxm_song_playcounts_v1';
const MAX_CACHED_SONGS = 2500;

export type PlayCountCacheSource = 'live' | 'demo';

export interface CachedSongPlayCount {
  byDifficulty: Partial<Record<Difficulty, number>>;
  lastPlayedByDifficulty?: Partial<Record<Difficulty, string>>;
  total: number;
  lastPlayedAt?: string;
  updatedAt: string;
}

type Listener = (map: Record<string, CachedSongPlayCount>) => void;

const liveListeners = new Set<Listener>();
const demoListeners = new Set<Listener>();
let liveCache: Record<string, CachedSongPlayCount> | null = null;
let demoCache: Record<string, CachedSongPlayCount> = {};

const VALID_DIFFS = new Set<Difficulty>(['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizeStoreKey(rawKey: string): string {
  const sep = rawKey.lastIndexOf('::');
  if (sep <= 0) return rawKey.normalize('NFKC').trim().toLowerCase();
  const titlePart = rawKey.slice(0, sep).normalize('NFKC').trim().toLowerCase();
  const chartPart = rawKey.slice(sep + 2).trim();
  return `${titlePart}::${chartPart}`;
}

export function sanitizeLastPlayedByDifficulty(
  raw: unknown
): Partial<Record<Difficulty, string>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Partial<Record<Difficulty, string>> = {};
  for (const [dk, dv] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_DIFFS.has(dk as Difficulty) || typeof dv !== 'string') continue;
    const trimmed = dv.trim().slice(0, 32);
    if (trimmed) out[dk as Difficulty] = trimmed;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeStore(raw: unknown): Record<string, CachedSongPlayCount> {
  const out: Record<string, CachedSongPlayCount> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [rawKey, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_CACHED_SONGS) break;
    if (!rawKey || FORBIDDEN_KEYS.has(rawKey) || !v || typeof v !== 'object' || Array.isArray(v)) {
      continue;
    }
    const k = normalizeStoreKey(rawKey);
    if (!k || FORBIDDEN_KEYS.has(k)) continue;

    const rec = v as Record<string, unknown>;
    const byDifficulty: Partial<Record<Difficulty, number>> = {};
    if (rec.byDifficulty && typeof rec.byDifficulty === 'object' && !Array.isArray(rec.byDifficulty)) {
      for (const [dk, dv] of Object.entries(rec.byDifficulty as Record<string, unknown>)) {
        if (VALID_DIFFS.has(dk as Difficulty) && typeof dv === 'number' && Number.isFinite(dv) && dv >= 0) {
          byDifficulty[dk as Difficulty] = Math.round(dv);
        }
      }
    }
    const lastPlayedByDifficulty = sanitizeLastPlayedByDifficulty(rec.lastPlayedByDifficulty);
    const total =
      typeof rec.total === 'number' && Number.isFinite(rec.total) && rec.total >= 0
        ? Math.round(rec.total)
        : Object.values(byDifficulty).reduce((a, b) => a + (b || 0), 0);
    const lastPlayedAt =
      typeof rec.lastPlayedAt === 'string' && rec.lastPlayedAt.trim()
        ? rec.lastPlayedAt.trim().slice(0, 32)
        : undefined;
    if (total <= 0 && Object.keys(byDifficulty).length === 0 && !lastPlayedAt && !lastPlayedByDifficulty) {
      continue;
    }
    const entry: CachedSongPlayCount = {
      byDifficulty,
      ...(lastPlayedByDifficulty ? { lastPlayedByDifficulty } : {}),
      total,
      ...(lastPlayedAt ? { lastPlayedAt } : {}),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
    };
    const existing = out[k];
    if (!existing) {
      out[k] = entry;
      count += 1;
    } else if (Date.parse(entry.updatedAt) >= Date.parse(existing.updatedAt)) {
      out[k] = entry;
    }
  }
  return out;
}

function readFromStorage(): Record<string, CachedSongPlayCount> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PLAYCOUNT_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeStore(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeToStorage(map: Record<string, CachedSongPlayCount>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PLAYCOUNT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function notify(source: PlayCountCacheSource): void {
  const snapshot = { ...getAllSongPlayCounts(source) };
  const targets = source === 'demo' ? demoListeners : liveListeners;
  for (const fn of targets) {
    fn(snapshot);
  }
}

export function getSongPlayCountKey(song: { title: string; chartType: ChartType }): string {
  return `${song.title.normalize('NFKC').trim().toLowerCase()}::${song.chartType}`;
}

export function getAllSongPlayCounts(
  source: PlayCountCacheSource = 'live'
): Record<string, CachedSongPlayCount> {
  if (source === 'demo') return demoCache;
  if (!liveCache) liveCache = readFromStorage();
  return liveCache;
}

export function saveSongPlayCount(
  song: { title: string; chartType: ChartType },
  detail: Pick<
    SongDetailInfo,
    'playCountsByDifficulty' | 'totalPlayCount' | 'lastPlayedAt' | 'lastPlayedByDifficulty'
  > & { source?: PlayCountCacheSource }
): void {
  const source: PlayCountCacheSource = detail.source === 'demo' ? 'demo' : 'live';
  const sanitizedLastPlayedByDiff = sanitizeLastPlayedByDifficulty(detail.lastPlayedByDifficulty);
  const lastPlayedAt = detail.lastPlayedAt?.trim() || undefined;
  if (
    detail.totalPlayCount <= 0 &&
    Object.keys(detail.playCountsByDifficulty).length === 0 &&
    !lastPlayedAt &&
    !sanitizedLastPlayedByDiff
  ) {
    return;
  }
  const next = { ...getAllSongPlayCounts(source) };
  const key = getSongPlayCountKey(song);
  if (!(key in next) && Object.keys(next).length >= MAX_CACHED_SONGS) {
    const oldest = Object.keys(next)[0];
    if (oldest) delete next[oldest];
  }
  next[key] = {
    byDifficulty: { ...detail.playCountsByDifficulty },
    ...(sanitizedLastPlayedByDiff ? { lastPlayedByDifficulty: sanitizedLastPlayedByDiff } : {}),
    total: detail.totalPlayCount,
    ...(lastPlayedAt ? { lastPlayedAt } : {}),
    updatedAt: new Date().toISOString(),
  };
  if (source === 'demo') {
    demoCache = next;
  } else {
    liveCache = next;
    writeToStorage(next);
  }
  notify(source);
}

export function replaceAllSongPlayCounts(raw: unknown): void {
  liveCache = sanitizeStore(raw);
  writeToStorage(liveCache);
  notify('live');
}

export function useSongPlayCountCache(source: PlayCountCacheSource = 'live'): {
  counts: Record<string, CachedSongPlayCount>;
  getForSong: (song: { title: string; chartType: ChartType }) => CachedSongPlayCount | undefined;
  save: typeof saveSongPlayCount;
} {
  const [counts, setCounts] = useState<Record<string, CachedSongPlayCount>>(() => ({
    ...getAllSongPlayCounts(source),
  }));

  useEffect(() => {
    setCounts({ ...getAllSongPlayCounts(source) });
    const listener: Listener = (next) => setCounts(next);
    const targets = source === 'demo' ? demoListeners : liveListeners;
    targets.add(listener);
    return () => {
      targets.delete(listener);
    };
  }, [source]);

  return {
    counts,
    getForSong: (song) => counts[getSongPlayCountKey(song)],
    save: saveSongPlayCount,
  };
}
