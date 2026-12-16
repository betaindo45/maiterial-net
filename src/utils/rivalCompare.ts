import type {
  ChartType,
  Difficulty,
  RivalComparisonEntry,
  SongScore,
} from '../types/maimai.js';
import { songChartKey } from './ratingTools.js';

const MAX_RIVAL_JSON_CHARS = 15 * 1024 * 1024;
const VALID_DIFFS = new Set<Difficulty>(['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER']);
const VALID_TYPES = new Set<ChartType>(['DX', 'STD', 'UTAGE']);

export interface ParsedRivalDataset {
  rivalName: string;
  rivalRating?: number;
  exportedAt?: string;
  songs: SongScore[];
}

export interface RivalComparisonSummary {
  sharedCount: number;
  wins: number;
  losses: number;
  draws: number;
  onlyMe: number;
  onlyRival: number;
  avgDiff: number;
}

function sanitizeImportedSong(raw: unknown, idx: number): SongScore | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === 'string' ? r.title.trim() : '';
  const diff = typeof r.difficulty === 'string' && VALID_DIFFS.has(r.difficulty as Difficulty)
    ? (r.difficulty as Difficulty)
    : null;
  const chartType =
    typeof r.chartType === 'string' && VALID_TYPES.has(r.chartType as ChartType)
      ? (r.chartType as ChartType)
      : 'DX';
  const achievement =
    typeof r.achievement === 'number' && Number.isFinite(r.achievement) && r.achievement > 0
      ? r.achievement
      : 0;
  if (!title || !diff || achievement <= 0) return null;

  const level = typeof r.level === 'string' && r.level.trim() ? r.level.trim() : '—';
  const levelValue =
    typeof r.levelValue === 'number' && Number.isFinite(r.levelValue) ? r.levelValue : 0;

  return {
    id: `rival-${idx}-${title}-${diff}-${chartType}`,
    title,
    genre: typeof r.genre === 'string' && r.genre ? r.genre : 'maimai',
    difficulty: diff,
    diffIndex:
      diff === 'Basic' ? 0 : diff === 'Advanced' ? 1 : diff === 'Expert' ? 2 : diff === 'Master' ? 3 : 4,
    chartType,
    level,
    levelValue,
    achievement,
    rank: typeof r.rank === 'string' ? (r.rank as SongScore['rank']) : 'None',
    fc: typeof r.fc === 'string' ? (r.fc as SongScore['fc']) : '',
    fs: typeof r.fs === 'string' ? (r.fs as SongScore['fs']) : '',
    dxScore: typeof r.dxScore === 'number' && Number.isFinite(r.dxScore) ? r.dxScore : 0,
    dxScoreMax: typeof r.dxScoreMax === 'number' && Number.isFinite(r.dxScoreMax) ? r.dxScoreMax : 0,
    dxStars: typeof r.dxStars === 'number' && Number.isFinite(r.dxStars) ? r.dxStars : 0,
    rating: typeof r.rating === 'number' && Number.isFinite(r.rating) ? r.rating : 0,
    jacketUrl: typeof r.jacketUrl === 'string' ? r.jacketUrl : undefined,
  };
}

/**
 * Parse a Maiterial Net exported JSON file (Full Backup or B50 Backup) for offline/cross-region rival compare.
 */
export function parseRivalJsonText(rawText: string, fallbackName = 'Imported Rival'): ParsedRivalDataset {
  if (!rawText || rawText.length > MAX_RIVAL_JSON_CHARS) {
    throw new Error('Rival JSON file is empty or exceeds the 15 MB limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Export a Full Backup (JSON) or B50 JSON from Maiterial Net.');
  }

  let rawList: unknown[] = [];
  let rivalName = fallbackName;
  let rivalRating: number | undefined;
  let exportedAt: string | undefined;

  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.exportedAt === 'string') exportedAt = obj.exportedAt;
    if (obj.profile && typeof obj.profile === 'object') {
      const p = obj.profile as Record<string, unknown>;
      if (typeof p.name === 'string' && p.name.trim()) rivalName = p.name.trim().slice(0, 32);
      if (typeof p.rating === 'number' && Number.isFinite(p.rating)) rivalRating = p.rating;
    }
    if (Array.isArray(obj.songs) && obj.songs.length > 0) {
      rawList = obj.songs;
    } else if (obj.rating && typeof obj.rating === 'object') {
      const rt = obj.rating as Record<string, unknown>;
      const newSongs = Array.isArray(rt.newSongs) ? rt.newSongs : [];
      const oldSongs = Array.isArray(rt.oldSongs) ? rt.oldSongs : [];
      rawList = [...newSongs, ...oldSongs];
      if (!rivalRating && typeof rt.totalRating === 'number') {
        rivalRating = rt.totalRating;
      }
    }
  }

  const dedup = new Map<string, SongScore>();
  for (let i = 0; i < rawList.length; i++) {
    const clean = sanitizeImportedSong(rawList[i], i);
    if (!clean) continue;
    const key = songChartKey(clean);
    const prev = dedup.get(key);
    if (!prev || clean.achievement > prev.achievement) {
      dedup.set(key, clean);
    }
  }

  const songs = Array.from(dedup.values());
  if (songs.length === 0) {
    throw new Error('No playable song scores found in that JSON file.');
  }

  return { rivalName, rivalRating, exportedAt, songs };
}

export function compareSongsWithRival(
  mySongs: SongScore[],
  rivalSongs: SongScore[]
): RivalComparisonEntry[] {
  const myMap = new Map<string, SongScore>();
  for (const s of mySongs) {
    if (s.isUnplayed || s.achievement <= 0) continue;
    const key = songChartKey(s);
    const prev = myMap.get(key);
    if (!prev || s.achievement > prev.achievement) myMap.set(key, s);
  }

  const rivalMap = new Map<string, SongScore>();
  for (const s of rivalSongs) {
    if (s.isUnplayed || s.achievement <= 0) continue;
    const key = songChartKey(s);
    const prev = rivalMap.get(key);
    if (!prev || s.achievement > prev.achievement) rivalMap.set(key, s);
  }

  const allKeys = new Set<string>([...myMap.keys(), ...rivalMap.keys()]);
  const entries: RivalComparisonEntry[] = [];

  for (const key of allKeys) {
    const me = myMap.get(key);
    const rv = rivalMap.get(key);
    const base = me || rv;
    if (!base) continue;

    const myAch = me ? me.achievement : null;
    const rivalAch = rv ? rv.achievement : null;
    let outcome: RivalComparisonEntry['outcome'];
    let diff: number | null = null;
    if (myAch !== null && rivalAch !== null) {
      diff = Number((myAch - rivalAch).toFixed(4));
      outcome = Math.abs(diff) < 0.00005 ? 'draw' : diff > 0 ? 'win' : 'lose';
    } else if (myAch !== null) {
      outcome = 'only-me';
    } else {
      outcome = 'only-rival';
    }

    entries.push({
      id: `cmp-${key}`,
      title: base.title,
      genre: base.genre,
      difficulty: base.difficulty,
      chartType: base.chartType,
      level: base.level,
      levelValue: base.levelValue,
      myAchievement: myAch,
      rivalAchievement: rivalAch,
      diff,
      outcome,
      jacketUrl: me?.jacketUrl || rv?.jacketUrl,
    });
  }

  return entries.sort((a, b) => b.levelValue - a.levelValue || a.title.localeCompare(b.title));
}

export function summarizeRivalComparison(entries: RivalComparisonEntry[]): RivalComparisonSummary {
  let sharedCount = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let onlyMe = 0;
  let onlyRival = 0;
  let diffSum = 0;

  for (const e of entries) {
    if (e.outcome === 'win') {
      wins += 1;
      sharedCount += 1;
      diffSum += e.diff || 0;
    } else if (e.outcome === 'lose') {
      losses += 1;
      sharedCount += 1;
      diffSum += e.diff || 0;
    } else if (e.outcome === 'draw') {
      draws += 1;
      sharedCount += 1;
    } else if (e.outcome === 'only-me') {
      onlyMe += 1;
    } else {
      onlyRival += 1;
    }
  }

  return {
    sharedCount,
    wins,
    losses,
    draws,
    onlyMe,
    onlyRival,
    avgDiff: sharedCount > 0 ? diffSum / sharedCount : 0,
  };
}
