import type { M3SeedId } from '../theme/m3Theme.js';
import { getGrindQueueKeys, replaceGrindQueue } from './grindQueue.js';
import { getAllChartNotes, replaceAllChartNotes } from './chartNotes.js';
import {
  getAllPlayTimings,
  replaceAllPlayTimings,
  type CachedPlayTiming,
} from './sessionTimingCache.js';
import {
  getAllSongPlayCounts,
  replaceAllSongPlayCounts,
  type CachedSongPlayCount,
} from './songPlayCountCache.js';
import {
  exportAllProgressHistory,
  importAllProgressHistory,
  type PlayerProgressData,
} from './progressHistory.js';
import { saveBlobFile } from '../native/nativeHttp.js';

const MAX_BACKUP_CHARS = 10 * 1024 * 1024;
const VALID_SEEDS = new Set<M3SeedId>(['sky', 'master', 'coral', 'emerald', 'amber']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface BackupPreferences {
  mode?: 'light' | 'dark';
  seedId?: M3SeedId;
  startupAnimationEnabled?: boolean;
}

export interface MaiterialLocalBackup {
  app: 'Maiterial Net';
  kind: 'local-backup';
  version: 1;
  exportedAt: string;
  grindQueue: string[];
  chartNotes: Record<string, string>;
  sessionTiming: Record<string, CachedPlayTiming>;
  songPlayCounts?: Record<string, CachedSongPlayCount>;
  progressHistory: Record<string, PlayerProgressData>;
  preferences: BackupPreferences;
}

export interface ParsedBackupPreview {
  backup: MaiterialLocalBackup;
  summary: {
    grindCount: number;
    notesCount: number;
    timingCount: number;
    historyPlayers: number;
    historySnapshots: number;
  };
}

function cleanPlainObject<T>(raw: unknown): Record<string, T> {
  const out: Record<string, T> = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || FORBIDDEN_KEYS.has(k)) continue;
    out[k] = v as T;
  }
  return out;
}

export function buildLocalBackup(preferences: BackupPreferences): MaiterialLocalBackup {
  return {
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    grindQueue: Array.from(getGrindQueueKeys()),
    chartNotes: { ...getAllChartNotes() },
    sessionTiming: { ...getAllPlayTimings() },
    songPlayCounts: { ...getAllSongPlayCounts() },
    progressHistory: exportAllProgressHistory(),
    preferences: {
      mode: preferences.mode,
      seedId: preferences.seedId,
      startupAnimationEnabled: preferences.startupAnimationEnabled,
    },
  };
}

export async function exportLocalBackupFile(preferences: BackupPreferences): Promise<string> {
  const payload = buildLocalBackup(preferences);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  return saveBlobFile(blob, `maiterial-net-backup-${dateStamp}.json`);
}

export function parseLocalBackupText(rawText: string): ParsedBackupPreview {
  if (!rawText || rawText.length > MAX_BACKUP_CHARS) {
    throw new Error('Backup file is empty or exceeds the 10 MB limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Select a Maiterial Net local backup file.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Unrecognized backup format.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'Maiterial Net' || obj.kind !== 'local-backup') {
    throw new Error('This file is not a Maiterial Net local settings backup.');
  }

  const grindQueue = Array.isArray(obj.grindQueue)
    ? obj.grindQueue.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 200)
    : [];

  const rawNotes = cleanPlainObject<unknown>(obj.chartNotes);
  const chartNotes: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawNotes)) {
    if (typeof v === 'string' && v.trim()) {
      chartNotes[k] = v.trim().slice(0, 160);
    }
  }

  const rawTiming = cleanPlainObject<unknown>(obj.sessionTiming);
  const sessionTiming: Record<string, CachedPlayTiming> = {};
  for (const [k, v] of Object.entries(rawTiming)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const t = v as Record<string, unknown>;
    if (typeof t.fastCount === 'number' && typeof t.lateCount === 'number') {
      sessionTiming[k] = {
        fastCount: Math.max(0, Math.round(t.fastCount)),
        lateCount: Math.max(0, Math.round(t.lateCount)),
        ...(typeof t.maxCombo === 'string' && t.maxCombo ? { maxCombo: t.maxCombo } : {}),
        updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
      };
    }
  }

  const rawHist = cleanPlainObject<unknown>(obj.progressHistory);
  const progressHistory: Record<string, PlayerProgressData> = {};
  let historySnapshots = 0;
  for (const [playerKey, val] of Object.entries(rawHist)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const p = val as Record<string, unknown>;
    if (!Array.isArray(p.snapshots)) continue;
    const validSnaps = p.snapshots.filter(
      (s): s is PlayerProgressData['snapshots'][number] =>
        Boolean(
          s &&
            typeof s === 'object' &&
            typeof (s as Record<string, unknown>).timestamp === 'string' &&
            typeof (s as Record<string, unknown>).totalRating === 'number'
        )
    );
    progressHistory[playerKey] = {
      playerName: typeof p.playerName === 'string' && p.playerName ? p.playerName : playerKey,
      snapshots: validSnaps,
      gains: Array.isArray(p.gains) ? (p.gains as PlayerProgressData['gains']) : [],
    };
    historySnapshots += validSnaps.length;
  }

  const rawPrefs = obj.preferences && typeof obj.preferences === 'object' ? (obj.preferences as Record<string, unknown>) : {};
  const preferences: BackupPreferences = {};
  if (rawPrefs.mode === 'light' || rawPrefs.mode === 'dark') {
    preferences.mode = rawPrefs.mode;
  }
  if (typeof rawPrefs.seedId === 'string' && VALID_SEEDS.has(rawPrefs.seedId as M3SeedId)) {
    preferences.seedId = rawPrefs.seedId as M3SeedId;
  }
  if (typeof rawPrefs.startupAnimationEnabled === 'boolean') {
    preferences.startupAnimationEnabled = rawPrefs.startupAnimationEnabled;
  }

  const rawPlayCounts = cleanPlainObject<unknown>(obj.songPlayCounts);
  const songPlayCounts: Record<string, CachedSongPlayCount> = {};
  for (const [k, v] of Object.entries(rawPlayCounts)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const p = v as Record<string, unknown>;
    if (typeof p.total === 'number' && p.total >= 0) {
      songPlayCounts[k] = {
        byDifficulty:
          p.byDifficulty && typeof p.byDifficulty === 'object' && !Array.isArray(p.byDifficulty)
            ? (p.byDifficulty as CachedSongPlayCount['byDifficulty'])
            : {},
        total: Math.round(p.total),
        ...(typeof p.lastPlayedAt === 'string' && p.lastPlayedAt ? { lastPlayedAt: p.lastPlayedAt } : {}),
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
      };
    }
  }

  const backup: MaiterialLocalBackup = {
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    grindQueue,
    chartNotes,
    sessionTiming,
    songPlayCounts,
    progressHistory,
    preferences,
  };

  return {
    backup,
    summary: {
      grindCount: grindQueue.length,
      notesCount: Object.keys(chartNotes).length,
      timingCount: Object.keys(sessionTiming).length,
      historyPlayers: Object.keys(progressHistory).length,
      historySnapshots,
    },
  };
}

export function applyLocalBackup(
  backup: MaiterialLocalBackup,
  strategy: 'merge' | 'replace'
): BackupPreferences {
  if (strategy === 'replace') {
    replaceGrindQueue(backup.grindQueue);
    replaceAllChartNotes(backup.chartNotes);
    replaceAllPlayTimings(backup.sessionTiming);
    if (backup.songPlayCounts) replaceAllSongPlayCounts(backup.songPlayCounts);
    importAllProgressHistory(backup.progressHistory, 'replace');
  } else {
    const mergedGrind = Array.from(new Set([...getGrindQueueKeys(), ...backup.grindQueue]));
    replaceGrindQueue(mergedGrind);
    replaceAllChartNotes({ ...getAllChartNotes(), ...backup.chartNotes });
    replaceAllPlayTimings({ ...getAllPlayTimings(), ...backup.sessionTiming });
    if (backup.songPlayCounts) {
      replaceAllSongPlayCounts({ ...getAllSongPlayCounts(), ...backup.songPlayCounts });
    }
    importAllProgressHistory(backup.progressHistory, 'merge');
  }
  return backup.preferences;
}
