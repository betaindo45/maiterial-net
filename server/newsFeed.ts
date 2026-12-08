import type { NewsFeedResponse, NewsRegion } from '../src/types/maimai.js';
import {
  getNewsRegionMeta,
  INTL_NEWS_FEED_URL,
  isAllowedNewsUrl,
  JP_NEWS_FEED_URL,
  normalizeNewsRegion,
  parseIntlNoticesJson,
  parseJpNewsRss,
} from '../src/utils/newsParser.js';
import { safeFetch } from './servers.js';

const CACHE_TTL_MS = 15 * 60_000;
const MAX_FEED_BYTES = 2 * 1024 * 1024;

interface CacheEntry {
  expiresAt: number;
  data: NewsFeedResponse;
}

const memoryCache = new Map<NewsRegion, CacheEntry>();
const inFlight = new Map<NewsRegion, Promise<NewsFeedResponse>>();

async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const txt = await res.text();
    if (Buffer.byteLength(txt, 'utf8') > maxBytes) {
      throw new Error('News feed exceeded size limit.');
    }
    return txt;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        throw new Error('News feed exceeded size limit.');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function fetchFromOrigin(region: NewsRegion): Promise<NewsFeedResponse> {
  const url = region === 'jp' ? JP_NEWS_FEED_URL : INTL_NEWS_FEED_URL;
  if (!isAllowedNewsUrl(url)) {
    throw new Error('Disallowed news URL.');
  }

  const res = await safeFetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': 'MaiterialNet/1.0 (+https://github.com/betaindo45/maiterial-net)',
      Accept: region === 'jp' ? 'application/rss+xml, application/xml, text/xml' : 'application/json',
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    throw new Error(`Official news source responded with HTTP ${res.status}.`);
  }

  const rawText = await readTextCapped(res, MAX_FEED_BYTES);
  const items = region === 'jp' ? parseJpNewsRss(rawText) : parseIntlNoticesJson(rawText);
  const meta = getNewsRegionMeta(region);

  return {
    region,
    fetchedAt: new Date().toISOString(),
    cached: false,
    ...meta,
    items,
  };
}

export async function fetchOfficialNews(
  rawRegion?: string,
  forceRefresh = false
): Promise<NewsFeedResponse> {
  const region = normalizeNewsRegion(rawRegion);
  const now = Date.now();
  const cached = memoryCache.get(region);

  if (!forceRefresh && cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const pending = inFlight.get(region);
  if (pending) return pending;

  const task = fetchFromOrigin(region)
    .then((fresh) => {
      memoryCache.set(region, { expiresAt: Date.now() + CACHE_TTL_MS, data: fresh });
      return fresh;
    })
    .catch((err) => {
      if (cached) {
        return { ...cached.data, cached: true };
      }
      throw err;
    })
    .finally(() => {
      inFlight.delete(region);
    });

  inFlight.set(region, task);
  return task;
}
