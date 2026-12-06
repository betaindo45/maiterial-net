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
}

const FileSaver = registerPlugin<FileSaverPluginInterface>('FileSaver');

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
  timeoutMs = 12000
): Promise<{ ok: boolean; status: number; text: string }> {
  const res = await nativeHttpRequest({
    url,
    method: 'GET',
    headers,
    disableRedirects: false,
    responseType: 'text',
    timeoutMs,
  });
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    text: res.data,
  };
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
  headers?: Record<string, string>
): Promise<string | null> {
  try {
    const res = await nativeHttpRequest({
      url,
      method: 'GET',
      headers,
      disableRedirects: false,
      responseType: 'blob',
      timeoutMs: 12000,
    });
    if (res.status < 200 || res.status >= 300 || !res.data) return null;
    const rawMime = (res.headers['content-type'] || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const mime = ALLOWED_IMAGE_MIME.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'image/jpeg';
    const b64 = res.data.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!b64) return null;
    return `data:${mime};base64,${b64}`;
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
