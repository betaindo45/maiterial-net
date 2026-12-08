import { Capacitor, CapacitorHttp, registerPlugin, type HttpResponse } from '@capacitor/core';

export interface NativeHttpResult {
  status: number;
  url: string;
  headers: Record<string, string>;
  setCookies: string[];
  data: string;
}

interface FileSaverPluginInterface {
  saveToDownloads(options: {
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<{ savedPath: string }>;
  copyImageToClipboard(options: {
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<{ ok: boolean }>;
  shareImage(options: {
    filename: string;
    mimeType: string;
    base64Data: string;
    title?: string;
  }): Promise<{ ok: boolean }>;
}

const FileSaver = registerPlugin<FileSaverPluginInterface>('FileSaver');

const MAX_TEXT_CHARS = 25 * 1024 * 1024;
const MAX_IMAGE_BASE64_CHARS = Math.ceil((8 * 1024 * 1024 * 4) / 3) + 64;

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function normalizeHeaders(raw: Record<string, string> | undefined): {
  headers: Record<string, string>;
  setCookies: string[];
} {
  const headers: Record<string, string> = {};
  const setCookies: string[] = [];
  if (!raw || typeof raw !== 'object') return { headers, setCookies };

  for (const [k, v] of Object.entries(raw)) {
    const lk = k.toLowerCase();
    if (lk === 'set-cookie') {
      if (Array.isArray(v)) {
        for (const item of v) {
          if (typeof item === 'string' && item.trim()) setCookies.push(item.trim());
        }
      } else if (typeof v === 'string' && v.trim()) {
        // Android HttpURLConnection joins multiple Set-Cookie headers with ", " — split carefully without breaking Expires=Mon, 01-Jan-...
        const parts = v.split(/,(?=\s*[A-Za-z0-9_.-]+=)/);
        for (const part of parts) {
          if (part.trim()) setCookies.push(part.trim());
        }
      }
    } else if (typeof v === 'string') {
      headers[lk] = v;
    } else if (Array.isArray(v)) {
      headers[lk] = (v as unknown[]).map(String).join(', ');
    }
  }
  return { headers, setCookies };
}

export async function nativeHttpRequest(options: {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  data?: string;
  disableRedirects?: boolean;
  responseType?: 'text' | 'blob';
  timeoutMs?: number;
}): Promise<NativeHttpResult> {
  const res: HttpResponse = await CapacitorHttp.request({
    url: options.url,
    method: options.method || 'GET',
    headers: options.headers || {},
    data: options.data,
    disableRedirects: options.disableRedirects ?? true,
    responseType: options.responseType || 'text',
    connectTimeout: options.timeoutMs ?? 15000,
    readTimeout: options.timeoutMs ?? 15000,
    webFetchExtra: { credentials: 'omit' },
  });

  const { headers, setCookies } = normalizeHeaders(res.headers);
  const textData =
    typeof res.data === 'string'
      ? res.data
      : res.data !== undefined && res.data !== null
        ? JSON.stringify(res.data)
        : '';

  return {
    status: res.status,
    url: res.url || options.url,
    headers,
    setCookies,
    data: textData,
  };
}

export async function nativeHttpText(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 12000,
  options?: {
    isAllowedUrl?: (candidateUrl: string) => boolean;
    maxChars?: number;
    maxRedirects?: number;
  }
): Promise<{ ok: boolean; status: number; text: string; headers: Record<string, string> }> {
  const maxChars = options?.maxChars ?? MAX_TEXT_CHARS;
  const maxRedirects = options?.maxRedirects ?? 5;
  const checkUrl = options?.isAllowedUrl;

  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (checkUrl && !checkUrl(currentUrl)) {
      return { ok: false, status: 0, text: '', headers: {} };
    }
    const res = await nativeHttpRequest({
      url: currentUrl,
      method: 'GET',
      headers,
      disableRedirects: true,
      responseType: 'text',
      timeoutMs,
    });

    const loc = res.headers['location'];
    if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
      try {
        const nextUrl = new URL(loc, currentUrl);
        if (nextUrl.protocol !== 'https:') return { ok: false, status: 0, text: '', headers: {} };
        currentUrl = nextUrl.toString();
        continue;
      } catch {
        return { ok: false, status: 0, text: '', headers: {} };
      }
    }

    if (res.data.length > maxChars) {
      return { ok: false, status: 413, text: '', headers: res.headers };
    }
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      text: res.data,
      headers: res.headers,
    };
  }
  return { ok: false, status: 0, text: '', headers: {} };
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export async function nativeFetchImageAsDataUrl(
  url: string,
  headers?: Record<string, string>,
  isAllowedUrl?: (candidateUrl: string) => boolean
): Promise<string | null> {
  try {
    let currentUrl = url;
    let currentHeaders: Record<string, string> = { ...(headers || {}) };

    for (let hop = 0; hop <= 5; hop++) {
      if (isAllowedUrl && !isAllowedUrl(currentUrl)) return null;
      const curOrigin = new URL(currentUrl).origin;

      const res = await nativeHttpRequest({
        url: currentUrl,
        method: 'GET',
        headers: currentHeaders,
        disableRedirects: true,
        responseType: 'blob',
        timeoutMs: 12000,
      });

      const loc = res.headers['location'];
      if (loc && [301, 302, 303, 307, 308].includes(res.status)) {
        const nextUrl = new URL(loc, currentUrl);
        if (nextUrl.protocol !== 'https:') return null;
        if (isAllowedUrl && !isAllowedUrl(nextUrl.toString())) return null;
        if (nextUrl.origin !== curOrigin) {
          // Strip sensitive headers on cross-origin redirect hops
          const nextHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(currentHeaders)) {
            const lk = k.toLowerCase();
            if (lk !== 'cookie' && lk !== 'referer' && lk !== 'authorization') {
              nextHeaders[k] = v;
            }
          }
          currentHeaders = nextHeaders;
        }
        currentUrl = nextUrl.toString();
        continue;
      }

      if (res.status < 200 || res.status >= 300 || !res.data) return null;
      const rawMime = (res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME.has(rawMime)) return null;
      const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const b64 = res.data.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
      if (!b64 || b64.length > MAX_IMAGE_BASE64_CHARS) return null;
      return `data:${mime};base64,${b64}`;
    }
    return null;
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const comma = str.indexOf(',');
      resolve(comma >= 0 ? str.slice(comma + 1) : str);
    };
    reader.onerror = () => reject(new Error('Failed to encode file for saving.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Save a Blob cleanly on BOTH Android (native MediaStore Downloads/MaiterialNet/) and Web (<a download>).
 */
export async function saveBlobFile(blob: Blob, filename: string): Promise<string> {
  if (isCapacitorNative()) {
    const base64Data = await blobToBase64(blob);
    const res = await FileSaver.saveToDownloads({
      filename,
      mimeType: blob.type || 'application/octet-stream',
      base64Data,
    });
    return res?.savedPath || `Downloads/MaiterialNet/${filename}`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

async function convertBlobToPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for clipboard.'));
      el.src = bitmapUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 430;
    canvas.height = img.naturalHeight || 430;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed.'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Copy a raster image Blob to the system clipboard on BOTH Android (native FileProvider + ClipboardManager)
 * and Web browsers (ClipboardItem with automatic JPEG->PNG conversion).
 */
export async function copyImageBlobToClipboard(blob: Blob, filename = 'maiterial-image.png'): Promise<void> {
  if (isCapacitorNative()) {
    const pngBlob = blob.type === 'image/png' ? blob : await convertBlobToPng(blob);
    const pngName = /\.(png)$/i.test(filename)
      ? filename
      : `${filename.replace(/\.[^.]+$/, '')}.png`;
    const base64Data = await blobToBase64(pngBlob);
    await FileSaver.copyImageToClipboard({
      filename: pngName,
      mimeType: 'image/png',
      base64Data,
    });
    return;
  }

  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Image clipboard copy is not supported in this browser — use Download.');
  }
  const pngBlob = await convertBlobToPng(blob);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

export function canShareImages(): boolean {
  if (isCapacitorNative()) return true;
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/**
 * Share an image via Android's native ACTION_SEND chooser or Web Share API Level 2.
 */
export async function shareImageBlob(
  blob: Blob,
  filename = 'maiterial-image.png',
  title = 'Share Image'
): Promise<void> {
  if (isCapacitorNative()) {
    const base64Data = await blobToBase64(blob);
    await FileSaver.shareImage({
      filename,
      mimeType: blob.type || 'image/png',
      base64Data,
      title,
    });
    return;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return;
    }
  }
  throw new Error('Direct image sharing is not supported in this browser — use Download.');
}
