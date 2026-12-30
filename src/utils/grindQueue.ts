import { useEffect, useState } from 'react';
import type { ChartType, Difficulty } from '../types/maimai.js';
import { songChartKey } from './ratingTools.js';

const GRIND_QUEUE_STORAGE_KEY = 'mdxm_grind_queue_v1';
const SONG_FOLDERS_STORAGE_KEY = 'mdxm_song_folders_v1';
export const DEFAULT_GRIND_FOLDER_ID = 'grind';
const DEFAULT_GRIND_FOLDER_NAME = 'Grind List';
const MAX_FOLDERS = 20;
const MAX_CHARTS_PER_FOLDER = 200;
const MAX_FOLDER_NAME_LEN = 32;

export interface SongFolder {
  id: string;
  name: string;
  charts: string[];
  isDefault?: boolean;
}

type QueueListener = (keys: Set<string>) => void;
type FolderListener = (folders: SongFolder[]) => void;

const queueListeners = new Set<QueueListener>();
const folderListeners = new Set<FolderListener>();
let foldersCache: SongFolder[] | null = null;

function readLegacyGrindKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(GRIND_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(
        new Set(
          parsed.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        )
      ).slice(0, MAX_CHARTS_PER_FOLDER);
    }
  } catch {
    // ignore corrupt storage
  }
  return [];
}

function sanitizeFolders(raw: unknown, fallbackDefaultCharts?: string[]): SongFolder[] {
  const seenIds = new Set<string>();
  const custom: SongFolder[] = [];
  let defaultCharts: string[] | null = null;

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const rawId = typeof obj.id === 'string' ? obj.id.trim().slice(0, 48) : '';
      const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, MAX_FOLDER_NAME_LEN) : '';
      const charts = Array.isArray(obj.charts)
        ? Array.from(
            new Set(
              obj.charts.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            )
          ).slice(0, MAX_CHARTS_PER_FOLDER)
        : [];
      if (rawId === DEFAULT_GRIND_FOLDER_ID) {
        defaultCharts = charts;
        continue;
      }
      if (!rawId || !rawName || seenIds.has(rawId) || custom.length >= MAX_FOLDERS - 1) continue;
      seenIds.add(rawId);
      custom.push({ id: rawId, name: rawName, charts });
    }
  }

  const grindFolder: SongFolder = {
    id: DEFAULT_GRIND_FOLDER_ID,
    name: DEFAULT_GRIND_FOLDER_NAME,
    charts: defaultCharts ?? fallbackDefaultCharts ?? [],
    isDefault: true,
  };

  return [grindFolder, ...custom];
}

function readFoldersFromStorage(): SongFolder[] {
  const legacyKeys = readLegacyGrindKeys();
  if (typeof window === 'undefined') {
    return sanitizeFolders([], legacyKeys);
  }
  try {
    const raw = localStorage.getItem(SONG_FOLDERS_STORAGE_KEY);
    if (!raw) {
      return sanitizeFolders([], legacyKeys);
    }
    return sanitizeFolders(JSON.parse(raw), legacyKeys);
  } catch {
    return sanitizeFolders([], legacyKeys);
  }
}

function writeFoldersToStorage(folders: SongFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SONG_FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    const grind = folders.find((f) => f.id === DEFAULT_GRIND_FOLDER_ID);
    localStorage.setItem(GRIND_QUEUE_STORAGE_KEY, JSON.stringify(grind ? grind.charts : []));
  } catch {
    // ignore quota errors
  }
}

function notifyAll(): void {
  const foldersSnap = getAllSongFolders().map((f) => ({ ...f, charts: [...f.charts] }));
  const grindSnap = getGrindQueueKeys();
  for (const fn of folderListeners) fn(foldersSnap);
  for (const fn of queueListeners) fn(new Set(grindSnap));
}

export function getAllSongFolders(): SongFolder[] {
  if (!foldersCache) foldersCache = readFoldersFromStorage();
  return foldersCache;
}

export function getSongFolderById(folderId: string): SongFolder | undefined {
  return getAllSongFolders().find((f) => f.id === folderId);
}

export function getGrindChartKey(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): string {
  return songChartKey(chart);
}

export function getGrindQueueKeys(): Set<string> {
  const grind = getSongFolderById(DEFAULT_GRIND_FOLDER_ID);
  return new Set(grind ? grind.charts : []);
}

export function isChartInFolder(
  folderId: string,
  chart: { title: string; difficulty: Difficulty; chartType: ChartType }
): boolean {
  const folder = getSongFolderById(folderId);
  if (!folder) return false;
  return folder.charts.includes(getGrindChartKey(chart));
}

export function isChartInGrindQueue(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): boolean {
  return isChartInFolder(DEFAULT_GRIND_FOLDER_ID, chart);
}

export function toggleChartInFolder(
  folderId: string,
  chart: { title: string; difficulty: Difficulty; chartType: ChartType }
): boolean {
  const key = getGrindChartKey(chart);
  const current = getAllSongFolders();
  let added = false;
  const next = current.map((folder) => {
    if (folder.id !== folderId) return folder;
    const exists = folder.charts.includes(key);
    if (exists) {
      added = false;
      return { ...folder, charts: folder.charts.filter((c) => c !== key) };
    }
    added = true;
    const nextCharts = [...folder.charts, key];
    if (nextCharts.length > MAX_CHARTS_PER_FOLDER) nextCharts.shift();
    return { ...folder, charts: nextCharts };
  });
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
  return added;
}

export function toggleGrindQueueChart(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): boolean {
  return toggleChartInFolder(DEFAULT_GRIND_FOLDER_ID, chart);
}

export function createSongFolder(nameRaw: string): SongFolder | null {
  const name = nameRaw.trim().slice(0, MAX_FOLDER_NAME_LEN);
  if (!name) return null;
  const current = getAllSongFolders();
  if (current.length >= MAX_FOLDERS) return null;
  const existingSame = current.find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (existingSame) return existingSame;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const id = `f-${slug || 'list'}-${Date.now().toString(36).slice(-4)}`;
  const folder: SongFolder = { id, name, charts: [] };
  const next = [...current, folder];
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
  return folder;
}

export function renameSongFolder(folderId: string, nextNameRaw: string): boolean {
  if (folderId === DEFAULT_GRIND_FOLDER_ID) return false;
  const name = nextNameRaw.trim().slice(0, MAX_FOLDER_NAME_LEN);
  if (!name) return false;
  const current = getAllSongFolders();
  if (current.some((f) => f.id !== folderId && f.name.toLowerCase() === name.toLowerCase())) {
    return false;
  }
  const next = current.map((f) => (f.id === folderId ? { ...f, name } : f));
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
  return true;
}

export function deleteSongFolder(folderId: string): boolean {
  if (folderId === DEFAULT_GRIND_FOLDER_ID) return false;
  const current = getAllSongFolders();
  const next = current.filter((f) => f.id !== folderId);
  if (next.length === current.length) return false;
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
  return true;
}

export function clearGrindQueue(): void {
  const current = getAllSongFolders();
  const next = current.map((f) =>
    f.id === DEFAULT_GRIND_FOLDER_ID ? { ...f, charts: [] } : f
  );
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
}

export function replaceGrindQueue(rawKeys: unknown): void {
  const cleanKeys = Array.isArray(rawKeys)
    ? Array.from(
        new Set(rawKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0))
      ).slice(0, MAX_CHARTS_PER_FOLDER)
    : [];
  const current = getAllSongFolders();
  const next = current.map((f) =>
    f.id === DEFAULT_GRIND_FOLDER_ID ? { ...f, charts: cleanKeys } : f
  );
  foldersCache = next;
  writeFoldersToStorage(next);
  notifyAll();
}

export function replaceAllSongFolders(rawFolders: unknown, fallbackGrindKeys?: string[]): void {
  foldersCache = sanitizeFolders(rawFolders, fallbackGrindKeys);
  writeFoldersToStorage(foldersCache);
  notifyAll();
}

export function useSongFolders() {
  const [folders, setFolders] = useState<SongFolder[]>(() =>
    getAllSongFolders().map((f) => ({ ...f, charts: [...f.charts] }))
  );

  useEffect(() => {
    const listener: FolderListener = (next) => setFolders(next);
    folderListeners.add(listener);
    return () => {
      folderListeners.delete(listener);
    };
  }, []);

  return {
    folders,
    isInFolder: (
      folderId: string,
      chart: { title: string; difficulty: Difficulty; chartType: ChartType }
    ) => {
      const f = folders.find((item) => item.id === folderId);
      return Boolean(f && f.charts.includes(getGrindChartKey(chart)));
    },
    getFoldersForChart: (chart: { title: string; difficulty: Difficulty; chartType: ChartType }) => {
      const key = getGrindChartKey(chart);
      return folders.filter((f) => f.charts.includes(key));
    },
    toggleChart: toggleChartInFolder,
    createFolder: createSongFolder,
    renameFolder: renameSongFolder,
    deleteFolder: deleteSongFolder,
  };
}

export function useGrindQueue(): {
  keys: Set<string>;
  count: number;
  isPinned: (chart: { title: string; difficulty: Difficulty; chartType: ChartType }) => boolean;
  toggle: (chart: { title: string; difficulty: Difficulty; chartType: ChartType }) => boolean;
  clear: () => void;
} {
  const [keys, setKeys] = useState<Set<string>>(() => new Set(getGrindQueueKeys()));

  useEffect(() => {
    const listener: QueueListener = (next) => setKeys(next);
    queueListeners.add(listener);
    return () => {
      queueListeners.delete(listener);
    };
  }, []);

  return {
    keys,
    count: keys.size,
    isPinned: (chart) => keys.has(getGrindChartKey(chart)),
    toggle: toggleGrindQueueChart,
    clear: clearGrindQueue,
  };
}
