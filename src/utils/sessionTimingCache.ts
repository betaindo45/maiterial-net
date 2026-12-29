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

export interface FastLateStats {
  fast: number;
  late: number;
  total: number;
  fastPct: number;
  latePct: number;
  ratioText: string;
  lean: 'balanced' | 'fast' | 'late';
  summaryLabel: string;
  compactCardLabel: string;
}

export interface OffsetRecommendation {
  delta: number;
  deltaLabel: string;
  confidence: 'none' | 'low' | 'medium' | 'high';
  mixedConsistency: boolean;
  trackCount: number;
  loadedCount: number;
  excludedCount: number;
  stats: FastLateStats;
  headline: string;
  hint: string;
}

export interface SessionTimingSummary {
  loadedCount: number;
  totalCount: number;
  totalFast: number;
  totalLate: number;
  fastPct: number;
  biasLabel: string;
  stats: FastLateStats;
  offset: OffsetRecommendation;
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

export function computeFastLateStats(fastRaw: number, lateRaw: number): FastLateStats {
  const fast = Math.max(0, Math.round(Number.isFinite(fastRaw) ? fastRaw : 0));
  const late = Math.max(0, Math.round(Number.isFinite(lateRaw) ? lateRaw : 0));
  const total = fast + late;
  if (total === 0) {
    return {
      fast: 0,
      late: 0,
      total: 0,
      fastPct: 50,
      latePct: 50,
      ratioText: '0:0',
      lean: 'balanced',
      summaryLabel: 'Perfect (0 / 0)',
      compactCardLabel: 'F:0 / L:0',
    };
  }

  const fastPct = (fast / total) * 100;
  const latePct = 100 - fastPct;
  const skew = fastPct - 50;
  const lean: FastLateStats['lean'] =
    Math.abs(skew) < 5 ? 'balanced' : skew > 0 ? 'fast' : 'late';

  let ratioText: string;
  let summaryLabel: string;
  if (late === 0) {
    ratioText = `${fast}:0`;
    summaryLabel = 'All Fast';
  } else if (fast === 0) {
    ratioText = `0:${late}`;
    summaryLabel = 'All Late';
  } else if (fast >= late) {
    const r = fast / late;
    ratioText = `${r >= 10 ? Math.round(r) : r.toFixed(1)}:1`;
    summaryLabel = lean === 'balanced' ? `${ratioText} Balanced` : `${ratioText} Fast`;
  } else {
    const r = late / fast;
    ratioText = `1:${r >= 10 ? Math.round(r) : r.toFixed(1)}`;
    summaryLabel = lean === 'balanced' ? `${ratioText} Balanced` : `${ratioText} Late`;
  }

  const compactCardLabel =
    lean === 'balanced'
      ? `F:${fast} / L:${late} (${Math.round(fastPct)}/${Math.round(latePct)})`
      : lean === 'fast'
        ? `F:${fast} / L:${late} (${Math.round(fastPct)}% F)`
        : `F:${fast} / L:${late} (${Math.round(latePct)}% L)`;

  return {
    fast,
    late,
    total,
    fastPct,
    latePct,
    ratioText,
    lean,
    summaryLabel,
    compactCardLabel,
  };
}

export function analyzeTimingOffset(
  records: PlayRecord[],
  timings: Record<string, CachedPlayTiming>,
  options?: { excludeLowAccuracy?: boolean; minAccuracy?: number }
): OffsetRecommendation {
  const excludeLowAccuracy = options?.excludeLowAccuracy ?? true;
  const minAccuracy = options?.minAccuracy ?? 97.0;

  let loadedCount = 0;
  let excludedCount = 0;
  let trackCount = 0;
  let totalFast = 0;
  let totalLate = 0;
  let fastTracks = 0;
  let lateTracks = 0;

  for (const rec of records) {
    const resolved = resolveRecordTiming(rec, timings);
    if (!resolved) continue;
    loadedCount += 1;
    if (excludeLowAccuracy && rec.achievement < minAccuracy) {
      excludedCount += 1;
      continue;
    }
    trackCount += 1;
    totalFast += resolved.fastCount;
    totalLate += resolved.lateCount;
    const sum = resolved.fastCount + resolved.lateCount;
    if (sum >= 4) {
      const pct = (resolved.fastCount / sum) * 100;
      if (pct >= 58) fastTracks += 1;
      else if (pct <= 42) lateTracks += 1;
    }
  }

  const stats = computeFastLateStats(totalFast, totalLate);
  if (trackCount === 0) {
    return {
      delta: 0,
      deltaLabel: '0.0',
      confidence: 'none',
      mixedConsistency: false,
      trackCount: 0,
      loadedCount,
      excludedCount,
      stats,
      headline:
        loadedCount > 0 && excludedCount > 0
          ? `All ${excludedCount} loaded play${excludedCount === 1 ? '' : 's'} below ${minAccuracy}%`
          : 'Load timing to analyze offset',
      hint:
        loadedCount > 0 && excludedCount > 0
          ? 'Turn off the <97% filter or load higher-accuracy plays to estimate offset.'
          : 'Load play timing data to measure your Fast/Late skew.',
    };
  }

  const directionalTracks = fastTracks + lateTracks;
  const mixedConsistency =
    directionalTracks >= 3 &&
    fastTracks >= 1 &&
    lateTracks >= 1 &&
    Math.min(fastTracks, lateTracks) / directionalTracks >= 0.35;

  const skew = stats.fastPct - 50; // positive = Fast, negative = Late
  const absSkew = Math.abs(skew);
  // Conservative 0.1-step calibration capped at +/-0.3 per pass.
  // maimai DX Judge Timing B: more LATE -> positive (+), more FAST -> negative (-).
  const magnitude = absSkew < 5 ? 0 : absSkew < 12 ? 0.1 : absSkew < 22 ? 0.2 : 0.3;
  const delta = magnitude === 0 ? 0 : skew > 0 ? -magnitude : magnitude;
  const deltaLabel = delta === 0 ? '0.0' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`;

  const confidence: OffsetRecommendation['confidence'] =
    trackCount < 2 || stats.total < 15
      ? 'low'
      : trackCount < 4 || stats.total < 40 || mixedConsistency
        ? 'medium'
        : 'high';

  const headline =
    delta === 0 ? 'Balanced (0.0)' : `Try ${deltaLabel} (Timing B)`;

  let hint: string;
  if (stats.total === 0) {
    hint = 'Zero non-critical Fast/Late hits recorded across analyzed plays.';
  } else if (confidence === 'low') {
    hint = `Small sample (${trackCount} play${trackCount === 1 ? '' : 's'}, ${stats.total} hits). Load 2+ plays with 15+ Fast/Late hits for a steady reading.`;
  } else if (mixedConsistency) {
    hint = `Skew splits across charts (${fastTracks} Fast vs ${lateTracks} Late). Check note speed or reading before moving offset.`;
  } else if (delta === 0) {
    hint = `Fast (${Math.round(stats.fastPct)}%) and Late (${Math.round(stats.latePct)}%) are balanced. Keep your current offset.`;
  } else if (delta > 0) {
    hint = `Leaning Late (${Math.round(stats.latePct)}%). Moving Timing B toward + shifts the judgement window later.`;
  } else {
    hint = `Leaning Fast (${Math.round(stats.fastPct)}%). Moving Timing B toward - shifts the judgement window earlier.`;
  }

  return {
    delta,
    deltaLabel,
    confidence,
    mixedConsistency,
    trackCount,
    loadedCount,
    excludedCount,
    stats,
    headline,
    hint,
  };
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

  const stats = computeFastLateStats(totalFast, totalLate);
  const offset = analyzeTimingOffset(records, timings, { excludeLowAccuracy: true });
  let biasLabel = 'Balanced';
  if (stats.total > 0) {
    if (stats.fastPct >= 62) biasLabel = `Leaning Fast (${Math.round(stats.fastPct)}%)`;
    else if (stats.fastPct >= 55) biasLabel = `Slightly Fast (${Math.round(stats.fastPct)}%)`;
    else if (stats.fastPct <= 38) biasLabel = `Leaning Late (${Math.round(stats.latePct)}%)`;
    else if (stats.fastPct <= 45) biasLabel = `Slightly Late (${Math.round(stats.latePct)}%)`;
  }

  return {
    loadedCount,
    totalCount: records.length,
    totalFast,
    totalLate,
    fastPct: stats.fastPct,
    biasLabel,
    stats,
    offset,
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
