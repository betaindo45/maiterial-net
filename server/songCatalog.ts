import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readResponseTextWithLimit, safeFetch } from './servers.js';
import type {
  CatalogSheetSummary,
  ChartNoteCounts,
  ChartRegions,
  ChartType,
  Difficulty,
  FavoriteSongItem,
  PlayRecord,
  SongCatalogMetadata,
  SongScore,
} from '../src/types/maimai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CDN_BASE = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai';
const DATA_URL = `${CDN_BASE}/data.json`;
const CACHE_DIR = path.resolve(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'zetaraku-maimai.json');
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const MAX_CATALOG_BYTES = 25 * 1024 * 1024;
const SAFE_IMAGE_NAME_RE = /^[A-Za-z0-9._-]{1,128}$/;

function safeImageName(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!SAFE_IMAGE_NAME_RE.test(trimmed) || trimmed.includes('..')) return undefined;
  return trimmed;
}

interface ZetarakuSheet {
  type: string;
  difficulty: string;
  level: string;
  levelValue: number;
  internalLevel: string | null;
  internalLevelValue: number | null;
  noteDesigner: string | null;
  noteCounts?: ChartNoteCounts;
  regions?: ChartRegions;
  version?: string;
}

interface ZetarakuSong {
  songId: string;
  category: string;
  title: string;
  artist: string;
  bpm: number | null;
  imageName: string;
  version: string;
  releaseDate: string | null;
  isNew: boolean;
  isLocked: boolean;
  comment: string | null;
  sheets: ZetarakuSheet[];
}

interface ZetarakuVersionInfo {
  version: string;
  abbr?: string;
  releaseDate?: string;
}

interface ZetarakuPayload {
  songs: ZetarakuSong[];
  versions?: ZetarakuVersionInfo[];
  updateTime?: string;
}

const DIFF_FROM_ZETARAKU: Record<string, Difficulty> = Object.assign(Object.create(null), {
  basic: 'Basic',
  advanced: 'Advanced',
  expert: 'Expert',
  master: 'Master',
  remaster: 'Re:MASTER',
});

const DIFF_TO_ZETARAKU: Record<Difficulty, string> = {
  Basic: 'basic',
  Advanced: 'advanced',
  Expert: 'expert',
  Master: 'master',
  'Re:MASTER': 'remaster',
};

const GENRE_TRANSLATIONS: Record<string, string> = Object.assign(Object.create(null), {
  'POPS＆アニメ': 'POPS & ANIME',
  'niconico＆ボーカロイド': 'niconico & VOCALOID',
  '東方Project': 'Touhou Project',
  'ゲーム＆バラエティ': 'GAME & VARIETY',
  maimai: 'maimai',
  'オンゲキ＆CHUNITHM': 'ONGEKI & CHUNITHM',
  '宴会場': 'UTAGE',
});

let exactMap = new Map<string, ZetarakuSong>();
let normalizedMap = new Map<string, ZetarakuSong>();
let utageExactMap = new Map<string, ZetarakuSong>();
let utageNormMap = new Map<string, ZetarakuSong>();
let loadedAt = 0;
let catalogUpdateTime = '';
let catalogCount = 0;
let inflightPromise: Promise<void> | null = null;
let chartTotalsByRegion: Record<'intl' | 'jp', Record<'All' | Difficulty, number>> = {
  intl: { All: 0, Basic: 0, Advanced: 0, Expert: 0, Master: 0, 'Re:MASTER': 0 },
  jp: { All: 0, Basic: 0, Advanced: 0, Expert: 0, Master: 0, 'Re:MASTER': 0 },
};
let activeNewVersionLabelByRegion: Record<'intl' | 'jp', string> = {
  intl: 'CiRCLE & CiRCLE PLUS',
  jp: 'CiRCLE PLUS & MAGiCAL',
};

const MIN_LAUNCHED_CHARTS_FOR_VERSION = 40;

function cleanVersionDisplayName(raw: string): string {
  return raw.replace(/^maimai\s*(?:dx\s*)?/i, '').trim() || raw.trim();
}

function normalizeTitle(str: string): string {
  return str
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[～〜~]/g, '~')
    .replace(/[’'`]/g, "'")
    .replace(/[＆&]/g, '&')
    .replace(/[・･]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function stripUtagePrefix(title: string): string {
  return title.replace(/^(?:\[|【)[^\[\]【】\s]{1,3}(?:\]|】)\s*/, '').trim();
}

function indexSongs(payload: ZetarakuPayload): void {
  const nextExact = new Map<string, ZetarakuSong>();
  const nextNorm = new Map<string, ZetarakuSong>();
  const nextUtageExact = new Map<string, ZetarakuSong>();
  const nextUtageNorm = new Map<string, ZetarakuSong>();
  const totals: Record<'intl' | 'jp', Record<'All' | Difficulty, number>> = {
    intl: { All: 0, Basic: 0, Advanced: 0, Expert: 0, Master: 0, 'Re:MASTER': 0 },
    jp: { All: 0, Basic: 0, Advanced: 0, Expert: 0, Master: 0, 'Re:MASTER': 0 },
  };
  const versionCounts: Record<'intl' | 'jp', Map<string, number>> = {
    intl: new Map<string, number>(),
    jp: new Map<string, number>(),
  };

  for (const song of payload.songs || []) {
    if (!song || typeof song !== 'object' || typeof song.title !== 'string' || !song.title) continue;
    // Keep Utage entries in a dedicated map so regular DX/STD lookups stay clean while Utage still enriches
    const isUtage = song.category === '宴会場';
    const keyExact = song.title.toLowerCase();
    const keyNorm = normalizeTitle(song.title);

    if (isUtage) {
      const hasActiveRegion = Array.isArray(song.sheets) && song.sheets.some((sh) => sh?.regions?.intl || sh?.regions?.jp);
      if (!nextUtageExact.has(keyExact) || hasActiveRegion) {
        nextUtageExact.set(keyExact, song);
      }
      if (!nextUtageNorm.has(keyNorm) || hasActiveRegion) {
        nextUtageNorm.set(keyNorm, song);
      }
      const bareNorm = normalizeTitle(stripUtagePrefix(song.title));
      if (bareNorm && (!nextUtageNorm.has(bareNorm) || hasActiveRegion)) {
        nextUtageNorm.set(bareNorm, song);
      }
    }

    if (!nextExact.has(keyExact) || !isUtage) {
      nextExact.set(keyExact, song);
    }
    if (!nextNorm.has(keyNorm) || !isUtage) {
      nextNorm.set(keyNorm, song);
    }

    if (!isUtage && Array.isArray(song.sheets)) {
      for (const sh of song.sheets) {
        if (!sh || typeof sh !== 'object') continue;
        if (sh.type !== 'dx' && sh.type !== 'std') continue;
        const diff = Object.hasOwn(DIFF_FROM_ZETARAKU, sh.difficulty)
          ? DIFF_FROM_ZETARAKU[sh.difficulty]
          : undefined;
        if (!diff) continue;
        const shVer = typeof sh.version === 'string' && sh.version.trim()
          ? sh.version.trim()
          : typeof song.version === 'string'
            ? song.version.trim()
            : '';
        if (!sh.regions || sh.regions.intl) {
          totals.intl[diff] += 1;
          totals.intl.All += 1;
          if (shVer) versionCounts.intl.set(shVer, (versionCounts.intl.get(shVer) || 0) + 1);
        }
        if (!sh.regions || sh.regions.jp) {
          totals.jp[diff] += 1;
          totals.jp.All += 1;
          if (shVer) versionCounts.jp.set(shVer, (versionCounts.jp.get(shVer) || 0) + 1);
        }
      }
    }
  }
  chartTotalsByRegion = totals;

  // Determine the active 2-version B15 pair per region using Zetaraku's version timeline + launch threshold
  // (ignores early simultaneous-release collab charts, e.g. 8 MAGiCAL songs on INTL while CiRCLE PLUS is active).
  const orderedVersions = Array.isArray(payload.versions)
    ? payload.versions
        .map((v) => (typeof v?.version === 'string' ? v.version.trim() : ''))
        .filter(Boolean)
    : [];
  if (orderedVersions.length >= 2) {
    for (const region of ['intl', 'jp'] as const) {
      const counts = versionCounts[region];
      let latestIdx = -1;
      for (let i = orderedVersions.length - 1; i >= 0; i--) {
        if ((counts.get(orderedVersions[i]) || 0) >= MIN_LAUNCHED_CHARTS_FOR_VERSION) {
          latestIdx = i;
          break;
        }
      }
      if (latestIdx >= 1) {
        const prevName = cleanVersionDisplayName(orderedVersions[latestIdx - 1]);
        const curName = cleanVersionDisplayName(orderedVersions[latestIdx]);
        activeNewVersionLabelByRegion[region] = `${prevName} & ${curName}`;
      }
    }
  }

  exactMap = nextExact;
  normalizedMap = nextNorm;
  utageExactMap = nextUtageExact;
  utageNormMap = nextUtageNorm;
  catalogCount = payload.songs?.length || 0;
  catalogUpdateTime = payload.updateTime || '';
  loadedAt = Date.now();
}

function loadFromDiskCache(): boolean {
  try {
    if (!fs.existsSync(CACHE_FILE)) return false;
    const lstat = fs.lstatSync(CACHE_FILE);
    if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > MAX_CATALOG_BYTES) return false;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as ZetarakuPayload;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.songs) && parsed.songs.length > 0) {
      indexSongs(parsed);
      loadedAt = lstat.mtimeMs || Date.now();
      return true;
    }
  } catch {
    // ignore corrupt cache
  }
  return false;
}

export async function ensureCatalogLoaded(force = false): Promise<void> {
  if (!force && exactMap.size === 0) {
    loadFromDiskCache();
  }

  const isFresh = loadedAt > 0 && Date.now() - loadedAt < CACHE_TTL_MS && exactMap.size > 0;
  if (!force && isFresh) return;

  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const res = await safeFetch(DATA_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(12_000),
        headers: {
          'User-Agent': 'maiterial-net/1.0',
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new Error(`Zetaraku catalog HTTP ${res.status}`);
      }
      const rawJson = await readResponseTextWithLimit(res, MAX_CATALOG_BYTES);
      const payload = JSON.parse(rawJson) as ZetarakuPayload;
      if (payload && typeof payload === 'object' && Array.isArray(payload.songs) && payload.songs.length > 0) {
        indexSongs(payload);
        const tmpFile = `${CACHE_FILE}.${process.pid}.${Date.now()}.tmp`;
        try {
          fs.mkdirSync(CACHE_DIR, { recursive: true, mode: 0o700 });
          fs.writeFileSync(tmpFile, rawJson, { encoding: 'utf8', mode: 0o600 });
          fs.renameSync(tmpFile, CACHE_FILE);
        } catch {
          try {
            if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      console.warn(
        '[songCatalog] Failed to refresh from zetaraku CDN:',
        err instanceof Error ? err.message : err
      );
      if (exactMap.size === 0) {
        loadFromDiskCache();
      }
    } finally {
      inflightPromise = null;
    }
  })();

  await inflightPromise;
}

export function getCatalogChartTotals(
  region: 'intl' | 'jp' = 'intl'
): Record<'All' | Difficulty, number> {
  return { ...chartTotalsByRegion[region] };
}

export function getActiveNewVersionLabel(region: 'intl' | 'jp' = 'intl'): string {
  return activeNewVersionLabelByRegion[region];
}

export function getCatalogMeta() {
  return {
    loaded: exactMap.size > 0,
    songCount: catalogCount,
    updateTime: catalogUpdateTime,
    sourceUrl: 'https://arcade-songs.zetaraku.dev/maimai/',
  };
}

export function findCatalogSong(title: string): ZetarakuSong | undefined {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  const byExact = exactMap.get(cleaned.toLowerCase());
  if (byExact) return byExact;

  const norm = normalizeTitle(cleaned);
  const byNorm = normalizedMap.get(norm);
  if (byNorm) return byNorm;

  // Strip common suffixes/prefixes SEGA sometimes adds on playlogs (e.g. `[DX]`, leading track tags)
  const stripped = normalizeTitle(cleaned.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\(dx\)$/i, ''));
  if (stripped && stripped !== norm) {
    const hit = normalizedMap.get(stripped);
    if (hit) return hit;
  }

  // Safe fuzzy prefix/contains match for slight punctuation differences on playlogs
  if (norm.length >= 4) {
    for (const [k, song] of normalizedMap.entries()) {
      if (k.startsWith(norm) || norm.startsWith(k)) {
        if (Math.abs(k.length - norm.length) <= 4) {
          return song;
        }
      }
    }
  }
  return undefined;
}

function findUtageCatalogSong(title: string, utageType?: string): ZetarakuSong | undefined {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  const candidates = [cleaned];
  if (utageType && !/^(?:\[|【)/.test(cleaned)) {
    candidates.unshift(`[${utageType}]${cleaned}`);
  }
  for (const cand of candidates) {
    const byExact = utageExactMap.get(cand.toLowerCase());
    if (byExact) return byExact;
    const byNorm = utageNormMap.get(normalizeTitle(cand));
    if (byNorm) return byNorm;
  }
  const stripped = normalizeTitle(stripUtagePrefix(cleaned));
  if (stripped) {
    const byBare = utageNormMap.get(stripped);
    if (byBare) return byBare;
  }
  return findCatalogSong(stripUtagePrefix(cleaned) || cleaned);
}

function normalizeDisplayedLevel(raw?: string): string {
  return (raw || '').replace(/[?\s]/g, '').trim();
}

function parseFallbackLevelValue(level?: string, fallback = 0): number {
  const cleaned = normalizeDisplayedLevel(level);
  const m = cleaned.match(/^(\d{1,2})(\+)?$/);
  if (!m) return fallback;
  const base = Number.parseInt(m[1], 10);
  return m[2] ? base + 0.6 : base;
}

function sheetMatchesSegaLevel(sheet: ZetarakuSheet, segaLevel?: string): boolean {
  const cleanedSega = normalizeDisplayedLevel(segaLevel);
  if (!cleanedSega || !/^\d{1,2}\+?$/.test(cleanedSega)) return true;
  if (normalizeDisplayedLevel(sheet.level) === cleanedSega) return true;
  const ilv = sheet.internalLevelValue ?? sheet.levelValue;
  if (typeof ilv === 'number' && Number.isFinite(ilv) && ilv >= 1) {
    const base = Math.floor(ilv + 1e-6);
    const frac = ilv - base;
    const derived = base >= 7 && base <= 14 && frac >= 0.59 ? `${base}+` : String(base);
    if (derived === cleanedSega) return true;
  }
  return false;
}

function buildMetadataForChart(
  entry: ZetarakuSong,
  chartType: ChartType,
  difficulty: Difficulty,
  chartTypeInferred = false
): {
  meta: SongCatalogMetadata;
  matchedSheet?: ZetarakuSheet;
  genreEn?: string;
  utageTypeFromSheet?: string;
} {
  const zType = chartType.toLowerCase();
  const zDiff = DIFF_TO_ZETARAKU[difficulty];

  const sheets = Array.isArray(entry.sheets) ? entry.sheets.filter((s) => s && typeof s === 'object') : [];
  const playableSheets = sheets.filter((s) => s.type === 'dx' || s.type === 'std');

  // Strict matching: never fall back to playableSheets[0] (Basic) or another difficulty
  let matchedSheet: ZetarakuSheet | undefined;
  if (chartType === 'UTAGE') {
    matchedSheet = sheets.find((s) => s.type === 'utage');
  } else {
    const exactMatch = playableSheets.find((s) => s.type === zType && s.difficulty === zDiff);
    if (exactMatch) {
      matchedSheet = exactMatch;
    } else if (chartTypeInferred) {
      const diffMatches = playableSheets.filter((s) => s.difficulty === zDiff);
      if (diffMatches.length === 1) {
        matchedSheet = diffMatches[0];
      }
    }
  }

  const utageTypeFromSheet =
    matchedSheet?.type === 'utage' && typeof matchedSheet.difficulty === 'string'
      ? matchedSheet.difficulty.replace(/[\[\]【】\s]/g, '').trim() || undefined
      : undefined;

  const otherCharts: CatalogSheetSummary[] = sheets
    .filter((s) => (s.type === 'dx' || s.type === 'std') && Object.hasOwn(DIFF_FROM_ZETARAKU, s.difficulty))
    .map((s) => ({
      type: s.type === 'dx' ? 'DX' : 'STD',
      difficulty: DIFF_FROM_ZETARAKU[s.difficulty],
      level: s.level,
      levelValue: s.internalLevelValue ?? s.levelValue,
      internalLevel: s.internalLevelValue ?? undefined,
      noteDesigner: s.noteDesigner && s.noteDesigner !== '-' ? s.noteDesigner : undefined,
      noteCounts: s.noteCounts,
      regions: s.regions,
      version: s.version || entry.version,
    }));

  const img = safeImageName(entry.imageName);
  const jacketUrl = img ? `${CDN_BASE}/img/cover-m/${img}` : undefined;
  const jacketFullUrl = img ? `${CDN_BASE}/img/cover/${img}` : undefined;

  const meta: SongCatalogMetadata = {
    artist: entry.artist || undefined,
    bpm: entry.bpm ?? null,
    version: matchedSheet?.version || entry.version || undefined,
    releaseDate: entry.releaseDate ?? null,
    isLocked: entry.isLocked,
    comment: entry.comment ?? null,
    jacketUrl,
    jacketFullUrl,
    noteDesigner:
      matchedSheet?.noteDesigner && matchedSheet.noteDesigner !== '-'
        ? matchedSheet.noteDesigner
        : undefined,
    noteCounts: matchedSheet?.noteCounts,
    regions: matchedSheet?.regions,
    otherCharts,
    zetarakuUrl: `https://arcade-songs.zetaraku.dev/maimai/?title=${encodeURIComponent(entry.title)}`,
  };

  return {
    meta,
    matchedSheet,
    utageTypeFromSheet,
    genreEn: Object.hasOwn(GENRE_TRANSLATIONS, entry.category)
      ? GENRE_TRANSLATIONS[entry.category]
      : entry.category,
  };
}

function calcRating(levelValue: number, ach: number, fc?: string): number {
  if (levelValue <= 0 || ach <= 0) return 0;
  const capped = Math.min(ach, 100.5);
  let factor = 5.0;
  if (ach >= 100.5) factor = 22.4;
  else if (ach >= 100.0) factor = 21.6;
  else if (ach >= 99.5) factor = 21.1;
  else if (ach >= 99.0) factor = 20.8;
  else if (ach >= 98.0) factor = 20.3;
  else if (ach >= 97.0) factor = 20.0;
  else if (ach >= 94.0) factor = 16.8;
  else if (ach >= 90.0) factor = 15.2;
  else if (ach >= 80.0) factor = 13.6;
  else if (ach >= 75.0) factor = 12.0;
  else if (ach >= 70.0) factor = 11.2;
  else if (ach >= 60.0) factor = 9.6;
  else if (ach >= 50.0) factor = 8.0;
  const base = Math.floor((levelValue * factor * capped) / 100);
  const apBonus = fc === 'AP' || fc === 'AP+' ? 1 : 0;
  return base > 0 ? base + apBonus : 0;
}

export function enrichSongScore(song: SongScore): SongScore {
  const isUtage = song.chartType === 'UTAGE';
  const entry = isUtage
    ? findUtageCatalogSong(song.title, song.utageType)
    : findCatalogSong(song.title);
  if (!entry) return song;

  const { meta, matchedSheet, genreEn, utageTypeFromSheet } = buildMetadataForChart(
    entry,
    song.chartType,
    song.difficulty,
    Boolean(song.chartTypeInferred)
  );

  const sheetLevelConsistent = !matchedSheet || isUtage || sheetMatchesSegaLevel(matchedSheet, song.level);
  const useSheetStats =
    Boolean(matchedSheet) && (!isUtage || matchedSheet?.type === 'utage') && sheetLevelConsistent;
  const levelValue =
    useSheetStats && (matchedSheet?.internalLevelValue || matchedSheet?.levelValue)
      ? (matchedSheet.internalLevelValue || matchedSheet.levelValue)
      : parseFallbackLevelValue(song.level, song.levelValue);
  const level =
    isUtage
      ? (song.level && song.level !== '?' ? song.level : matchedSheet?.level || song.level)
      : useSheetStats && matchedSheet?.level
        ? matchedSheet.level
        : song.level;
  const dxScoreMax =
    useSheetStats && matchedSheet?.noteCounts?.total && matchedSheet.noteCounts.total > 0
      ? matchedSheet.noteCounts.total * 3
      : song.dxScoreMax;

  // Keep dxScore proportional if demo data had an estimated max
  const adjustedDxScore =
    song.dxScoreMax > 0 && dxScoreMax !== song.dxScoreMax && song.dxScore > dxScoreMax
      ? Math.round((song.dxScore / song.dxScoreMax) * dxScoreMax)
      : song.dxScore;

  const { chartTypeInferred, ...baseSong } = song;
  const resolvedChartType: ChartType = isUtage
    ? 'UTAGE'
    : chartTypeInferred && matchedSheet?.type === 'std'
      ? 'STD'
      : chartTypeInferred && matchedSheet?.type === 'dx'
        ? 'DX'
        : baseSong.chartType;
  const utageType = isUtage ? baseSong.utageType || utageTypeFromSheet : undefined;

  return {
    ...baseSong,
    ...meta,
    chartType: resolvedChartType,
    ...(utageType ? { utageType } : {}),
    genre: isUtage ? 'UTAGE' : genreEn || baseSong.genre,
    level,
    levelValue,
    dxScore: adjustedDxScore,
    dxScoreMax,
    rating: isUtage ? 0 : calcRating(levelValue, baseSong.achievement, baseSong.fc),
    jacketUrl: meta.jacketUrl || baseSong.jacketUrl,
    jacketFullUrl: meta.jacketFullUrl || baseSong.jacketFullUrl,
  };
}

export function enrichPlayRecord(record: PlayRecord): PlayRecord {
  const isUtage = record.chartType === 'UTAGE';
  const entry = isUtage
    ? findUtageCatalogSong(record.title, record.utageType)
    : findCatalogSong(record.title);
  if (!entry) return record;

  const { meta, matchedSheet, utageTypeFromSheet } = buildMetadataForChart(
    entry,
    record.chartType,
    record.difficulty,
    Boolean(record.chartTypeInferred)
  );

  const sheetLevelConsistent = !matchedSheet || isUtage || sheetMatchesSegaLevel(matchedSheet, record.level);
  const useSheetStats =
    Boolean(matchedSheet) && (!isUtage || matchedSheet?.type === 'utage') && sheetLevelConsistent;
  const levelValue =
    useSheetStats && (matchedSheet?.internalLevelValue || matchedSheet?.levelValue)
      ? (matchedSheet.internalLevelValue || matchedSheet.levelValue)
      : parseFallbackLevelValue(record.level, record.levelValue);
  const level =
    isUtage
      ? (record.level && record.level !== '—' ? record.level : matchedSheet?.level || record.level)
      : useSheetStats && matchedSheet?.level
        ? matchedSheet.level
        : record.level;
  const dxScoreMax =
    useSheetStats && matchedSheet?.noteCounts?.total && matchedSheet.noteCounts.total > 0
      ? matchedSheet.noteCounts.total * 3
      : record.dxScoreMax;

  const { chartTypeInferred, ...baseRecord } = record;
  const resolvedChartType: ChartType = isUtage
    ? 'UTAGE'
    : chartTypeInferred && matchedSheet?.type === 'std'
      ? 'STD'
      : chartTypeInferred && matchedSheet?.type === 'dx'
        ? 'DX'
        : baseRecord.chartType;
  const utageType = isUtage ? baseRecord.utageType || utageTypeFromSheet : undefined;

  return {
    ...baseRecord,
    ...meta,
    chartType: resolvedChartType,
    ...(utageType ? { utageType } : {}),
    level,
    levelValue,
    dxScoreMax,
    rating: isUtage ? 0 : calcRating(levelValue, baseRecord.achievement, baseRecord.fc),
    notesDesigner: meta.noteDesigner || baseRecord.notesDesigner,
    jacketUrl: meta.jacketUrl || baseRecord.jacketUrl,
    jacketFullUrl: meta.jacketFullUrl || baseRecord.jacketFullUrl,
  };
}

export function enrichFavoriteSong(fav: FavoriteSongItem): FavoriteSongItem {
  const entry = findCatalogSong(fav.title);
  if (!entry) return fav;
  const img = safeImageName(entry.imageName);
  return {
    ...fav,
    artist: entry.artist || fav.artist,
    bpm: entry.bpm ?? null,
    version: entry.version || undefined,
    jacketUrl: img ? `${CDN_BASE}/img/cover-m/${img}` : fav.jacketUrl,
  };
}
