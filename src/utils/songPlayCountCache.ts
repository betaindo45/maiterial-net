import { useEffect, useState } from 'react';
import type { ChartType, Difficulty, SongDetailInfo } from '../types/maimai.js';

const PLAYCOUNT_STORAGE_KEY = 'mdxm_song_playcounts_v1';
const MAX_CACHED_SONGS = 600;

export interface CachedSongPlayCount {
  byDifficulty: Partial<Record<Difficulty, number>>;
  total: number;
  lastPlayedAt?: string;
  updatedAt: string;
}

type Listener = (map: Record<string, CachedSongPlayCount>) => void;

const listeners = new Set<Listener>();
let cache: Record<string, CachedSongPlayCount> | null = null;

const VALID_DIFFS = new Set<Difficulty>(['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeStore(raw: unknown): Record<string, CachedSongPlayCount> {
  const out: Record<string, CachedSongPlayCount> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_CACHED_SONGS) break;
    if (!k || FORBIDDEN_KEYS.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const rec = v as Record<string, unknown>;
    const byDifficulty: Partial<Record<Difficulty, number>> = {};
    if (rec.byDifficulty && typeof rec.byDifficulty === 'object' && !Array.isArray(rec.byDifficulty)) {
      for (const [dk, dv] of Object.entries(rec.byDifficulty as Record<string, unknown>)) {
        if (VALID_DIFFS.has(dk as Difficulty) && typeof dv === 'number' && Number.isFinite(dv) && dv >= 0) {
          byDifficulty[dk as Difficulty] = Math.round(dv);
        }
      }
    }
    const total =
      typeof rec.total === 'number' && Number.isFinite(rec.total) && rec.total >= 0
        ? Math.round(rec.total)
        : Object.values(byDifficulty).reduce((a, b) => a + (b || 0), 0);
    if (total <= 0 && Object.keys(byDifficulty).length === 0) continue;
    out[k] = {
      byDifficulty,
      total,
      ...(typeof rec.lastPlayedAt === 'string' && rec.lastPlayedAt ? { lastPlayedAt: rec.lastPlayedAt } : {}),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
    };
    count += 1;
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

function notify(): void {
  const snapshot = { ...getAllSongPlayCounts() };
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function getSongPlayCountKey(song: { title: string; chartType: ChartType }): string {
  return `${song.title.trim().toLowerCase()}::${song.chartType}`;
}

export function getAllSongPlayCounts(): Record<string, CachedSongPlayCount> {
  if (!cache) cache = readFromStorage();
  return cache;
}

export function saveSongPlayCount(
  song: { title: string; chartType: ChartType },
  detail: Pick<SongDetailInfo, 'playCountsByDifficulty' | 'totalPlayCount' | 'lastPlayedAt'>
): void {
  if (detail.totalPlayCount <= 0 && Object.keys(detail.playCountsByDifficulty).length === 0) {
    return;
  }
  const next = { ...getAllSongPlayCounts() };
  const key = getSongPlayCountKey(song);
  if (!(key in next) && Object.keys(next).length >= MAX_CACHED_SONGS) {
    const oldest = Object.keys(next)[0];
    if (oldest) delete next[oldest];
  }
  next[key] = {
    byDifficulty: { ...detail.playCountsByDifficulty },
    total: detail.totalPlayCount,
    ...(detail.lastPlayedAt ? { lastPlayedAt: detail.lastPlayedAt } : {}),
    updatedAt: new Date().toISOString(),
  };
  cache = next;
  writeToStorage(next);
  notify();
}

export function replaceAllSongPlayCounts(raw: unknown): void {
  cache = sanitizeStore(raw);
  writeToStorage(cache);
  notify();
}

export function useSongPlayCountCache(): {
  counts: Record<string, CachedSongPlayCount>;
  getForSong: (song: { title: string; chartType: ChartType }) => CachedSongPlayCount | undefined;
  save: typeof saveSongPlayCount;
} {
  const [counts, setCounts] = useState<Record<string, CachedSongPlayCount>>(() => ({
    ...getAllSongPlayCounts(),
  }));

  useEffect(() => {
    const listener: Listener = (next) => setCounts(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    counts,
    getForSong: (song) => counts[getSongPlayCountKey(song)],
    save: saveSongPlayCount,
  };
}
