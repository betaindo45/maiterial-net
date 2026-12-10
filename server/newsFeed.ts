import type { NewsArticleItem, NewsFeedResponse, NewsRegion } from '../src/types/maimai.js';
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
} from '../src/utils/newsParser.js';
import { safeFetch } from './servers.js';

const CACHE_TTL_MS = 15 * 60_000;
const MAX_FEED_BYTES = 2 * 1024 * 1024;

interface CacheEntry {
  expiresAt: number;
  data: NewsFeedResponse;
}

const memoryCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<NewsFeedResponse>>();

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

async function fetchTextSafe(
  url: string,
  accept: string,
  timeoutMs = 12_000
): Promise<{ ok: boolean; status: number; text: string; url: string }> {
  const res = await safeFetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': 'MaiterialNet/1.0 (+https://github.com/betaindo45/maiterial-net)',
      Accept: accept,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, text: '', url: res.url || url };
  }
  const text = await readTextCapped(res, MAX_FEED_BYTES);
  return { ok: true, status: res.status, text, url: res.url || url };
}

async function fetchFromOrigin(
  region: NewsRegion,
  customBridgeUrl?: string
): Promise<NewsFeedResponse> {
  const meta = getNewsRegionMeta(region);

  if (region === 'jp') {
    if (!isAllowedNewsUrl(JP_NEWS_FEED_URL)) {
      throw new Error('Disallowed news URL.');
    }
    const res = await fetchTextSafe(
      JP_NEWS_FEED_URL,
      'application/rss+xml, application/xml, text/xml'
    );
    if (!res.ok) {
      throw new Error(`Official news source responded with HTTP ${res.status}.`);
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
    fetchTextSafe(INTL_NEWS_FEED_URL, 'application/json'),
    fetchTextSafe(
      bridgeUrl,
      'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml',
      10_000
    ),
    fetchTextSafe(INTL_PORTAL_STATUS_URL, 'text/html,application/xhtml+xml', 5_000),
  ]);

  let noticeItems: NewsArticleItem[] = [];
  if (noticesSettled.status === 'fulfilled' && noticesSettled.value.ok) {
    noticeItems = parseIntlNoticesJson(noticesSettled.value.text);
  }

  let fbItems: NewsArticleItem[] = [];
  let facebookBridgeActive = false;
  if (fbSettled.status === 'fulfilled' && fbSettled.value.ok) {
    fbItems = parseIntlFacebookBridgeFeed(fbSettled.value.text, bridgeLabel);
    facebookBridgeActive = fbItems.length > 0;
  }

  let maintItems: NewsArticleItem[] = [];
  if (maintSettled.status === 'fulfilled' && maintSettled.value.ok) {
    maintItems = parsePortalMaintenanceHtml(maintSettled.value.text, maintSettled.value.url);
  }

  if (noticeItems.length === 0 && fbItems.length === 0 && maintItems.length === 0) {
    const status =
      noticesSettled.status === 'fulfilled' ? noticesSettled.value.status : 'network error';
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

export async function fetchOfficialNews(
  rawRegion?: string,
  forceRefresh = false,
  rawBridgeUrl?: string
): Promise<NewsFeedResponse> {
  const region = normalizeNewsRegion(rawRegion);
  const customBridgeUrl =
    region === 'intl' && isSafeCustomBridgeUrl(rawBridgeUrl) ? rawBridgeUrl!.trim() : undefined;
  const cacheKey = `${region}::${customBridgeUrl || 'default'}`;
  const now = Date.now();
  const cached = memoryCache.get(cacheKey);

  if (!forceRefresh && cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const pending = inFlight.get(cacheKey);
  if (pending) return pending;

  const task = fetchFromOrigin(region, customBridgeUrl)
    .then((fresh) => {
      memoryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: fresh });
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
