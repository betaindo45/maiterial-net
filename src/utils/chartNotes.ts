import { useEffect, useState } from 'react';
import type { ChartType, Difficulty } from '../types/maimai.js';
import { songChartKey } from './ratingTools.js';

const CHART_NOTES_STORAGE_KEY = 'mdxm_chart_notes_v1';
const MAX_STORED_NOTES = 500;
const MAX_NOTE_LENGTH = 160;

type Listener = (notes: Record<string, string>) => void;

const listeners = new Set<Listener>();
let cache: Record<string, string> | null = null;

function sanitizeNotesMap(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_STORED_NOTES) break;
    if (typeof k !== 'string' || !k || typeof v !== 'string') continue;
    const trimmed = v.trim().slice(0, MAX_NOTE_LENGTH);
    if (!trimmed) continue;
    out[k] = trimmed;
    count += 1;
  }
  return out;
}

function readFromStorage(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CHART_NOTES_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeNotesMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeToStorage(map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CHART_NOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function notify(): void {
  const snapshot = { ...getAllChartNotes() };
  for (const fn of listeners) {
    fn(snapshot);
  }
}

export function getChartNoteKey(chart: {
  title: string;
  difficulty: Difficulty;
  chartType: ChartType;
}): string {
  return songChartKey(chart);
}

export function getAllChartNotes(): Record<string, string> {
  if (!cache) cache = readFromStorage();
  return cache;
}

export function setChartNote(
  chart: { title: string; difficulty: Difficulty; chartType: ChartType },
  rawText: string
): void {
  const next = { ...getAllChartNotes() };
  const key = getChartNoteKey(chart);
  const cleaned = rawText.trim().slice(0, MAX_NOTE_LENGTH);
  if (!cleaned) {
    delete next[key];
  } else {
    if (!(key in next) && Object.keys(next).length >= MAX_STORED_NOTES) {
      const oldest = Object.keys(next)[0];
      if (oldest) delete next[oldest];
    }
    next[key] = cleaned;
  }
  cache = next;
  writeToStorage(next);
  notify();
}

export function replaceAllChartNotes(raw: unknown): void {
  cache = sanitizeNotesMap(raw);
  writeToStorage(cache);
  notify();
}

export function useChartNotes(): {
  notes: Record<string, string>;
  getNote: (chart: { title: string; difficulty: Difficulty; chartType: ChartType }) => string;
  hasNote: (chart: { title: string; difficulty: Difficulty; chartType: ChartType }) => boolean;
  saveNote: (
    chart: { title: string; difficulty: Difficulty; chartType: ChartType },
    text: string
  ) => void;
} {
  const [notes, setNotes] = useState<Record<string, string>>(() => ({ ...getAllChartNotes() }));

  useEffect(() => {
    const listener: Listener = (next) => setNotes(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    notes,
    getNote: (chart) => notes[getChartNoteKey(chart)] || '',
    hasNote: (chart) => Boolean(notes[getChartNoteKey(chart)]),
    saveNote: setChartNote,
  };
}
