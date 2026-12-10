import type { NewsArticleItem, NewsFeedResponse, NewsRegion } from '../types/maimai';
import {
  getNewsRegionMeta,
  INTL_FB_REPO_FEED_URL,
  INTL_NEWS_FEED_URL,
  INTL_PORTAL_STATUS_URL,
  isAllowedNewsUrl,
  isSafeCustomBridgeUrl,
  JP_NEWS_FEED_URL,
  mergeIntlNewsItems,
  normalizeNewsRegion,
  parseIntlFacebookBridgeFeed,
  parseIntlNoticesJson,
  parseJpNewsRss,
  parsePortalMaintenanceHtml,
} from '../utils/newsParser';
import { nativeHttpText } from './nativeHttp';

const CACHE_TTL_MS = 15 * 60_000;
const STORAGE_PREFIX = 'mdxm_news_cache_v3_';

interface StoredNewsCache {
  expiresAt: number;
  data: NewsFeedResponse;
}

const memoryCache = new Map<string, StoredNewsCache>();
const inFlight = new Map<string, Promise<NewsFeedResponse>>();

function loadStoredCache(cacheKey: string): StoredNewsCache | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${cacheKey}`);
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

function saveStoredCache(cacheKey: string, entry: StoredNewsCache): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

async function fetchFromOriginOnDevice(
  region: NewsRegion,
  customBridgeUrl?: string
): Promise<NewsFeedResponse> {
  const meta = getNewsRegionMeta(region);

  if (region === 'jp') {
    const res = await nativeHttpText(
      JP_NEWS_FEED_URL,
      {
        'User-Agent': 'MaiterialNet/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml',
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
    return {
      region,
      fetchedAt: new Date().toISOString(),
      cached: false,
      ...meta,
      items: parseJpNewsRss(res.text),
    };
  }

  const normalizedCustom =
    customBridgeUrl && isSafeCustomBridgeUrl(customBridgeUrl) ? customBridgeUrl.trim() : undefined;
  const bridgeUrl = normalizedCustom || INTL_FB_REPO_FEED_URL;
  const bridgeLabel = normalizedCustom ? 'Custom Facebook Bridge' : 'Official Facebook (Synced)';

  const [noticesSettled, fbSettled, maintSettled] = await Promise.allSettled([
    nativeHttpText(
      INTL_NEWS_FEED_URL,
      { 'User-Agent': 'MaiterialNet/1.0', Accept: 'application/json' },
      12_000,
      { isAllowedUrl: isAllowedNewsUrl, maxChars: 2 * 1024 * 1024, maxRedirects: 3 }
    ),
    nativeHttpText(
      bridgeUrl,
      {
        'User-Agent': 'MaiterialNet/1.0',
        Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml',
      },
      10_000,
      {
        isAllowedUrl: normalizedCustom ? isSafeCustomBridgeUrl : isAllowedNewsUrl,
        maxChars: 2 * 1024 * 1024,
        maxRedirects: 3,
      }
    ),
    nativeHttpText(
      INTL_PORTAL_STATUS_URL,
      { 'User-Agent': 'MaiterialNet/1.0', Accept: 'text/html,application/xhtml+xml' },
      5_000,
      { isAllowedUrl: isAllowedNewsUrl, maxChars: 512 * 1024, maxRedirects: 0 }
    ),
  ]);

  let noticeItems: NewsArticleItem[] = [];
  if (noticesSettled.status === 'fulfilled' && noticesSettled.value.ok && noticesSettled.value.text) {
    noticeItems = parseIntlNoticesJson(noticesSettled.value.text);
  }

  let fbItems: NewsArticleItem[] = [];
  let facebookBridgeActive = false;
  if (fbSettled.status === 'fulfilled' && fbSettled.value.ok && fbSettled.value.text) {
    fbItems = parseIntlFacebookBridgeFeed(fbSettled.value.text, bridgeLabel);
    facebookBridgeActive = fbItems.length > 0;
  }

  let maintItems: NewsArticleItem[] = [];
  if (maintSettled.status === 'fulfilled' && maintSettled.value.ok && maintSettled.value.text) {
    maintItems = parsePortalMaintenanceHtml(maintSettled.value.text, INTL_PORTAL_STATUS_URL);
  }

  if (noticeItems.length === 0 && fbItems.length === 0 && maintItems.length === 0) {
    const status =
      noticesSettled.status === 'fulfilled'
        ? noticesSettled.value.status || 'network error'
        : 'network error';
    throw new Error(`Official news source responded with HTTP ${status}.`);
  }

  const items = mergeIntlNewsItems({
    facebook: fbItems,
    maintenance: maintItems,
    notices: noticeItems,
  });

  return {
    region,
    fetchedAt: new Date().toISOString(),
    cached: false,
    ...meta,
    facebookBridgeActive,
    facebookFeedSource: normalizedCustom ? 'custom' : 'repo',
    items,
  };
}

export async function fetchOfficialNewsOnDevice(
  rawRegion?: string | null,
  forceRefresh = false,
  rawBridgeUrl?: string | null
): Promise<NewsFeedResponse> {
  const region = normalizeNewsRegion(rawRegion);
  const customBridgeUrl =
    region === 'intl' && isSafeCustomBridgeUrl(rawBridgeUrl) ? rawBridgeUrl!.trim() : undefined;
  const cacheKey = `${region}::${customBridgeUrl || 'default'}`;
  const now = Date.now();
  const cached = memoryCache.get(cacheKey) || loadStoredCache(cacheKey);

  if (cached && !memoryCache.has(cacheKey)) {
    memoryCache.set(cacheKey, cached);
  }

  if (!forceRefresh && cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const pending = inFlight.get(cacheKey);
  if (pending) return pending;

  const task = fetchFromOriginOnDevice(region, customBridgeUrl)
    .then((fresh) => {
      const entry: StoredNewsCache = { expiresAt: Date.now() + CACHE_TTL_MS, data: fresh };
      memoryCache.set(cacheKey, entry);
      saveStoredCache(cacheKey, entry);
      return fresh;
    })
    .catch((err) => {
      if (cached) {
        return { ...cached.data, cached: true };
      }
      throw err;
    })
    .finally(() => {
      inFlight.delete(cacheKey);
    });

  inFlight.set(cacheKey, task);
  return task;
}
