const PRIVATE_LAN_IPV4_RE =
  /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

export function isLoopbackOrPrivateLanHost(rawHostname: string): boolean {
  const h = rawHostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (!h) return false;
  if (h === 'localhost' || h === '::1') return true;
  if (PRIVATE_LAN_IPV4_RE.test(h)) {
    const parts = h.split('.').map(Number);
    return parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  }
  return false;
}

export function isLoopbackHost(rawHostname: string): boolean {
  const h = rawHostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

/**
 * Validate external URLs returned from remote/backend APIs before rendering in <a href> / <Button href>.
 * Enforces HTTPS, rejects embedded credentials, and optionally checks an exact hostname allowlist.
 */
export function toSafeExternalHttpUrl(
  raw?: string | null,
  allowedHosts?: readonly string[]
): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return undefined;
    if (u.username || u.password) return undefined;
    if (u.port && u.port !== '443') return undefined;
    if (allowedHosts && allowedHosts.length > 0) {
      const h = u.hostname.toLowerCase();
      if (!allowedHosts.some((allowed) => allowed.toLowerCase() === h)) {
        return undefined;
      }
    }
    return u.toString();
  } catch {
    return undefined;
  }
}

/**
 * Sanitize untrusted filenames to a safe basename (blocks Zip Slip `../`, path separators,
 * leading dots, ASCII control characters, and Unicode BiDi overrides).
 */
export function sanitizeDownloadFilename(raw: string, fallback = 'photo.jpg'): string {
  let name = typeof raw === 'string' ? raw : '';
  const lastSlash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  if (lastSlash >= 0) {
    name = name.slice(lastSlash + 1);
  }
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '');
  name = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  while (name.startsWith('.')) {
    name = name.slice(1).trim();
  }
  name = name.replace(/\.{2,}/g, '_');
  if (!name || name === '.' || name === '..') {
    return fallback;
  }
  if (name.length > 120) {
    const dot = name.lastIndexOf('.');
    if (dot > 0 && name.length - dot <= 10) {
      const ext = name.slice(dot);
      name = `${name.slice(0, 120 - ext.length)}${ext}`;
    } else {
      name = name.slice(0, 120);
    }
  }
  return name;
}
