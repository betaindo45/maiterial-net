import type { Difficulty, PlayerProfile, RatingBreakdown, SongScore } from '../types/maimai';
import { saveBlobFile } from '../native/nativeHttp';

export type ScoreExportFormat = 'b50-json' | 'b50-csv' | 'library-csv' | 'library-json' | 'dxrating-json';

function neutralizeCsvFormula(val: string): string {
  if (/^[=+\-@\t\r]/.test(val)) {
    return `'${val}`;
  }
  return val;
}

export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = neutralizeCsvFormula(str);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildScoresCsv(songs: SongScore[]): string {
  const header = [
    'Title',
    'Artist',
    'Genre',
    'Version',
    'ChartType',
    'Difficulty',
    'Level',
    'LevelConstant',
    'Achievement',
    'Rank',
    'FC',
    'FS',
    'DXScore',
    'DXScoreMax',
    'DXStars',
    'Rating',
    'BPM',
    'NoteDesigner',
  ];

  const rows = [header.join(',')];
  for (const s of songs) {
    rows.push(
      [
        s.title,
        s.artist || '',
        s.genre || '',
        s.version || '',
        s.chartType,
        s.difficulty,
        s.level,
        s.levelValue.toFixed(1),
        s.achievement.toFixed(4),
        s.rank,
        s.fc,
        s.fs,
        s.dxScore,
        s.dxScoreMax,
        s.dxStars,
        s.rating,
        s.bpm ?? '',
        s.noteDesigner || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  // UTF-8 BOM ensures Excel opens Japanese song titles cleanly
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

function toDxRatingDifficulty(diff: Difficulty): string {
  switch (diff) {
    case 'Basic':
      return 'basic';
    case 'Advanced':
      return 'advanced';
    case 'Expert':
      return 'expert';
    case 'Master':
      return 'master';
    case 'Re:MASTER':
      return 'remaster';
  }
}

export function buildDxRatingEntries(songs: SongScore[]): Array<{
  sheetId: string;
  achievementRate: number;
}> {
  const seen = new Map<string, number>();
  for (const s of songs) {
    if (s.chartType === 'UTAGE') continue;
    const typeKey = s.chartType === 'DX' ? 'dx' : 'std';
    const diffKey = toDxRatingDifficulty(s.difficulty);
    const sheetId = `${s.title}__dxrt__${typeKey}__${diffKey}`;
    const rate = Number(s.achievement.toFixed(4));
    const prev = seen.get(sheetId);
    if (prev === undefined || rate > prev) {
      seen.set(sheetId, rate);
    }
  }
  return Array.from(seen.entries()).map(([sheetId, achievementRate]) => ({
    sheetId,
    achievementRate,
  }));
}

export function buildFullBackupJson(payload: {
  songs: SongScore[];
  rating?: RatingBreakdown;
  profile?: PlayerProfile;
}): string {
  return JSON.stringify(
    {
      app: 'Maiterial Net',
      exportedAt: new Date().toISOString(),
      playerName: payload.profile?.name || undefined,
      totalRating: payload.rating?.totalRating ?? payload.profile?.rating ?? undefined,
      songCount: payload.songs.length,
      rating: payload.rating,
      songs: payload.songs,
    },
    null,
    2
  );
}

export async function exportScoresFile(
  format: ScoreExportFormat,
  data: {
    songs: SongScore[];
    rating?: RatingBreakdown;
    profile?: PlayerProfile;
  }
): Promise<string> {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const b50Songs = data.rating ? [...data.rating.newSongs, ...data.rating.oldSongs] : data.songs;
  const ratingSuffix = data.rating?.totalRating ? `-${data.rating.totalRating}` : '';

  if (format === 'b50-json' && data.rating) {
    const filename = `maiterial-b50${ratingSuffix}-${dateStamp}.json`;
    const blob = new Blob([JSON.stringify(data.rating, null, 2)], { type: 'application/json' });
    await saveBlobFile(blob, filename);
    return filename;
  }

  if (format === 'b50-csv') {
    const filename = `maiterial-b50${ratingSuffix}-${dateStamp}.csv`;
    const blob = new Blob([buildScoresCsv(b50Songs)], { type: 'text/csv;charset=utf-8' });
    await saveBlobFile(blob, filename);
    return filename;
  }

  if (format === 'library-csv') {
    const filename = `maiterial-scores-${dateStamp}.csv`;
    const blob = new Blob([buildScoresCsv(data.songs)], { type: 'text/csv;charset=utf-8' });
    await saveBlobFile(blob, filename);
    return filename;
  }

  if (format === 'dxrating-json') {
    const source = data.songs.length > 0 ? data.songs : b50Songs;
    const filename = `maiterial-dxrating-${dateStamp}.json`;
    const blob = new Blob([JSON.stringify(buildDxRatingEntries(source), null, 2)], {
      type: 'application/json',
    });
    await saveBlobFile(blob, filename);
    return filename;
  }

  const filename = `maiterial-backup-${dateStamp}.json`;
  const blob = new Blob([buildFullBackupJson(data)], { type: 'application/json' });
  await saveBlobFile(blob, filename);
  return filename;
}
