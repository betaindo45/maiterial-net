import { useEffect, useState } from 'react';
import type { PlayRecord } from '../types/maimai.js';

const SESSION_TIMING_STORAGE_KEY = 'mdxm_session_timing_v1';
const MAX_CACHED_TIMINGS = 300;

export interface CachedPlayTiming {
  fastCount: number;
  lateCount: number;
  maxCombo?: string;
  updatedAt: string;
}

export interface SessionTimingTrackPoint {
  id: string;
  title: string;
  trackNumber: number;
  fast: number;
  late: number;
  fastPct: number;
}

export interface SessionTimingSummary {
  loadedCount: number;
  totalCount: number;
  totalFast: number;
  totalLate: number;
  fastPct: number;
  biasLabel: string;
  tracks: SessionTimingTrackPoint[];
}

type Listener = (map: Record<string, CachedPlayTiming>) => void;

const listeners = new Set<Listener>();
let cache: Record<string, CachedPlayTiming> | null = null;

function sanitizeStore(raw: unknown): Record<string, CachedPlayTiming> {
  const out: Record<string, CachedPlayTiming> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_CACHED_TIMINGS) break;
    if (!k || !v || typeof v !== 'object') continue;
    const rec = v as Record<string, unknown>;
    const fastCount = typeof rec.fastCount === 'number' && Number.isFinite(rec.fastCount) ? Math.max(0, Math.round(rec.fastCount)) : -1;
    const lateCount = typeof rec.lateCount === 'number' && Number.isFinite(rec.lateCount) ? Math.max(0, Math.round(rec.lateCount)) : -1;
    if (fastCount < 0 || lateCount < 0) continue;
    out[k] = {
      fastCount,
      lateCount,
      ...(typeof rec.maxCombo === 'string' && rec.maxCombo ? { maxCombo: rec.maxCombo } : {}),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
    };
    count += 1;
  }
  return out;
}

function readFromStorage(): Record<string, CachedPlayTiming> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SESSION_TIMING_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeStore(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeToStorage(map: Record<string, CachedPlayTiming>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SESSION_TIMING_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function notify(): void {
  const snapshot = { ...getAllPlayTimings() };
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function getPlayTimingKey(
  rec: Pick<PlayRecord, 'playedAt' | 'title' | 'difficulty' | 'achievement'>
): string {
  return `${rec.playedAt || ''}::${rec.title}::${rec.difficulty}::${rec.achievement.toFixed(4)}`;
}

export function getAllPlayTimings(): Record<string, CachedPlayTiming> {
  if (!cache) cache = readFromStorage();
  return cache;
}

export function savePlayTiming(
  rec: Pick<PlayRecord, 'playedAt' | 'title' | 'difficulty' | 'achievement'>,
  detail: { fastCount?: number; lateCount?: number; maxCombo?: string }
): void {
  if (typeof detail.fastCount !== 'number' || typeof detail.lateCount !== 'number') return;
  const next = { ...getAllPlayTimings() };
  const key = getPlayTimingKey(rec);
  if (!(key in next) && Object.keys(next).length >= MAX_CACHED_TIMINGS) {
    const oldest = Object.keys(next)[0];
    if (oldest) delete next[oldest];
  }
  next[key] = {
    fastCount: Math.max(0, Math.round(detail.fastCount)),
    lateCount: Math.max(0, Math.round(detail.lateCount)),
    ...(detail.maxCombo ? { maxCombo: detail.maxCombo } : {}),
    updatedAt: new Date().toISOString(),
  };
  cache = next;
  writeToStorage(next);
  notify();
}

export function replaceAllPlayTimings(raw: unknown): void {
  cache = sanitizeStore(raw);
  writeToStorage(cache);
  notify();
}

export function resolveRecordTiming(
  rec: PlayRecord,
  timings: Record<string, CachedPlayTiming>
): { fastCount: number; lateCount: number } | null {
  if (typeof rec.fastCount === 'number' && typeof rec.lateCount === 'number') {
    return { fastCount: rec.fastCount, lateCount: rec.lateCount };
  }
  const hit = timings[getPlayTimingKey(rec)];
  if (hit) {
    return { fastCount: hit.fastCount, lateCount: hit.lateCount };
  }
  return null;
}

export function summarizeSessionTiming(
  records: PlayRecord[],
  timings: Record<string, CachedPlayTiming>
): SessionTimingSummary {
  let loadedCount = 0;
  let totalFast = 0;
  let totalLate = 0;
  const tracks: SessionTimingTrackPoint[] = [];

  // Reverse so chronological order runs oldest -> newest within the session
  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    const resolved = resolveRecordTiming(rec, timings);
    if (!resolved) continue;
    loadedCount += 1;
    totalFast += resolved.fastCount;
    totalLate += resolved.lateCount;
    const sum = resolved.fastCount + resolved.lateCount;
    tracks.push({
      id: rec.id,
      title: rec.title,
      trackNumber: rec.trackNumber,
      fast: resolved.fastCount,
      late: resolved.lateCount,
      fastPct: sum > 0 ? (resolved.fastCount / sum) * 100 : 50,
    });
  }

  const grandTotal = totalFast + totalLate;
  const fastPct = grandTotal > 0 ? (totalFast / grandTotal) * 100 : 50;
  let biasLabel = 'Balanced';
  if (grandTotal > 0) {
    if (fastPct >= 62) biasLabel = `Leaning Fast (${Math.round(fastPct)}%)`;
    else if (fastPct >= 55) biasLabel = `Slightly Fast (${Math.round(fastPct)}%)`;
    else if (fastPct <= 38) biasLabel = `Leaning Late (${Math.round(100 - fastPct)}%)`;
    else if (fastPct <= 45) biasLabel = `Slightly Late (${Math.round(100 - fastPct)}%)`;
  }

  return {
    loadedCount,
    totalCount: records.length,
    totalFast,
    totalLate,
    fastPct,
    biasLabel,
    tracks,
  };
}

export function useSessionTimingCache(): {
  timings: Record<string, CachedPlayTiming>;
  save: typeof savePlayTiming;
} {
  const [timings, setTimings] = useState<Record<string, CachedPlayTiming>>(() => ({
    ...getAllPlayTimings(),
  }));

  useEffect(() => {
    const listener: Listener = (next) => setTimings(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return { timings, save: savePlayTiming };
}
