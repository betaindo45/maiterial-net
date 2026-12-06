import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isCapacitorNative, nativeHttpText } from './nativeHttp';

export const GITHUB_REPO = 'betaindo45/maiterial-net';
const RELEASES_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const RELEASES_LIST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`;
const LAST_CHECK_STORAGE_KEY = 'mdxm_update_last_check';
const SKIPPED_VERSION_STORAGE_KEY = 'mdxm_update_skipped_ver';
const AUTO_CHECK_INTERVAL_MS = 1000 * 60 * 60 * 3; // 3 hours

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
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

export async function getInstalledAppVersion(): Promise<AppVersionInfo> {
  if (!isCapacitorNative()) {
    return { versionName: '1.0.0', versionCode: 1 };
  }
  try {
    return await AppUpdater.getAppVersion();
  } catch {
    return { versionName: '1.0.0', versionCode: 1 };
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

export async function checkForAppUpdate(options?: {
  manual?: boolean;
}): Promise<UpdateReleaseInfo | null> {
  if (!isCapacitorNative()) return null;

  const manual = Boolean(options?.manual);
  if (!manual && typeof window !== 'undefined') {
    const last = Number(localStorage.getItem(LAST_CHECK_STORAGE_KEY) || '0');
    if (last > 0 && Date.now() - last < AUTO_CHECK_INTERVAL_MS) {
      return null;
    }
  }

  const installed = await getInstalledAppVersion();

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MaiterialNet-AndroidUpdater',
  };

  let res = await nativeHttpText(RELEASES_LATEST_API, headers, 10000, {
    isAllowedUrl: isAllowedGithubApiUrl,
    maxChars: 2 * 1024 * 1024,
  });

  if (typeof window !== 'undefined') {
    localStorage.setItem(LAST_CHECK_STORAGE_KEY, String(Date.now()));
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

  let data: GhRelease | null = null;

  if (res.ok) {
    const latest = JSON.parse(res.text) as GhRelease;
    const hasApk = Array.isArray(latest.assets) && latest.assets.some((a) => String(a.name || '').toLowerCase().endsWith('.apk'));
    if (!latest.draft && hasApk) {
      data = latest;
    }
  }

  // Fallback to recent releases list (handles prereleases or latest release still building its APK)
  if (!data) {
    res = await nativeHttpText(RELEASES_LIST_API, headers, 10000, {
      isAllowedUrl: isAllowedGithubApiUrl,
      maxChars: 2 * 1024 * 1024,
    });
    if (!res.ok) {
      if (manual) {
        throw new Error(
          res.status === 404
            ? 'No GitHub Releases published yet.'
            : `Unable to check GitHub Releases (HTTP ${res.status}).`
        );
      }
      return null;
    }
    const list = JSON.parse(res.text) as GhRelease[];
    if (Array.isArray(list)) {
      data =
        list.find(
          (r) =>
            !r.draft &&
            Array.isArray(r.assets) &&
            r.assets.some((a) => String(a.name || '').toLowerCase().endsWith('.apk'))
        ) || null;
    }
  }

  if (!data) {
    if (manual) {
      throw new Error('No APK release found on GitHub yet.');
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
    safeApkUrl && compareVersions(versionName, currentVersion) > 0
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
