import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isCapacitorNative, nativeHttpRequest, nativeHttpText } from './nativeHttp';

declare const __APP_VERSION__: string | undefined;

export const GITHUB_REPO = 'betaindo45/maiterial-net';
const RELEASES_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const RELEASES_LIST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`;
const RELEASES_WEB_LATEST = `https://github.com/${GITHUB_REPO}/releases/latest`;
const LAST_CHECK_STORAGE_KEY = 'mdxm_update_last_check';
const SKIPPED_VERSION_STORAGE_KEY = 'mdxm_update_skipped_ver';
const ETAG_STORAGE_KEY = 'mdxm_update_etag_v1';
const CACHED_RELEASE_STORAGE_KEY = 'mdxm_update_cached_release_v1';
const AUTO_CHECK_INTERVAL_MS = 1000 * 60 * 60 * 3; // 3 hours

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
  allowSelfUpdate?: boolean;
}

export interface UpdateReleaseInfo {
  tagName: string;
  versionName: string;
  title: string;
  notes: string;
  publishedAt: string;
  htmlUrl: string;
  apkUrl: string;
  apkName: string;
  apkSize: number;
  currentVersion: string;
  hasUpdate: boolean;
}

export interface UpdateDownloadProgress {
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

interface AppUpdaterPluginInterface {
  getAppVersion(): Promise<AppVersionInfo>;
  canRequestPackageInstalls(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<{ ok: boolean }>;
  downloadAndInstall(options: {
    url: string;
    versionName?: string;
  }): Promise<{ status: 'installing' | 'needs_permission'; sizeBytes?: number }>;
  installDownloadedApk(): Promise<{ status: 'installing' | 'needs_permission' }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: UpdateDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPluginInterface>('AppUpdater');

function normalizeVersionString(raw: string): string {
  const cleaned = raw.trim().replace(/^[vV][.\-_\s]*/i, '');
  const m = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(cleaned);
  if (!m) return '0.0.0';
  return `${Number(m[1] || 0)}.${Number(m[2] || 0)}.${Number(m[3] || 0)}`;
}

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^[vV][.\-_\s]*/i, '');
  const m = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(cleaned);
  if (!m) return [0, 0, 0];
  return [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

let cachedAllowSelfUpdate: boolean | null = null;
const brandIconListeners = new Set<() => void>();

export function getBrandIconUrl(): string {
  if (!isCapacitorNative()) return '/derakuma.png';
  return cachedAllowSelfUpdate === false ? '/app-icon.png' : '/derakuma.png';
}

export function subscribeBrandIcon(listener: () => void): () => void {
  brandIconListeners.add(listener);
  return () => {
    brandIconListeners.delete(listener);
  };
}

export async function getInstalledAppVersion(): Promise<AppVersionInfo> {
  const webVersion =
    typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
      ? __APP_VERSION__.trim()
      : '1.0.0';
  if (!isCapacitorNative()) {
    cachedAllowSelfUpdate = true;
    return { versionName: webVersion, versionCode: 1, allowSelfUpdate: true };
  }
  try {
    const info = await AppUpdater.getAppVersion();
    const allow = info.allowSelfUpdate !== false;
    if (cachedAllowSelfUpdate !== allow) {
      cachedAllowSelfUpdate = allow;
      brandIconListeners.forEach((fn) => fn());
    }
    return {
      ...info,
      allowSelfUpdate: allow,
    };
  } catch {
    cachedAllowSelfUpdate = false;
    brandIconListeners.forEach((fn) => fn());
    return { versionName: webVersion, versionCode: 1, allowSelfUpdate: false };
  }
}

export function skipUpdateVersion(versionName: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SKIPPED_VERSION_STORAGE_KEY, versionName);
  }
}

const GITHUB_API_HOSTS = new Set(['api.github.com']);

function isAllowedGithubApiUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && GITHUB_API_HOSTS.has(u.hostname.toLowerCase()) && !u.username && !u.password;
  } catch {
    return false;
  }
}

function validateReleaseHtmlUrl(raw?: string): string {
  const fallback = `https://github.com/${GITHUB_REPO}/releases`;
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const u = new URL(raw);
    if (
      u.protocol === 'https:' &&
      u.hostname.toLowerCase() === 'github.com' &&
      !u.username &&
      !u.password &&
      (u.port === '' || u.port === '443') &&
      u.pathname.toLowerCase().startsWith(`/${GITHUB_REPO.toLowerCase()}/`)
    ) {
      return u.toString();
    }
  } catch {
    // ignore
  }
  return fallback;
}

function validateReleaseApkUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const lowerRaw = raw.toLowerCase();
    if (lowerRaw.includes('..') || lowerRaw.includes('%2e') || lowerRaw.includes('\\')) return '';
    const u = new URL(raw);
    if (
      u.protocol === 'https:' &&
      u.hostname.toLowerCase() === 'github.com' &&
      !u.username &&
      !u.password &&
      (u.port === '' || u.port === '443') &&
      u.pathname.toLowerCase().startsWith(`/${GITHUB_REPO.toLowerCase()}/releases/download/`) &&
      u.pathname.toLowerCase().endsWith('.apk')
    ) {
      return u.toString();
    }
  } catch {
    // ignore
  }
  return '';
}

type GhRelease = {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  prerelease?: boolean;
  draft?: boolean;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
};

function isAllowedGithubWebUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      u.hostname.toLowerCase() === 'github.com' &&
      !u.username &&
      !u.password &&
      (u.port === '' || u.port === '443') &&
      u.pathname.toLowerCase().startsWith(`/${GITHUB_REPO.toLowerCase()}/releases`)
    );
  } catch {
    return false;
  }
}

function parseHumanFileSize(raw: string): number {
  const m = /(\d+(?:\.\d+)?)\s*(KB|MB|GB|Bytes?)/i.exec(raw);
  if (!m) return 0;
  const val = Number.parseFloat(m[1]);
  if (!Number.isFinite(val)) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'GB') return Math.round(val * 1024 * 1024 * 1024);
  if (unit === 'MB') return Math.round(val * 1024 * 1024);
  if (unit === 'KB') return Math.round(val * 1024);
  return Math.round(val);
}

/**
 * Rate-limit-free fallback using github.com web release endpoints when api.github.com
 * returns HTTP 403/429 (60 unauthenticated requests/hour IP quota on shared networks).
 */
async function fetchLatestReleaseFromWeb(): Promise<GhRelease | null> {
  try {
    const webHeaders = {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    };

    // 1. Resolve latest release tag via redirect Location from /releases/latest
    const latestRes = await nativeHttpRequest({
      url: RELEASES_WEB_LATEST,
      method: 'GET',
      headers: webHeaders,
      disableRedirects: true,
      responseType: 'text',
      timeoutMs: 10000,
    });

    let tagName = '';
    const loc = latestRes.headers['location'] || '';
    const tagFromLoc = /\/releases\/tag\/([^/?#]+)/i.exec(loc);
    if (tagFromLoc?.[1]) {
      tagName = decodeURIComponent(tagFromLoc[1]);
    } else if (latestRes.status >= 200 && latestRes.status < 300 && latestRes.data) {
      const tagFromHtml = new RegExp(`/${GITHUB_REPO}/releases/tag/([^"'/?#\\s]+)`, 'i').exec(latestRes.data);
      if (tagFromHtml?.[1]) {
        tagName = decodeURIComponent(tagFromHtml[1]);
      }
    }
    if (!tagName) return null;

    // 2. Fetch expanded_assets HTML to get the exact APK download URL & size
    const expandedUrl = `https://github.com/${GITHUB_REPO}/releases/expanded_assets/${encodeURIComponent(tagName)}`;
    const assetsRes = await nativeHttpText(expandedUrl, webHeaders, 10000, {
      isAllowedUrl: isAllowedGithubWebUrl,
      maxChars: 1024 * 1024,
    });
    if (!assetsRes.ok || !assetsRes.text) return null;

    const assetsDoc = new DOMParser().parseFromString(assetsRes.text, 'text/html');
    let apkUrl = '';
    let apkName = '';
    let apkSize = 0;

    for (const el of Array.from(assetsDoc.querySelectorAll('a[href*="/releases/download/"]'))) {
      const href = (el.getAttribute('href') || '').trim();
      if (!href.toLowerCase().endsWith('.apk')) continue;
      const resolved = new URL(href, 'https://github.com').toString();
      const validated = validateReleaseApkUrl(resolved);
      if (!validated) continue;
      apkUrl = validated;
      apkName = decodeURIComponent(validated.split('/').pop() || `Maiterial-Net-${tagName}.apk`);
      const rowText = el.closest('li')?.textContent || '';
      apkSize = parseHumanFileSize(rowText);
      break;
    }

    if (!apkUrl) return null;

    // 3. Best-effort fetch of release title & changelog notes from /releases/tag/<TAG>
    const tagPageUrl = `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tagName)}`;
    let title = `Maiterial Net ${tagName}`;
    let notes = '';
    let publishedAt = '';
    try {
      const pageRes = await nativeHttpText(tagPageUrl, webHeaders, 10000, {
        isAllowedUrl: isAllowedGithubWebUrl,
        maxChars: 2 * 1024 * 1024,
      });
      if (pageRes.ok && pageRes.text) {
        const pageDoc = new DOMParser().parseFromString(pageRes.text, 'text/html');
        const h1 = (pageDoc.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (h1) title = h1;
        const bodyText = (pageDoc.querySelector('.markdown-body')?.textContent || '').trim();
        if (bodyText) notes = bodyText;
        const dt = pageDoc.querySelector('relative-time')?.getAttribute('datetime') || '';
        if (dt) publishedAt = dt;
      }
    } catch {
      // Non-fatal: we already have tagName and apkUrl
    }

    return {
      tag_name: tagName,
      name: title,
      body: notes,
      html_url: tagPageUrl,
      published_at: publishedAt,
      draft: false,
      assets: [{ name: apkName, browser_download_url: apkUrl, size: apkSize }],
    };
  } catch {
    return null;
  }
}

async function fetchGithubApiText(
  url: string,
  etag?: string
): Promise<{ status: number; ok: boolean; text: string; headers: Record<string, string> }> {
  if (!isAllowedGithubApiUrl(url)) {
    return { status: 0, ok: false, text: '', headers: {} };
  }
  if (isCapacitorNative()) {
    return nativeHttpText(
      url,
      {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MaiterialNet-AndroidUpdater',
        ...(etag ? { 'If-None-Match': etag } : {}),
      },
      10000,
      {
        isAllowedUrl: isAllowedGithubApiUrl,
        maxChars: 2 * 1024 * 1024,
      }
    );
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        ...(etag ? { 'If-None-Match': etag } : {}),
      },
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    const text = await response.text();
    const headers: Record<string, string> = {};
    const respEtag = response.headers.get('etag');
    if (respEtag) headers['etag'] = respEtag;
    return { status: response.status, ok: response.ok, text, headers };
  } catch {
    return { status: 0, ok: false, text: '', headers: {} };
  }
}

export async function checkForAppUpdate(options?: {
  manual?: boolean;
}): Promise<UpdateReleaseInfo | null> {
  const native = isCapacitorNative();
  const manual = Boolean(options?.manual);
  if (!manual && typeof window !== 'undefined') {
    const last = Number(localStorage.getItem(LAST_CHECK_STORAGE_KEY) || '0');
    if (last > 0 && Date.now() - last < AUTO_CHECK_INTERVAL_MS) {
      return null;
    }
  }

  const installed = await getInstalledAppVersion();
  if (native && installed.allowSelfUpdate === false) {
    return null;
  }

  const cachedEtag =
    typeof window !== 'undefined' ? localStorage.getItem(ETAG_STORAGE_KEY) || '' : '';
  const cachedReleaseRaw =
    typeof window !== 'undefined' ? localStorage.getItem(CACHED_RELEASE_STORAGE_KEY) || '' : '';

  const releaseMatchesPlatform = (rel: GhRelease): boolean => {
    if (rel.draft) return false;
    if (!native) return Boolean(rel.tag_name);
    return (
      Array.isArray(rel.assets) &&
      rel.assets.some((a) => String(a.name || '').toLowerCase().endsWith('.apk'))
    );
  };

  let res = await fetchGithubApiText(
    RELEASES_LATEST_API,
    cachedEtag && cachedReleaseRaw ? cachedEtag : undefined
  );

  if (typeof window !== 'undefined') {
    localStorage.setItem(LAST_CHECK_STORAGE_KEY, String(Date.now()));
  }

  let data: GhRelease | null = null;
  const isRateLimited = res.status === 403 || res.status === 429;

  if (res.status === 304 && cachedReleaseRaw) {
    try {
      const cached = JSON.parse(cachedReleaseRaw) as GhRelease;
      if (releaseMatchesPlatform(cached)) {
        data = cached;
      }
    } catch {
      // ignore corrupt cache
    }
  } else if (res.ok) {
    try {
      const latest = JSON.parse(res.text) as GhRelease;
      if (releaseMatchesPlatform(latest)) {
        data = latest;
        if (typeof window !== 'undefined') {
          const nextEtag = res.headers['etag'];
          if (nextEtag) localStorage.setItem(ETAG_STORAGE_KEY, nextEtag);
          localStorage.setItem(CACHED_RELEASE_STORAGE_KEY, res.text);
        }
      }
    } catch {
      // fall through
    }
  }

  // Fallback 1: If api.github.com wasn't rate-limited (e.g. latest is prerelease or still building APK), check recent releases list
  if (!data && !isRateLimited) {
    res = await fetchGithubApiText(RELEASES_LIST_API);
    if (res.ok) {
      try {
        const list = JSON.parse(res.text) as GhRelease[];
        if (Array.isArray(list)) {
          data = list.find(releaseMatchesPlatform) || null;
        }
      } catch {
        // fall through
      }
    }
  }

  // Fallback 2: Rate-limit-free github.com web releases lookup (native only; browser CORS blocks github.com HTML)
  if (!data && native) {
    data = await fetchLatestReleaseFromWeb();
  }

  if (!data) {
    if (manual) {
      throw new Error(
        res.status === 404
          ? 'No GitHub Releases published yet.'
          : res.status === 403 || res.status === 429
            ? native
              ? 'GitHub API rate limit reached and web fallback could not load release info. Please try again in a few minutes.'
              : 'GitHub API rate limit reached (60 req/hr per IP). Please try again shortly or open the GitHub Releases page.'
            : `Unable to check GitHub Releases (HTTP ${res.status || 'network'}).`
      );
    }
    return null;
  }

  const tagName = String(data.tag_name || '').trim();
  const versionName = normalizeVersionString(tagName);
  const currentVersion = normalizeVersionString(installed.versionName);
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apkAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.apk'));

  const safeApkUrl = validateReleaseApkUrl(apkAsset?.browser_download_url);
  const hasUpdate = Boolean(
    (!native || safeApkUrl) && compareVersions(versionName, currentVersion) > 0
  );

  if (!manual && hasUpdate && typeof window !== 'undefined') {
    const skipped = localStorage.getItem(SKIPPED_VERSION_STORAGE_KEY) || '';
    if (skipped && skipped === versionName) {
      return null;
    }
  }

  return {
    tagName,
    versionName,
    title: String(data.name || tagName || 'New Release').trim(),
    notes: String(data.body || '').trim(),
    publishedAt: String(data.published_at || ''),
    htmlUrl: validateReleaseHtmlUrl(data.html_url),
    apkUrl: safeApkUrl,
    apkName: String(apkAsset?.name || `Maiterial-Net-${tagName}.apk`),
    apkSize: Number(apkAsset?.size || 0),
    currentVersion,
    hasUpdate,
  };
}

export async function downloadAndInstallApk(
  apkUrl: string,
  versionName: string,
  onProgress?: (progress: UpdateDownloadProgress) => void
): Promise<{ status: 'installing' | 'needs_permission' }> {
  const safeApkUrl = validateReleaseApkUrl(apkUrl);
  if (!safeApkUrl) {
    throw new Error('Blocked untrusted APK download URL.');
  }
  let listener: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      listener = await AppUpdater.addListener('downloadProgress', onProgress);
    }
    const res = await AppUpdater.downloadAndInstall({ url: safeApkUrl, versionName });
    return { status: res.status };
  } finally {
    if (listener) {
      await listener.remove().catch(() => {});
    }
  }
}

export async function installDownloadedUpdateApk(): Promise<{
  status: 'installing' | 'needs_permission';
}> {
  return AppUpdater.installDownloadedApk();
}
