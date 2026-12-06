import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { readResponseTextWithLimit, safeFetch } from './servers.js';
import type { EventMapMilestone } from '../src/types/maimai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GAMERCH_INDEX_URL = 'https://gamerch.com/maimai/533627';
const GAMERCH_AREA_INDEX_URL = 'https://gamerch.com/maimai/533950';
const GAMERCH_INFINITE_URL = 'https://gamerch.com/maimai/533908';
const CACHE_DIR = path.resolve(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'gamerch-chiho.json');
const INDEX_TTL_MS = 24 * 60 * 60 * 1000;
const PAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_GAMERCH_HTML_BYTES = 5 * 1024 * 1024;
const MAX_CACHE_FILE_BYTES = 8 * 1024 * 1024;
const MAX_PAGES_PER_LOOKUP = 5;
const MAX_CHIHOS = 2500;
const MAX_DIRECT_LINKS = 1200;
const MAX_PARSED_PAGES = 250;
const MAX_VERSIONS = 80;
const MAX_AREA_PAGES = 80;
const SAFE_ANCHOR_RE = /^[A-Za-z0-9_-]{1,128}$/;

function isSafeDictKey(key: string): boolean {
  return Boolean(key) && key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

function normalizeGamerchUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim(), 'https://gamerch.com');
    if (u.protocol !== 'https:') return null;
    if (u.hostname.toLowerCase() !== 'gamerch.com') return null;
    if (u.port !== '' && u.port !== '443') return null;
    if (u.username || u.password) return null;
    if (!/^\/maimai\/\d+$/.test(u.pathname)) return null;
    return `https://gamerch.com${u.pathname}`;
  } catch {
    return null;
  }
}

function sanitizeAnchorId(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_ANCHOR_RE.test(trimmed) ? trimmed : undefined;
}

export interface GamerchChihoMilestone {
  distanceKm: number;
  rewardType: EventMapMilestone['rewardType'];
  rewardName: string;
  rawType: string;
}

export interface GamerchChihoEntry {
  name: string;
  normalizedName: string;
  version?: string;
  period?: string;
  totalKm: number;
  wikiUrl: string;
  milestones: GamerchChihoMilestone[];
}

interface GamerchCacheSchema {
  indexFetchedAt: number;
  versions: Array<{ version: string; url: string }>;
  areaPages: Array<{ areaName: string; url: string }>;
  directLinks: Record<string, { name: string; url: string; hash?: string }>;
  parsedPages: Record<string, number>;
  chihos: Record<string, GamerchChihoEntry>;
}

const DEFAULT_VERSIONS: Array<{ version: string; url: string }> = [
  { version: 'MAGiCAL', url: 'https://gamerch.com/maimai/1039451' },
  { version: 'CiRCLE PLUS', url: 'https://gamerch.com/maimai/1014763' },
  { version: 'CiRCLE', url: 'https://gamerch.com/maimai/973984' },
  { version: 'PRiSM PLUS', url: 'https://gamerch.com/maimai/941805' },
  { version: 'PRiSM', url: 'https://gamerch.com/maimai/910515' },
  { version: 'BUDDiES PLUS', url: 'https://gamerch.com/maimai/871568' },
  { version: 'BUDDiES', url: 'https://gamerch.com/maimai/839192' },
  { version: 'FESTiVAL PLUS', url: 'https://gamerch.com/maimai/797298' },
  { version: 'FESTiVAL', url: 'https://gamerch.com/maimai/714449' },
  { version: 'UNiVERSE PLUS', url: 'https://gamerch.com/maimai/534688' },
  { version: 'UNiVERSE', url: 'https://gamerch.com/maimai/534104' },
  { version: 'Splash PLUS', url: 'https://gamerch.com/maimai/533946' },
  { version: 'Splash', url: 'https://gamerch.com/maimai/533913' },
  { version: 'でらっくす PLUS', url: 'https://gamerch.com/maimai/533869' },
  { version: 'でらっくす', url: 'https://gamerch.com/maimai/533828' },
];

const DEFAULT_AREA_PAGES: Array<{ areaName: string; url: string }> = [
  { areaName: 'はじまりエリア', url: 'https://gamerch.com/maimai/533997' },
  { areaName: '終末エリア', url: 'https://gamerch.com/maimai/534050' },
  { areaName: '世界樹エリア', url: 'https://gamerch.com/maimai/534020' },
  { areaName: '黒薔薇エリア', url: 'https://gamerch.com/maimai/534027' },
  { areaName: '神様エリア', url: 'https://gamerch.com/maimai/533907' },
  { areaName: '青春エリア', url: 'https://gamerch.com/maimai/534028' },
  { areaName: 'プリズムエリア', url: 'https://gamerch.com/maimai/534019' },
  { areaName: '無限ちほー', url: GAMERCH_INFINITE_URL },
];

const VERSION_RELEASE_DATES: Array<{ version: string; start: string }> = [
  { version: 'MAGiCAL', start: '2026/09/17' },
  { version: 'CiRCLE PLUS', start: '2026/03/19' },
  { version: 'CiRCLE', start: '2025/09/18' },
  { version: 'PRiSM PLUS', start: '2025/03/13' },
  { version: 'PRiSM', start: '2024/09/12' },
  { version: 'BUDDiES PLUS', start: '2024/03/21' },
  { version: 'BUDDiES', start: '2023/09/14' },
  { version: 'FESTiVAL PLUS', start: '2023/03/23' },
  { version: 'FESTiVAL', start: '2022/09/15' },
  { version: 'UNiVERSE PLUS', start: '2022/03/24' },
  { version: 'UNiVERSE', start: '2021/09/16' },
  { version: 'Splash PLUS', start: '2021/03/18' },
  { version: 'Splash', start: '2020/09/17' },
  { version: 'でらっくす PLUS', start: '2020/01/23' },
  { version: 'でらっくす', start: '2019/07/11' },
];

let cache: GamerchCacheSchema = {
  indexFetchedAt: 0,
  versions: [...DEFAULT_VERSIONS],
  areaPages: [...DEFAULT_AREA_PAGES],
  directLinks: Object.create(null),
  parsedPages: Object.create(null),
  chihos: Object.create(null),
};
let cacheLoadedFromDisk = false;
let indexPromise: Promise<void> | null = null;
const inflightPageFetches = new Map<string, Promise<void>>();

export function normalizeChihoName(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\[編集\]/g, '')
    .replace(/\*\d+/g, '')
    .replace(/[\s　・･'"`’“”\-_~～!！?？:：()（）\[\]【】]/g, '')
    .trim();
}

function inferVersionFromDateText(text?: string): string | undefined {
  if (!text) return undefined;
  const m = text.match(/(20\d{2})\/(\d{1,2})\/(\d{1,2})/);
  if (!m) return undefined;
  const iso = `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
  for (const v of VERSION_RELEASE_DATES) {
    if (iso >= v.start) return v.version;
  }
  return 'でらっくす';
}

function mapRewardType(rawType: string): EventMapMilestone['rewardType'] {
  const t = rawType.normalize('NFKC');
  if (/課題曲|解禁楽曲|楽曲|パーフェクトチャレンジ|ちほー曲|曲/.test(t)) return 'Song';
  if (/つあーメンバー|ツアーメンバー|キャラ/.test(t)) return 'Tour Member';
  if (/パートナー/.test(t)) return 'Partner';
  if (/ネームプレート|プレート/.test(t)) return 'Nameplate';
  if (/フレーム/.test(t)) return 'Frame';
  if (/アイコン/.test(t)) return 'Icon';
  if (/称号/.test(t)) return 'Title';
  return 'Item';
}

function loadCacheFromDisk(): void {
  if (cacheLoadedFromDisk) return;
  cacheLoadedFromDisk = true;
  try {
    if (!fs.existsSync(CACHE_FILE)) return;
    const lstat = fs.lstatSync(CACHE_FILE);
    if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > MAX_CACHE_FILE_BYTES) return;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GamerchCacheSchema>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

    const versions: Array<{ version: string; url: string }> = [];
    if (Array.isArray(parsed.versions)) {
      for (const v of parsed.versions) {
        if (versions.length >= MAX_VERSIONS) break;
        const cleanUrl = normalizeGamerchUrl(v?.url);
        if (typeof v?.version === 'string' && v.version.trim() && cleanUrl) {
          versions.push({ version: v.version.trim(), url: cleanUrl });
        }
      }
    }

    const areaPages: Array<{ areaName: string; url: string }> = [];
    if (Array.isArray(parsed.areaPages)) {
      for (const a of parsed.areaPages) {
        if (areaPages.length >= MAX_AREA_PAGES) break;
        const cleanUrl = normalizeGamerchUrl(a?.url);
        if (typeof a?.areaName === 'string' && a.areaName.trim() && cleanUrl) {
          areaPages.push({ areaName: a.areaName.trim(), url: cleanUrl });
        }
      }
    }

    const directLinks: Record<string, { name: string; url: string; hash?: string }> = Object.create(null);
    if (parsed.directLinks && typeof parsed.directLinks === 'object' && !Array.isArray(parsed.directLinks)) {
      let count = 0;
      for (const [k, v] of Object.entries(parsed.directLinks)) {
        if (count >= MAX_DIRECT_LINKS) break;
        const cleanUrl = normalizeGamerchUrl(v?.url);
        if (isSafeDictKey(k) && typeof v?.name === 'string' && cleanUrl) {
          directLinks[k] = { name: v.name, url: cleanUrl, hash: sanitizeAnchorId(v.hash) };
          count++;
        }
      }
    }

    const parsedPages: Record<string, number> = Object.create(null);
    if (parsed.parsedPages && typeof parsed.parsedPages === 'object' && !Array.isArray(parsed.parsedPages)) {
      let count = 0;
      for (const [k, v] of Object.entries(parsed.parsedPages)) {
        if (count >= MAX_PARSED_PAGES) break;
        const cleanUrl = normalizeGamerchUrl(k);
        if (cleanUrl && typeof v === 'number' && Number.isFinite(v)) {
          parsedPages[cleanUrl] = v;
          count++;
        }
      }
    }

    const chihos: Record<string, GamerchChihoEntry> = Object.create(null);
    if (parsed.chihos && typeof parsed.chihos === 'object' && !Array.isArray(parsed.chihos)) {
      let count = 0;
      for (const [k, entry] of Object.entries(parsed.chihos)) {
        if (count >= MAX_CHIHOS) break;
        if (
          !isSafeDictKey(k) ||
          !entry ||
          typeof entry !== 'object' ||
          typeof entry.name !== 'string' ||
          typeof entry.normalizedName !== 'string' ||
          !Array.isArray(entry.milestones)
        ) {
          continue;
        }
        const [rawBase, rawHash] = String(entry.wikiUrl || '').split('#');
        const cleanBase = normalizeGamerchUrl(rawBase) || GAMERCH_INDEX_URL;
        const safeHash = sanitizeAnchorId(rawHash);
        chihos[k] = {
          ...entry,
          wikiUrl: safeHash ? `${cleanBase}#${safeHash}` : cleanBase,
        };
        count++;
      }
    }

    cache = {
      indexFetchedAt: typeof parsed.indexFetchedAt === 'number' && Number.isFinite(parsed.indexFetchedAt) ? parsed.indexFetchedAt : 0,
      versions: versions.length ? versions : [...DEFAULT_VERSIONS],
      areaPages: areaPages.length ? areaPages : [...DEFAULT_AREA_PAGES],
      directLinks,
      parsedPages,
      chihos,
    };
  } catch {
    // ignore corrupt disk cache
  }
}

function saveCacheToDisk(): void {
  const tmpFile = `${CACHE_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmpFile, JSON.stringify(cache), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, CACHE_FILE);
  } catch {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

async function fetchGamerchHtml(rawUrl: string): Promise<string | null> {
  let currentUrl = normalizeGamerchUrl(rawUrl);
  if (!currentUrl) return null;

  try {
    for (let hop = 0; hop <= 4; hop++) {
      const res = await safeFetch(currentUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      const loc = res.headers.get('location');
      if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
        await res.body?.cancel().catch(() => {});
        const nextUrl = normalizeGamerchUrl(new URL(loc, currentUrl).toString());
        if (!nextUrl) return null;
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      return await readResponseTextWithLimit(res, MAX_GAMERCH_HTML_BYTES);
    }
    return null;
  } catch {
    return null;
  }
}

function parseRewardTable($: cheerio.CheerioAPI, $table: cheerio.Cheerio<any>): GamerchChihoMilestone[] {
  const rows = $table.find('tr').toArray();
  if (rows.length < 2) return [];

  const headerCells = $(rows[0])
    .find('th, td')
    .map((_, c) => $(c).text().replace(/\s+/g, ' ').trim())
    .get();
  const headerText = headerCells.join(' ');
  if (!/距離/.test(headerText) || !/報酬/.test(headerText)) return [];

  // Prefer explicit 距離[km] column when both [m] and [km] columns exist
  let kmCol = headerCells.findIndex((h) => /距離\s*\[?\s*km/i.test(h));
  let isMetersOnly = false;
  if (kmCol === -1) {
    kmCol = headerCells.findIndex((h) => /距離/.test(h));
    if (kmCol >= 0 && /\[m\]/i.test(headerCells[kmCol])) {
      isMetersOnly = true;
    }
  }
  const typeCol = headerCells.findIndex((h) => /種類|タイプ/.test(h));
  const rewardCol = headerCells.findIndex((h) => /報酬(?!の)/.test(h));
  const colCount = headerCells.length;

  const milestones: GamerchChihoMilestone[] = [];
  let lastDistanceKm = 0;

  for (let r = 1; r < rows.length; r++) {
    const cells = $(rows[r])
      .find('th, td')
      .map((_, c) => $(c).text().replace(/\s+/g, ' ').trim())
      .get();
    if (cells.length < 2) continue;

    let distRaw = '';
    let rawType = '';
    let rewardName = '';

    if (cells.length >= colCount) {
      distRaw = kmCol >= 0 ? cells[kmCol] || '' : cells[0] || '';
      // If Splash km column is blank on row 0 ("0 | つあーメンバー | ..."), fall back to col 0
      if (!distRaw && kmCol > 0) distRaw = cells[0] || '';
      rawType = typeCol >= 0 ? cells[typeCol] || '' : cells[cells.length - 2] || '';
      rewardName = rewardCol >= 0 ? cells[rewardCol] || '' : cells[cells.length - 1] || '';
    } else if (cells.length === colCount - 1) {
      // One column was rowspanned (commonly distance or legacy meter column)
      if (kmCol === 1 && cells.length === 3 && /^\d[\d,]*$/.test(cells[0])) {
        // e.g. "0 | つあーメンバー | Name" when 距離[m] & 距離[km] collapsed into 1 cell
        distRaw = cells[0];
        rawType = cells[1];
        rewardName = cells[2];
      } else {
        distRaw = String(lastDistanceKm);
        rawType = cells[cells.length - 2] || '';
        rewardName = cells[cells.length - 1] || '';
      }
    } else {
      // 2 cells: [type, reward] under a rowspanned distance cell
      distRaw = String(lastDistanceKm);
      rawType = cells[0] || '';
      rewardName = cells[1] || '';
    }

    rewardName = rewardName.replace(/\*\d+/g, '').replace(/\s+/g, ' ').trim();
    if (!rewardName || rewardName === '-' || rewardName === '―') continue;

    const numMatch = distRaw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    let distanceKm = numMatch ? Math.round(parseFloat(numMatch[1])) : lastDistanceKm;
    if (isMetersOnly && distanceKm > 0 && !/km/i.test(distRaw)) {
      // Legacy DX meter distances (e.g. 2000m -> 2km) only if meters-only table
      distanceKm = Math.max(1, Math.round(distanceKm / 1000));
    }
    lastDistanceKm = distanceKm;

    milestones.push({
      distanceKm,
      rewardType: mapRewardType(rawType),
      rewardName,
      rawType: rawType || 'Item',
    });
  }

  return milestones;
}

function parseGamerchChihoPage(
  html: string,
  pageUrl: string,
  defaultVersion?: string
): GamerchChihoEntry[] {
  const $ = cheerio.load(html);
  const parsed: GamerchChihoEntry[] = [];
  const baseUrl = pageUrl.split('#')[0];

  $('h3').each((_, el) => {
    const rawHeading = $(el).text().replace(/\[編集\]/g, '').replace(/\s+/g, ' ').trim();
    if (!rawHeading || rawHeading.length < 2) return;
    if (/^(?:つあーメンバー|移動距離|ステータス|ちほーとは|遊び方)/.test(rawHeading)) return;

    const anchorId = $(el).attr('id') || $(el).find('[id]').first().attr('id') || undefined;
    let cur = $(el).next();
    let period: string | undefined;
    let milestones: GamerchChihoMilestone[] = [];
    let steps = 0;

    while (cur.length && !/^h[23]$/i.test(cur[0].tagName) && steps < 40) {
      const txt = cur.text().replace(/\s+/g, ' ').trim();
      if (!period && /(?:開催期間|出現期間|期間)/.test(txt) && /20\d{2}\/\d{1,2}\/\d{1,2}/.test(txt)) {
        const pMatch = txt.match(/(?:開催期間|出現期間)\s*[：:]\s*([^\n]{8,60})/);
        period = (pMatch ? pMatch[1] : txt).slice(0, 80).trim();
      }

      if (milestones.length === 0) {
        const tables = cur.is('table') ? [cur] : cur.find('table').toArray().map((t) => $(t));
        for (const $tbl of tables) {
          const ms = parseRewardTable($, $tbl);
          if (ms.length > 0) {
            milestones = ms;
            break;
          }
        }
      }
      cur = cur.next();
      steps++;
    }

    if (milestones.length === 0) return;

    const totalKm = milestones.reduce((mx, m) => Math.max(mx, m.distanceKm), 0);
    const normalizedName = normalizeChihoName(rawHeading);
    if (!normalizedName) return;

    const safeBase = normalizeGamerchUrl(baseUrl) || GAMERCH_INDEX_URL;
    const safeAnchor = sanitizeAnchorId(anchorId);
    const version = defaultVersion || inferVersionFromDateText(period);
    const entry: GamerchChihoEntry = {
      name: rawHeading,
      normalizedName,
      version,
      period,
      totalKm,
      wikiUrl: safeAnchor ? `${safeBase}#${safeAnchor}` : safeBase,
      milestones,
    };
    parsed.push(entry);
    if (isSafeDictKey(normalizedName) && (Object.hasOwn(cache.chihos, normalizedName) || Object.keys(cache.chihos).length < MAX_CHIHOS)) {
      cache.chihos[normalizedName] = entry;
    }
  });

  const safeBaseKey = normalizeGamerchUrl(baseUrl);
  if (safeBaseKey && (Object.hasOwn(cache.parsedPages, safeBaseKey) || Object.keys(cache.parsedPages).length < MAX_PARSED_PAGES)) {
    cache.parsedPages[safeBaseKey] = Date.now();
  }
  return parsed;
}

export async function ensureGamerchIndexLoaded(): Promise<void> {
  loadCacheFromDisk();
  if (Date.now() - cache.indexFetchedAt < INDEX_TTL_MS && Object.keys(cache.directLinks).length > 0) {
    return;
  }
  if (indexPromise) return indexPromise;

  indexPromise = (async () => {
    try {
      const indexHtml = await fetchGamerchHtml(GAMERCH_INDEX_URL);
      if (indexHtml) {
        const $ = cheerio.load(indexHtml);

        // 1. Parse inline active event chihos right on 533627
        parseGamerchChihoPage(indexHtml, GAMERCH_INDEX_URL);

        // 2. Collect direct links for 常設ちほー / イベントちほー(開催中・復刻開催)
        $('a[href*="gamerch.com/maimai/"]').each((_, a) => {
          const href = $(a).attr('href') || '';
          const text = $(a).text().replace(/\s+/g, ' ').trim();
          if (!text) return;
          const [rawBase, rawHash] = href.split('#');
          const cleanUrl = normalizeGamerchUrl(rawBase);
          if (!cleanUrl) return;
          if (text.includes('ちほー') && !text.includes('一覧') && !text.includes('編集')) {
            const norm = normalizeChihoName(text);
            if (isSafeDictKey(norm) && Object.keys(cache.directLinks).length < MAX_DIRECT_LINKS) {
              cache.directLinks[norm] = { name: text, url: cleanUrl, hash: sanitizeAnchorId(rawHash) };
            }
          }
        });

        // 3. Collect version pages under 終了イベントちほー一覧
        const discoveredVersions: Array<{ version: string; url: string }> = [];
        const seenVerUrls = new Set<string>();
        $('h2').each((_, el) => {
          if (!$(el).text().includes('終了イベントちほー一覧')) return;
          let cur = $(el).next();
          let steps = 0;
          while (cur.length && !/^h2$/i.test(cur[0].tagName) && steps < 6) {
            cur.find('a[href*="gamerch.com/maimai/"]').each((__, a) => {
              if (discoveredVersions.length >= MAX_VERSIONS) return;
              const url = normalizeGamerchUrl(($(a).attr('href') || '').split('#')[0]);
              const version = $(a).text().replace(/\s+/g, ' ').trim();
              if (version && url && !seenVerUrls.has(url)) {
                seenVerUrls.add(url);
                discoveredVersions.push({ version, url });
              }
            });
            cur = cur.next();
            steps++;
          }
        });
        if (discoveredVersions.length >= 5) {
          cache.versions = discoveredVersions;
        }
      }

      // 4. Discover permanent area pages from 533950
      const areaHtml = await fetchGamerchHtml(GAMERCH_AREA_INDEX_URL);
      if (areaHtml) {
        const $a = cheerio.load(areaHtml);
        const discoveredAreas: Array<{ areaName: string; url: string }> = [];
        const seenAreaUrls = new Set<string>();
        $a('a[href*="gamerch.com/maimai/"]').each((_, a) => {
          if (discoveredAreas.length >= MAX_AREA_PAGES) return;
          const url = normalizeGamerchUrl(($a(a).attr('href') || '').split('#')[0]);
          const areaName = $a(a).text().replace(/\s+/g, ' ').trim();
          if (areaName.includes('エリア') && url && !seenAreaUrls.has(url)) {
            seenAreaUrls.add(url);
            discoveredAreas.push({ areaName, url });
          }
        });
        if (discoveredAreas.length >= 4) {
          discoveredAreas.push({ areaName: '無限ちほー', url: GAMERCH_INFINITE_URL });
          cache.areaPages = discoveredAreas;
        }
      }

      cache.indexFetchedAt = Date.now();
      saveCacheToDisk();
    } finally {
      indexPromise = null;
    }
  })();

  return indexPromise;
}

function findInMemoryCache(chihoName: string): GamerchChihoEntry | null {
  const norm = normalizeChihoName(chihoName);
  if (!isSafeDictKey(norm)) return null;
  if (Object.hasOwn(cache.chihos, norm)) return cache.chihos[norm];

  // Try without trailing ちほー suffix or minor spacing variations
  const stripped = norm.replace(/ちほー$/, '');
  for (const entry of Object.values(cache.chihos)) {
    if (entry.normalizedName === norm) return entry;
    if (stripped.length >= 3 && entry.normalizedName.replace(/ちほー$/, '') === stripped) {
      return entry;
    }
  }

  // Soft substring fallback only for sufficiently specific names (>= 5 chars)
  if (norm.length >= 5) {
    let best: GamerchChihoEntry | null = null;
    let bestDiff = Infinity;
    for (const entry of Object.values(cache.chihos)) {
      if (entry.normalizedName.includes(norm) || norm.includes(entry.normalizedName)) {
        const diff = Math.abs(entry.normalizedName.length - norm.length);
        // Avoid matching "天界ちほー" to "天界ちほー7" (different trailing digit)
        const numA = norm.match(/(\d+)$/)?.[1] || '';
        const numB = entry.normalizedName.match(/(\d+)$/)?.[1] || '';
        if (numA !== numB) continue;
        if (diff < bestDiff) {
          bestDiff = diff;
          best = entry;
        }
      }
    }
    if (best && bestDiff <= 4) return best;
  }

  return null;
}

async function fetchAndParsePageIfNeeded(url: string, versionLabel?: string): Promise<void> {
  const cleanUrl = normalizeGamerchUrl(url.split('#')[0]);
  if (!cleanUrl) return;
  const lastParsed = Object.hasOwn(cache.parsedPages, cleanUrl) ? cache.parsedPages[cleanUrl] : 0;
  if (Date.now() - lastParsed < PAGE_TTL_MS) return;

  const existing = inflightPageFetches.get(cleanUrl);
  if (existing) return existing;

  const task = (async () => {
    try {
      const html = await fetchGamerchHtml(cleanUrl);
      if (!html) return;
      parseGamerchChihoPage(html, cleanUrl, versionLabel);
      saveCacheToDisk();
    } finally {
      inflightPageFetches.delete(cleanUrl);
    }
  })();
  inflightPageFetches.set(cleanUrl, task);
  return task;
}

export async function lookupChihoFromGamerch(
  chihoName: string,
  opts?: { versionHint?: string; mapType?: 'Event' | 'Chiho' }
): Promise<GamerchChihoEntry | null> {
  if (!chihoName || chihoName.trim().length < 2) return null;
  await ensureGamerchIndexLoaded();

  // 1. Instant cache hit
  const cached = findInMemoryCache(chihoName);
  if (cached) return cached;

  const norm = normalizeChihoName(chihoName);

  // 2. Direct link from 533627 (常設ちほー / 復刻イベント / etc.)
  const direct = isSafeDictKey(norm) && Object.hasOwn(cache.directLinks, norm) ? cache.directLinks[norm] : undefined;
  if (direct) {
    await fetchAndParsePageIfNeeded(direct.url);
    const hit = findInMemoryCache(chihoName);
    if (hit) return hit;
  }

  // 3. Version-targeted lookup if versionHint was supplied
  if (opts?.versionHint) {
    const vNorm = opts.versionHint.toLowerCase().trim();
    const matchedVer = cache.versions.find(
      (v) => v.version.toLowerCase() === vNorm || v.version.toLowerCase().includes(vNorm)
    );
    if (matchedVer) {
      await fetchAndParsePageIfNeeded(matchedVer.url, matchedVer.version);
      const hit = findInMemoryCache(chihoName);
      if (hit) return hit;
    }
  }

  // 4. Search permanent area pages first for Chiho maps, or version pages first for Event maps
  const searchOrder: Array<{ url: string; version?: string }> =
    opts?.mapType === 'Event'
      ? [
          ...cache.versions.map((v) => ({ url: v.url, version: v.version })),
          ...cache.areaPages.map((a) => ({ url: a.url })),
        ]
      : [
          ...cache.areaPages.map((a) => ({ url: a.url })),
          ...cache.versions.map((v) => ({ url: v.url, version: v.version })),
        ];

  // Bounded per-lookup fetch budget prevents unauthenticated crawl amplification
  let fetchedCount = 0;
  for (const target of searchOrder) {
    if (fetchedCount >= MAX_PAGES_PER_LOOKUP) break;
    const cleanUrl = normalizeGamerchUrl(target.url.split('#')[0]);
    if (!cleanUrl) continue;
    const lastParsed = Object.hasOwn(cache.parsedPages, cleanUrl) ? cache.parsedPages[cleanUrl] : 0;
    if (Date.now() - lastParsed < PAGE_TTL_MS) continue;
    fetchedCount += 1;
    await fetchAndParsePageIfNeeded(cleanUrl, target.version);
    const hit = findInMemoryCache(chihoName);
    if (hit) return hit;
  }

  return findInMemoryCache(chihoName);
}

export function getCachedChihoSync(chihoName: string): GamerchChihoEntry | null {
  loadCacheFromDisk();
  return findInMemoryCache(chihoName);
}

export async function listGamerchVersions(): Promise<Array<{ version: string; url: string }>> {
  await ensureGamerchIndexLoaded();
  return [
    { version: 'Active Events', url: GAMERCH_INDEX_URL },
    { version: 'Permanent Areas', url: GAMERCH_AREA_INDEX_URL },
    ...cache.versions,
  ];
}

export async function searchGamerchChihosByVersion(params: {
  version?: string;
  query?: string;
}): Promise<{
  versions: Array<{ version: string; url: string }>;
  selectedVersion: string;
  results: GamerchChihoEntry[];
}> {
  await ensureGamerchIndexLoaded();
  const versions = await listGamerchVersions();
  const selectedVersion = params.version || 'Active Events';

  if (selectedVersion === 'Permanent Areas') {
    for (const area of cache.areaPages) {
      await fetchAndParsePageIfNeeded(area.url);
    }
  } else if (selectedVersion !== 'Active Events') {
    const matchedVer = cache.versions.find(
      (v) => v.version.toLowerCase() === selectedVersion.toLowerCase()
    );
    if (matchedVer) {
      await fetchAndParsePageIfNeeded(matchedVer.url, matchedVer.version);
    }
  }

  const qNorm = params.query ? normalizeChihoName(params.query) : '';
  let entries = Object.values(cache.chihos);

  if (selectedVersion === 'Active Events') {
    entries = entries.filter((e) => e.wikiUrl.startsWith(GAMERCH_INDEX_URL));
  } else if (selectedVersion === 'Permanent Areas') {
    const areaUrls = new Set(cache.areaPages.map((a) => a.url));
    entries = entries.filter((e) => areaUrls.has(e.wikiUrl.split('#')[0]));
  } else {
    entries = entries.filter(
      (e) => (e.version || '').toLowerCase() === selectedVersion.toLowerCase()
    );
  }

  if (qNorm) {
    entries = entries.filter(
      (e) =>
        e.normalizedName.includes(qNorm) ||
        e.name.toLowerCase().includes((params.query || '').toLowerCase()) ||
        e.milestones.some((m) => m.rewardName.toLowerCase().includes((params.query || '').toLowerCase()))
    );
  }

  entries.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  return { versions, selectedVersion, results: entries };
}
