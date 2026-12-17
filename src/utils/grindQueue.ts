import { useEffect, useState } from 'react';
import type { ChartType, Difficulty } from '../types/maimai.js';
import { songChartKey } from './ratingTools.js';

const GRIND_QUEUE_STORAGE_KEY = 'mdxm_grind_queue_v1';
const MAX_PINNED_CHARTS = 200;

type Listener = (keys: Set<string>) => void;

const listeners = new Set<Listener>();
let cache: Set<string> | null = null;

function readFromStorage(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(GRIND_QUEUE_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((k): k is string => typeof k === 'string' && k.length > 0).slice(0, MAX_PINNED_CHARTS)
      );
    }
  } catch {
    // ignore corrupt storage
  }
  return new Set();
}

function writeToStorage(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GRIND_QUEUE_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // ignore quota errors
  }
}

function notify(): void {
  const snapshot = new Set(getGrindQueueKeys());
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function getGrindQueueKeys(): Set<string> {
  if (!cache) cache = readFromStorage();
  return cache;
}

export function getGrindChartKey(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): string {
  return songChartKey(chart);
}

export function isChartInGrindQueue(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): boolean {
  return getGrindQueueKeys().has(getGrindChartKey(chart));
}

export function toggleGrindQueueChart(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): boolean {
  const keys = new Set(getGrindQueueKeys());
  const key = getGrindChartKey(chart);
  let pinned: boolean;
  if (keys.has(key)) {
    keys.delete(key);
    pinned = false;
  } else {
    if (keys.size >= MAX_PINNED_CHARTS) {
      const oldest = keys.values().next().value;
      if (oldest) keys.delete(oldest);
    }
    keys.add(key);
    pinned = true;
  }
  cache = keys;
  writeToStorage(keys);
  notify();
  return pinned;
}

export function clearGrindQueue(): void {
  cache = new Set();
  writeToStorage(cache);
  notify();
}

export function replaceGrindQueue(rawKeys: unknown): void {
  const next = new Set<string>();
  if (Array.isArray(rawKeys)) {
    for (const k of rawKeys) {
      if (next.size >= MAX_PINNED_CHARTS) break;
      if (typeof k === 'string' && k.trim().length > 0) {
        next.add(k.trim());
      }
    }
  }
  cache = next;
  writeToStorage(cache);
  notify();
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
    const listener: Listener = (next) => setKeys(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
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
