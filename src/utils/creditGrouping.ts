import type { PlayRecord } from '../types/maimai.js';
import { archivedEntryToPlayRecord, type ArchivedPlayEntry } from './playlogArchive.js';

export interface ArcadeCreditGroup {
  id: string;
  dateKey: string;
  dateLabel: string;
  creditIndexInDay: number;
  timeRangeLabel: string;
  tracks: PlayRecord[];
  trackCount: number;
  avgAchievement: number;
  totalDxScore: number;
  totalDxScoreMax: number;
  sssCount: number;
  sssPlusCount: number;
  fcCount: number;
  apCount: number;
  newRecordCount: number;
  totalRatingDelta: number;
  avgRating: number;
  source: 'records' | 'archive';
}

interface ParsedPlayedAt {
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  timestampMs: number;
}

interface AnnotatedTrack {
  record: PlayRecord;
  origIndex: number;
  parsed: ParsedPlayedAt;
  hasExplicitTrack: boolean;
  explicitTrack: number;
}

const MAX_CREDIT_GAP_MS = 25 * 60_000;
const FALLBACK_ARCHIVE_GAP_MS = 15 * 60_000;

export function formatTrackLabel(trackNumber: number): string {
  const n = Math.max(1, Math.round(trackNumber || 1));
  return n < 10 ? `TRACK 0${n}` : `TRACK ${n}`;
}

function parsePlayedAt(playedAt: string): ParsedPlayedAt {
  const raw = (playedAt || '').trim();
  const match = raw.match(
    /(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2}))?/
  );
  if (!match) {
    return {
      dateKey: 'Recent',
      dateLabel: 'Recent',
      timeLabel: '',
      timestampMs: 0,
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const dateKey = `${year}-${mm}-${dd}`;
  const dateLabel = `${year}/${mm}/${dd}`;
  const timeLabel =
    match[4] !== undefined && match[5] !== undefined
      ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      : '';
  return {
    dateKey,
    dateLabel,
    timeLabel,
    timestampMs: Number.isNaN(dt.getTime()) ? 0 : dt.getTime(),
  };
}

function shouldStartNewCredit(prev: AnnotatedTrack, cur: AnnotatedTrack): boolean {
  if (cur.parsed.dateKey !== prev.parsed.dateKey) return true;

  const hasBothTs = cur.parsed.timestampMs > 0 && prev.parsed.timestampMs > 0;
  const deltaMs = hasBothTs ? cur.parsed.timestampMs - prev.parsed.timestampMs : 0;

  if (cur.hasExplicitTrack && prev.hasExplicitTrack) {
    if (cur.explicitTrack === 1) return true;
    if (cur.explicitTrack <= prev.explicitTrack) return true;
    if (hasBothTs && deltaMs > MAX_CREDIT_GAP_MS) return true;
    return false;
  }

  // Fallback when trackNumber was not recorded on older archived entries
  if (hasBothTs && deltaMs > FALLBACK_ARCHIVE_GAP_MS) return true;
  if (!hasBothTs) return true;
  return false;
}

function buildCredits(
  annotated: AnnotatedTrack[],
  source: 'records' | 'archive'
): ArcadeCreditGroup[] {
  if (annotated.length === 0) return [];

  // Sort chronologically (oldest -> newest).
  // Input is typically newest-first, so tie-break equal timestamps by trackNumber asc or reverse origIndex.
  const chronological = [...annotated].sort((a, b) => {
    const aTs = a.parsed.timestampMs;
    const bTs = b.parsed.timestampMs;
    if (aTs > 0 && bTs > 0 && aTs !== bTs) {
      return aTs - bTs;
    }
    if (aTs === bTs && aTs > 0 && a.hasExplicitTrack && b.hasExplicitTrack) {
      if (a.explicitTrack !== b.explicitTrack) {
        return a.explicitTrack - b.explicitTrack;
      }
    }
    return b.origIndex - a.origIndex;
  });

  const buckets: AnnotatedTrack[][] = [];
  for (const item of chronological) {
    const current = buckets[buckets.length - 1];
    if (!current || shouldStartNewCredit(current[current.length - 1], item)) {
      buckets.push([item]);
    } else {
      current.push(item);
    }
  }

  const dayCounts = new Map<string, number>();
  const chronologicalCredits: ArcadeCreditGroup[] = buckets.map((bucket) => {
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    const dateKey = first.parsed.dateKey;
    const dateLabel = first.parsed.dateLabel;
    const creditIndexInDay = (dayCounts.get(dateKey) || 0) + 1;
    dayCounts.set(dateKey, creditIndexInDay);

    const hasMissingTrack = bucket.some((item) => !item.hasExplicitTrack);
    const tracks: PlayRecord[] = bucket.map((item, idx) =>
      hasMissingTrack
        ? { ...item.record, trackNumber: idx + 1 }
        : item.record
    );

    let achSum = 0;
    let totalDxScore = 0;
    let totalDxScoreMax = 0;
    let sssCount = 0;
    let sssPlusCount = 0;
    let fcCount = 0;
    let apCount = 0;
    let newRecordCount = 0;
    let totalRatingDelta = 0;
    let ratedSum = 0;
    let ratedCount = 0;

    for (const r of tracks) {
      achSum += r.achievement;
      totalDxScore += r.dxScore || 0;
      totalDxScoreMax += r.dxScoreMax || 0;
      if (r.achievement >= 100.0) sssCount += 1;
      if (r.achievement >= 100.5) sssPlusCount += 1;
      if (r.fc) fcCount += 1;
      if (r.fc === 'AP' || r.fc === 'AP+') apCount += 1;
      if (r.isNewRecord) newRecordCount += 1;
      if (typeof r.ratingDelta === 'number' && r.ratingDelta > 0) {
        totalRatingDelta += r.ratingDelta;
      }
      if (r.chartType !== 'UTAGE' && r.rating > 0) {
        ratedSum += r.rating;
        ratedCount += 1;
      }
    }

    const startTime = first.parsed.timeLabel;
    const endTime = last.parsed.timeLabel;
    const timeRangeLabel =
      startTime && endTime && startTime !== endTime
        ? `${startTime} - ${endTime}`
        : startTime || endTime || '';

    return {
      id: `${source}:${dateKey}:c${creditIndexInDay}:${first.record.id}`,
      dateKey,
      dateLabel,
      creditIndexInDay,
      timeRangeLabel,
      tracks,
      trackCount: tracks.length,
      avgAchievement: tracks.length > 0 ? achSum / tracks.length : 0,
      totalDxScore,
      totalDxScoreMax,
      sssCount,
      sssPlusCount,
      fcCount,
      apCount,
      newRecordCount,
      totalRatingDelta,
      avgRating: ratedCount > 0 ? Math.round(ratedSum / ratedCount) : 0,
      source,
    };
  });

  // Return newest credit first for browsing
  return chronologicalCredits.reverse();
}

export function groupRecordsByCredit(records: PlayRecord[]): ArcadeCreditGroup[] {
  const annotated: AnnotatedTrack[] = records.map((record, origIndex) => {
    const hasExplicitTrack =
      typeof record.trackNumber === 'number' &&
      Number.isFinite(record.trackNumber) &&
      record.trackNumber > 0;
    return {
      record,
      origIndex,
      parsed: parsePlayedAt(record.playedAt),
      hasExplicitTrack,
      explicitTrack: hasExplicitTrack ? Math.round(record.trackNumber) : 0,
    };
  });
  return buildCredits(annotated, 'records');
}

export function groupArchivedEntriesByCredit(
  entries: ArchivedPlayEntry[]
): ArcadeCreditGroup[] {
  const annotated: AnnotatedTrack[] = entries.map((entry, origIndex) => {
    const record = archivedEntryToPlayRecord(entry);
    const hasExplicitTrack =
      typeof entry.trackNumber === 'number' &&
      Number.isFinite(entry.trackNumber) &&
      entry.trackNumber > 0;
    return {
      record,
      origIndex,
      parsed: parsePlayedAt(entry.playedAt),
      hasExplicitTrack,
      explicitTrack: hasExplicitTrack ? Math.round(entry.trackNumber!) : 0,
    };
  });
  return buildCredits(annotated, 'archive');
}

export function groupCreditsByDate(
  credits: ArcadeCreditGroup[]
): Map<string, ArcadeCreditGroup[]> {
  const byDate = new Map<string, ArcadeCreditGroup[]>();
  for (const credit of credits) {
    const list = byDate.get(credit.dateKey);
    if (list) list.push(credit);
    else byDate.set(credit.dateKey, [credit]);
  }
  return byDate;
}

function recordSignature(rec: PlayRecord): string {
  const playedNorm = (rec.playedAt || '').trim().replace(/\s+/g, ' ').replace(/\//g, '-');
  const titleNorm = (rec.title || '').trim().toLowerCase();
  const ach = Number.isFinite(rec.achievement) ? rec.achievement.toFixed(4) : '0.0000';
  return `${playedNorm}::${titleNorm}::${rec.difficulty}::${rec.chartType}::${ach}`;
}

export function findCreditForRecord(
  credits: ArcadeCreditGroup[],
  target: PlayRecord
): ArcadeCreditGroup | null {
  for (const credit of credits) {
    if (credit.tracks.some((t) => t.id === target.id)) {
      return credit;
    }
  }
  const targetSig = recordSignature(target);
  for (const credit of credits) {
    if (credit.tracks.some((t) => recordSignature(t) === targetSig)) {
      return credit;
    }
  }
  return null;
}
