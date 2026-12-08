import type { NewsFeedResponse, NewsRegion } from '../types/maimai';
import {
  getNewsRegionMeta,
  INTL_NEWS_FEED_URL,
  isAllowedNewsUrl,
  JP_NEWS_FEED_URL,
  normalizeNewsRegion,
  parseIntlNoticesJson,
  parseJpNewsRss,
} from '../utils/newsParser';
import { nativeHttpText } from './nativeHttp';

const CACHE_TTL_MS = 15 * 60_000;
const STORAGE_PREFIX = 'mdxm_news_cache_v1_';

interface StoredNewsCache {
  expiresAt: number;
  data: NewsFeedResponse;
}

const memoryCache = new Map<NewsRegion, StoredNewsCache>();
const inFlight = new Map<NewsRegion, Promise<NewsFeedResponse>>();

function loadStoredCache(region: NewsRegion): StoredNewsCache | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${region}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredNewsCache;
    if (parsed && parsed.data && Array.isArray(parsed.data.items)) {
      return parsed;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

function saveStoredCache(region: NewsRegion, entry: StoredNewsCache): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${region}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

async function fetchFromOriginOnDevice(region: NewsRegion): Promise<NewsFeedResponse> {
  const url = region === 'jp' ? JP_NEWS_FEED_URL : INTL_NEWS_FEED_URL;
  const res = await nativeHttpText(
    url,
    {
      'User-Agent': 'MaiterialNet/1.0',
      Accept: region === 'jp' ? 'application/rss+xml, application/xml, text/xml' : 'application/json',
    },
    12_000,
    {
      isAllowedUrl: isAllowedNewsUrl,
      maxChars: 2 * 1024 * 1024,
      maxRedirects: 3,
    }
  );

  if (!res.ok || !res.text) {
    throw new Error(`Official news source responded with HTTP ${res.status || 'network error'}.`);
  }

  const items = region === 'jp' ? parseJpNewsRss(res.text) : parseIntlNoticesJson(res.text);
  const meta = getNewsRegionMeta(region);

  return {
    region,
    fetchedAt: new Date().toISOString(),
    cached: false,
    ...meta,
    items,
  };
}

export async function fetchOfficialNewsOnDevice(
  rawRegion?: string | null,
  forceRefresh = false
): Promise<NewsFeedResponse> {
  const region = normalizeNewsRegion(rawRegion);
  const now = Date.now();
  const cached = memoryCache.get(region) || loadStoredCache(region);

  if (cached && !memoryCache.has(region)) {
    memoryCache.set(region, cached);
  }

  if (!forceRefresh && cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const pending = inFlight.get(region);
  if (pending) return pending;

  const task = fetchFromOriginOnDevice(region)
    .then((fresh) => {
      const entry: StoredNewsCache = { expiresAt: Date.now() + CACHE_TTL_MS, data: fresh };
      memoryCache.set(region, entry);
      saveStoredCache(region, entry);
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
