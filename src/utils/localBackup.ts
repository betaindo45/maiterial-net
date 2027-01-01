import type { M3SeedId } from '../theme/m3Theme.js';
import {
  DEFAULT_GRIND_FOLDER_ID,
  getAllSongFolders,
  getGrindQueueKeys,
  replaceAllSongFolders,
  replaceGrindQueue,
  type SongFolder,
} from './grindQueue.js';
import {
  getAllCustomSongAliases,
  replaceAllCustomSongAliases,
} from './songAliases.js';
import { getAllChartNotes, replaceAllChartNotes } from './chartNotes.js';
import {
  getAllPlayTimings,
  replaceAllPlayTimings,
  type CachedPlayTiming,
} from './sessionTimingCache.js';
import {
  getAllSongPlayCounts,
  replaceAllSongPlayCounts,
  sanitizeLastPlayedByDifficulty,
  type CachedSongPlayCount,
} from './songPlayCountCache.js';
import {
  exportAllProgressHistory,
  importAllProgressHistory,
  type PlayerProgressData,
} from './progressHistory.js';
import {
  exportAllPlaylogArchives,
  importAllPlaylogArchives,
  type ArchivedPlayEntry,
  type PlaylogArchiveStore,
} from './playlogArchive.js';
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
  songFolders?: SongFolder[];
  songAliases?: Record<string, string[]>;
  chartNotes: Record<string, string>;
  sessionTiming: Record<string, CachedPlayTiming>;
  songPlayCounts?: Record<string, CachedSongPlayCount>;
  playlogArchive?: PlaylogArchiveStore;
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
    archivedPlays: number;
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
    songFolders: getAllSongFolders().map((f) => ({ ...f, charts: [...f.charts] })),
    songAliases: { ...getAllCustomSongAliases() },
    chartNotes: { ...getAllChartNotes() },
    sessionTiming: { ...getAllPlayTimings() },
    songPlayCounts: { ...getAllSongPlayCounts() },
    playlogArchive: exportAllPlaylogArchives(),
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

  const songFolders: SongFolder[] | undefined = Array.isArray(obj.songFolders)
    ? obj.songFolders
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object' && !Array.isArray(f)))
        .slice(0, 20)
        .map((f) => ({
          id: typeof f.id === 'string' ? f.id.trim().slice(0, 48) : '',
          name: typeof f.name === 'string' ? f.name.trim().slice(0, 32) : '',
          charts: Array.isArray(f.charts)
            ? f.charts.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 200)
            : [],
          ...(f.id === DEFAULT_GRIND_FOLDER_ID ? { isDefault: true } : {}),
        }))
        .filter((f) => f.id && f.name)
    : undefined;

  const rawAliases = cleanPlainObject<unknown>(obj.songAliases);
  const songAliases: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(rawAliases)) {
    if (Array.isArray(v)) {
      const cleaned = v
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim().slice(0, 40))
        .slice(0, 5);
      if (cleaned.length > 0) songAliases[k] = cleaned;
    }
  }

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
      const lastPlayedByDifficulty = sanitizeLastPlayedByDifficulty(p.lastPlayedByDifficulty);
      songPlayCounts[k] = {
        byDifficulty:
          p.byDifficulty && typeof p.byDifficulty === 'object' && !Array.isArray(p.byDifficulty)
            ? (p.byDifficulty as CachedSongPlayCount['byDifficulty'])
            : {},
        ...(lastPlayedByDifficulty ? { lastPlayedByDifficulty } : {}),
        total: Math.round(p.total),
        ...(typeof p.lastPlayedAt === 'string' && p.lastPlayedAt ? { lastPlayedAt: p.lastPlayedAt } : {}),
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
      };
    }
  }

  const rawArchive = cleanPlainObject<unknown>(obj.playlogArchive);
  const playlogArchive: PlaylogArchiveStore = {};
  let archivedPlays = 0;
  for (const [playerKey, rawList] of Object.entries(rawArchive)) {
    if (!Array.isArray(rawList)) continue;
    const validEntries: ArchivedPlayEntry[] = rawList
      .filter(
        (item): item is ArchivedPlayEntry =>
          Boolean(
            item &&
              typeof item === 'object' &&
              !Array.isArray(item) &&
              typeof (item as Record<string, unknown>).key === 'string' &&
              typeof (item as Record<string, unknown>).title === 'string' &&
              typeof (item as Record<string, unknown>).achievement === 'number'
          )
      )
      .slice(0, 2000);
    if (validEntries.length > 0) {
      playlogArchive[playerKey] = validEntries;
      archivedPlays += validEntries.length;
    }
  }

  const backup: MaiterialLocalBackup = {
    app: 'Maiterial Net',
    kind: 'local-backup',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    grindQueue,
    ...(songFolders && songFolders.length > 0 ? { songFolders } : {}),
    ...(Object.keys(songAliases).length > 0 ? { songAliases } : {}),
    chartNotes,
    sessionTiming,
    songPlayCounts,
    ...(Object.keys(playlogArchive).length > 0 ? { playlogArchive } : {}),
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
      archivedPlays,
    },
  };
}

export function applyLocalBackup(
  backup: MaiterialLocalBackup,
  strategy: 'merge' | 'replace'
): BackupPreferences {
  if (strategy === 'replace') {
    if (backup.songFolders && backup.songFolders.length > 0) {
      replaceAllSongFolders(backup.songFolders, backup.grindQueue);
    } else {
      replaceGrindQueue(backup.grindQueue);
    }
    if (backup.songAliases) replaceAllCustomSongAliases(backup.songAliases);
    replaceAllChartNotes(backup.chartNotes);
    replaceAllPlayTimings(backup.sessionTiming);
    if (backup.songPlayCounts) replaceAllSongPlayCounts(backup.songPlayCounts);
    if (backup.playlogArchive) importAllPlaylogArchives(backup.playlogArchive, 'replace');
    importAllProgressHistory(backup.progressHistory, 'replace');
  } else {
    if (backup.songFolders && backup.songFolders.length > 0) {
      const existing = getAllSongFolders();
      const byId = new Map<string, SongFolder>(
        existing.map((f) => [f.id, { ...f, charts: [...f.charts] }])
      );
      for (const incoming of backup.songFolders) {
        const cur = byId.get(incoming.id);
        if (cur) {
          cur.charts = Array.from(new Set([...cur.charts, ...incoming.charts]));
        } else {
          byId.set(incoming.id, { ...incoming, charts: [...incoming.charts] });
        }
      }
      const grind = byId.get(DEFAULT_GRIND_FOLDER_ID);
      if (grind) {
        grind.charts = Array.from(new Set([...grind.charts, ...backup.grindQueue]));
      }
      replaceAllSongFolders(Array.from(byId.values()));
    } else {
      const mergedGrind = Array.from(new Set([...getGrindQueueKeys(), ...backup.grindQueue]));
      replaceGrindQueue(mergedGrind);
    }
    if (backup.songAliases) {
      const mergedAliases = { ...getAllCustomSongAliases() };
      for (const [k, list] of Object.entries(backup.songAliases)) {
        mergedAliases[k] = Array.from(new Set([...(mergedAliases[k] || []), ...list])).slice(0, 5);
      }
      replaceAllCustomSongAliases(mergedAliases);
    }
    replaceAllChartNotes({ ...getAllChartNotes(), ...backup.chartNotes });
    replaceAllPlayTimings({ ...getAllPlayTimings(), ...backup.sessionTiming });
    if (backup.songPlayCounts) {
      replaceAllSongPlayCounts({ ...getAllSongPlayCounts(), ...backup.songPlayCounts });
    }
    if (backup.playlogArchive) {
      importAllPlaylogArchives(backup.playlogArchive, 'merge');
    }
    importAllProgressHistory(backup.progressHistory, 'merge');
  }
  return backup.preferences;
}
