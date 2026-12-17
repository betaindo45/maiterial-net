import type { ChartType, Difficulty, PlayerProfile, RatingBreakdown, SongScore } from '../types/maimai';

const HISTORY_STORAGE_KEY = 'mdxm_progress_history_v1';
const MAX_SNAPSHOTS_PER_PLAYER = 60;
const MAX_GAINS_PER_PLAYER = 40;

export interface CompactChartEntry {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
  level: string;
  achievement: number;
  rating: number;
}

export interface RatingSnapshot {
  timestamp: string;
  totalRating: number;
  newTotal: number;
  oldTotal: number;
  playCount: number;
  b50: Record<string, CompactChartEntry>;
}

export interface ProgressGainItem {
  id: string;
  timestamp: string;
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
  level: string;
  prevAchievement?: number;
  newAchievement: number;
  prevRating?: number;
  newRating: number;
  kind: 'new_b50' | 'pb_up';
}

export interface PlayerProgressData {
  playerName: string;
  snapshots: RatingSnapshot[];
  gains: ProgressGainItem[];
}

type ProgressStore = Record<string, PlayerProgressData>;

function chartKey(song: SongScore): string {
  return `${song.title}::${song.difficulty}::${song.chartType}`;
}

function readStore(): ProgressStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ProgressStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: ProgressStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage quota full — trim oldest snapshots and retry once
    try {
      for (const key of Object.keys(store)) {
        store[key].snapshots = store[key].snapshots.slice(-20);
        store[key].gains = store[key].gains.slice(0, 20);
      }
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore
    }
  }
}

function buildCompactB50(rating: RatingBreakdown): Record<string, CompactChartEntry> {
  const map: Record<string, CompactChartEntry> = {};
  for (const s of [...rating.newSongs, ...rating.oldSongs]) {
    map[chartKey(s)] = {
      title: s.title,
      difficulty: s.difficulty,
      chartType: s.chartType,
      level: s.level,
      achievement: s.achievement,
      rating: s.rating,
    };
  }
  return map;
}

export function loadProgressHistory(playerName: string): PlayerProgressData {
  const cleanName = playerName.trim() || 'PLAYER';
  const store = readStore();
  return (
    store[cleanName] || {
      playerName: cleanName,
      snapshots: [],
      gains: [],
    }
  );
}

export function clearProgressHistory(playerName: string): void {
  const cleanName = playerName.trim() || 'PLAYER';
  const store = readStore();
  delete store[cleanName];
  writeStore(store);
}

export function exportAllProgressHistory(): Record<string, PlayerProgressData> {
  return readStore();
}

export function importAllProgressHistory(
  incoming: Record<string, PlayerProgressData>,
  strategy: 'merge' | 'replace'
): void {
  const base: ProgressStore = strategy === 'merge' ? readStore() : {};
  for (const [playerKey, data] of Object.entries(incoming)) {
    if (!playerKey || playerKey === '__proto__' || playerKey === 'constructor' || playerKey === 'prototype') {
      continue;
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.snapshots)) continue;
    if (strategy === 'replace' || !base[playerKey]) {
      base[playerKey] = {
        playerName: typeof data.playerName === 'string' && data.playerName ? data.playerName : playerKey,
        snapshots: data.snapshots.slice(-MAX_SNAPSHOTS_PER_PLAYER),
        gains: Array.isArray(data.gains) ? data.gains.slice(0, MAX_GAINS_PER_PLAYER) : [],
      };
      continue;
    }

    // Merge snapshots deduplicated by timestamp, sorted oldest -> newest
    const snapMap = new Map<string, RatingSnapshot>();
    for (const s of base[playerKey].snapshots) snapMap.set(s.timestamp, s);
    for (const s of data.snapshots) {
      if (s && typeof s.timestamp === 'string' && typeof s.totalRating === 'number') {
        snapMap.set(s.timestamp, s);
      }
    }
    const mergedSnaps = Array.from(snapMap.values())
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .slice(-MAX_SNAPSHOTS_PER_PLAYER);

    const gainMap = new Map<string, ProgressGainItem>();
    for (const g of base[playerKey].gains) gainMap.set(g.id, g);
    for (const g of Array.isArray(data.gains) ? data.gains : []) {
      if (g && typeof g.id === 'string') gainMap.set(g.id, g);
    }
    const mergedGains = Array.from(gainMap.values())
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, MAX_GAINS_PER_PLAYER);

    base[playerKey] = {
      playerName: base[playerKey].playerName || playerKey,
      snapshots: mergedSnaps,
      gains: mergedGains,
    };
  }
  writeStore(base);
}

export function recordProgressSnapshot(
  profile: PlayerProfile,
  rating: RatingBreakdown
): PlayerProgressData {
  const cleanName = profile.name.trim() || 'PLAYER';
  const store = readStore();
  const current: PlayerProgressData = store[cleanName] || {
    playerName: cleanName,
    snapshots: [],
    gains: [],
  };

  if (profile.source !== 'live' || rating.totalRating <= 0) {
    return current;
  }

  const nowIso = new Date().toISOString();
  const nextB50 = buildCompactB50(rating);
  const prev = current.snapshots[current.snapshots.length - 1];

  if (!prev) {
    current.snapshots.push({
      timestamp: nowIso,
      totalRating: rating.totalRating,
      newTotal: rating.newTotal,
      oldTotal: rating.oldTotal,
      playCount: profile.playCount || 0,
      b50: nextB50,
    });
    store[cleanName] = current;
    writeStore(store);
    return current;
  }

  const newGains: ProgressGainItem[] = [];
  for (const [key, entry] of Object.entries(nextB50)) {
    const oldEntry = prev.b50[key];
    if (!oldEntry) {
      newGains.push({
        id: `${nowIso}:${key}`,
        timestamp: nowIso,
        title: entry.title,
        difficulty: entry.difficulty,
        chartType: entry.chartType,
        level: entry.level,
        newAchievement: entry.achievement,
        newRating: entry.rating,
        kind: 'new_b50',
      });
    } else if (entry.achievement > oldEntry.achievement + 0.00005 || entry.rating > oldEntry.rating) {
      newGains.push({
        id: `${nowIso}:${key}`,
        timestamp: nowIso,
        title: entry.title,
        difficulty: entry.difficulty,
        chartType: entry.chartType,
        level: entry.level,
        prevAchievement: oldEntry.achievement,
        newAchievement: entry.achievement,
        prevRating: oldEntry.rating,
        newRating: entry.rating,
        kind: 'pb_up',
      });
    }
  }

  const changed =
    rating.totalRating !== prev.totalRating ||
    rating.newTotal !== prev.newTotal ||
    rating.oldTotal !== prev.oldTotal ||
    (profile.playCount || 0) !== prev.playCount ||
    newGains.length > 0;

  if (!changed) {
    return current;
  }

  current.snapshots.push({
    timestamp: nowIso,
    totalRating: rating.totalRating,
    newTotal: rating.newTotal,
    oldTotal: rating.oldTotal,
    playCount: profile.playCount || 0,
    b50: nextB50,
  });
  if (current.snapshots.length > MAX_SNAPSHOTS_PER_PLAYER) {
    current.snapshots = current.snapshots.slice(-MAX_SNAPSHOTS_PER_PLAYER);
  }

  if (newGains.length > 0) {
    current.gains = [...newGains, ...current.gains].slice(0, MAX_GAINS_PER_PLAYER);
  }

  store[cleanName] = current;
  writeStore(store);
  return current;
}

export function getLatestRatingDelta(history: PlayerProgressData): {
  delta: number;
  sinceFirst: number;
  snapshotCount: number;
} {
  const snaps = history.snapshots;
  if (snaps.length < 2) {
    return { delta: 0, sinceFirst: 0, snapshotCount: snaps.length };
  }
  const latest = snaps[snaps.length - 1];
  const prev = snaps[snaps.length - 2];
  const first = snaps[0];
  return {
    delta: latest.totalRating - prev.totalRating,
    sinceFirst: latest.totalRating - first.totalRating,
    snapshotCount: snaps.length,
  };
}
