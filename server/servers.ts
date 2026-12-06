import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import type { ServerConfigItem, ServerHealthStatus, ServerId } from '../src/types/maimai.js';

export interface ServerDefinition {
  id: ServerId;
  name: string;
  region: string;
  origin: string;
  siteId: string;
  backUrl: string;
  description: string;
}

export const BUILTIN_SERVERS: Record<Exclude<ServerId, 'custom'>, ServerDefinition> = {
  intl: {
    id: 'intl',
    name: 'International Portal (INTL)',
    region: 'INTL (Global / SEA)',
    origin: 'https://maimaidx-eng.com',
    siteId: 'maimaidxex',
    backUrl: 'https://maimai.sega.com/',
    description: 'Official English international portal (maimaidx-eng.com)',
  },
  jp: {
    id: 'jp',
    name: 'Japan Domestic Portal (JP)',
    region: 'JP (Japan Domestic)',
    origin: 'https://maimaidx.jp',
    siteId: 'maimaidx',
    backUrl: 'https://maimai.sega.jp/',
    description: 'Official Japanese domestic portal (maimaidx.jp)',
  },
  demo: {
    id: 'demo',
    name: 'Local Demo Sandbox',
    region: 'LOCAL',
    origin: 'local://demo',
    siteId: 'demo',
    backUrl: '/',
    description: 'Built-in offline preview with official arcade-songs jackets & metadata',
  },
};

export interface HealthProbeRecord {
  health: ServerHealthStatus;
  latencyMs?: number;
  statusNote?: string;
  checkedAt: string;
  cachedAt: number;
}

const MAX_HEALTH_CACHE = 64;
const HEALTH_CACHE_TTL_MS = 1000 * 60 * 15;
const MAX_PROBE_BODY_BYTES = 64 * 1024;
const ALLOW_LOCAL_CUSTOM_ORIGIN = process.env.ALLOW_LOCAL_CUSTOM_ORIGIN === '1';

const healthCache = new Map<string, HealthProbeRecord>();

function setHealthCache(key: string, rec: HealthProbeRecord): void {
  const now = Date.now();
  for (const [k, v] of healthCache.entries()) {
    if (now - v.cachedAt > HEALTH_CACHE_TTL_MS) {
      healthCache.delete(k);
    }
  }
  if (!healthCache.has(key) && healthCache.size >= MAX_HEALTH_CACHE) {
    const oldest = healthCache.keys().next().value;
    if (oldest !== undefined) healthCache.delete(oldest);
  }
  healthCache.set(key, rec);
}

function isPrivateOrReservedIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 (6to4 relay)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // multicast (224.0.0.0/4) & reserved (240.0.0.0/4)
  return false;
}

function parseIpv6Hextets(raw: string): number[] | null {
  let s = raw.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase().trim();
  if (!s) return null;

  // Convert trailing embedded IPv4 dotted-quad (e.g. ::ffff:127.0.0.1 or 64:ff9b::169.254.169.254) into two 16-bit hextets
  const lastColon = s.lastIndexOf(':');
  if (lastColon >= 0 && s.slice(lastColon + 1).includes('.')) {
    const v4Part = s.slice(lastColon + 1);
    const v4Octets = v4Part.split('.');
    if (v4Octets.length !== 4) return null;
    const nums = v4Octets.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
    if (nums.some((n) => n < 0 || n > 255)) return null;
    const hi = ((nums[0] << 8) | nums[1]).toString(16);
    const lo = ((nums[2] << 8) | nums[3]).toString(16);
    s = `${s.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dblParts = s.split('::');
  if (dblParts.length > 2) return null;

  const left = dblParts[0] ? dblParts[0].split(':') : [];
  const right = dblParts.length === 2 && dblParts[1] ? dblParts[1].split(':') : [];

  const parseGroup = (g: string): number => {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return -1;
    return Number.parseInt(g, 16);
  };

  const leftNums = left.map(parseGroup);
  const rightNums = right.map(parseGroup);
  if (leftNums.some((n) => n < 0) || rightNums.some((n) => n < 0)) return null;

  if (dblParts.length === 1) {
    return leftNums.length === 8 ? leftNums : null;
  }

  const missing = 8 - (leftNums.length + rightNums.length);
  if (missing < 1) return null;
  return [...leftNums, ...new Array<number>(missing).fill(0), ...rightNums];
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase().trim();
  const ver = net.isIP(clean);
  if (ver === 4) {
    const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
    return isPrivateOrReservedIpv4Octets(parts[0], parts[1], parts[2], parts[3]);
  }
  if (ver === 6) {
    const h = parseIpv6Hextets(clean);
    if (!h) return true;
    // IPv4-mapped IPv6 (::ffff:0:0/96): validate embedded IPv4 recursively
    if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
      return isPrivateOrReservedIpv4Octets(
        (h[6] >> 8) & 0xff,
        h[6] & 0xff,
        (h[7] >> 8) & 0xff,
        h[7] & 0xff
      );
    }
    // Only allow IANA Global Unicast (2000::/3), blocking ::/128, ::1/128, ::/96, NAT64 64:ff9b::/96,
    // 100::/64, ULA fc00::/7, link-local fe80::/10, deprecated site-local fec0::/10, multicast ff00::/8, etc.
    if ((h[0] & 0xe000) !== 0x2000) return true;
    // Block special-purpose subnets inside 2000::/3:
    // 2001::/32 (Teredo), 2001:2::/48 (benchmarking), 2001:10::/28 & 2001:20::/28 (ORCHID), 2001:db8::/32 (documentation)
    if (h[0] === 0x2001) {
      if (h[1] === 0x0000) return true; // Teredo
      if (h[1] === 0x0002 && h[2] === 0x0000) return true; // Benchmarking
      if ((h[1] & 0xfff0) === 0x0010 || (h[1] & 0xfff0) === 0x0020) return true; // ORCHID
      if (h[1] === 0x0db8) return true; // Documentation
    }
    // 2002::/16 (6to4 — embeds IPv4 in h[1], h[2])
    if (h[0] === 0x2002) return true;
    return false;
  }
  return true;
}

export function isDisallowedHostname(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase().trim();
  if (!h) return true;
  const isLoopbackName = h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '::1';
  if (ALLOW_LOCAL_CUSTOM_ORIGIN && isLoopbackName) return false;
  if (isLoopbackName) return true;
  if (h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h === 'metadata.google.internal') {
    return true;
  }
  if (net.isIP(h) !== 0) {
    return isPrivateOrReservedIp(h);
  }
  return false;
}

export function validateOutboundUrlSyntax(rawUrl: string): {
  url: URL;
  hostNoBrackets: string;
  isLoopback: boolean;
} {
  const u = new URL(rawUrl);
  const hostNoBrackets = u.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  const isLoopback =
    hostNoBrackets === 'localhost' ||
    hostNoBrackets.endsWith('.localhost') ||
    hostNoBrackets === '127.0.0.1' ||
    hostNoBrackets === '::1';

  if (u.protocol !== 'https:') {
    if (!(ALLOW_LOCAL_CUSTOM_ORIGIN && u.protocol === 'http:' && isLoopback)) {
      throw new Error('UNSAFE_OUTBOUND_PROTOCOL');
    }
  }
  if (u.username || u.password) {
    throw new Error('UNSAFE_OUTBOUND_CREDENTIALS');
  }
  if (isDisallowedHostname(hostNoBrackets)) {
    throw new Error('UNSAFE_OUTBOUND_HOST');
  }
  return { url: u, hostNoBrackets, isLoopback };
}

export async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  const { url: u, hostNoBrackets, isLoopback } = validateOutboundUrlSyntax(rawUrl);

  // Fail-closed DNS resolution check against private / loopback / link-local / metadata IP ranges
  if (net.isIP(hostNoBrackets) === 0 && !(ALLOW_LOCAL_CUSTOM_ORIGIN && isLoopback)) {
    let resolved: Array<{ address: string; family: number }>;
    try {
      resolved = await dns.lookup(hostNoBrackets, { all: true, verbatim: true });
    } catch {
      throw new Error('UNSAFE_OUTBOUND_DNS');
    }
    if (resolved.length === 0 || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error('UNSAFE_OUTBOUND_IP');
    }
  }

  return u;
}

/**
 * DNS-pinned HTTP(S) fetch helper that resolves DNS ONCE inside the socket lookup callback,
 * validates every resolved IP fail-closed against `isPrivateOrReservedIp`, and connects directly
 * to the verified IP — eliminating DNS rebinding (TOCTOU) between pre-flight check and connect.
 */
export async function safeFetch(
  rawUrl: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Buffer | Uint8Array;
    signal?: AbortSignal;
  } = {}
): Promise<Response> {
  const { url: parsed, hostNoBrackets, isLoopback } = validateOutboundUrlSyntax(rawUrl);
  const allowLoopback = ALLOW_LOCAL_CUSTOM_ORIGIN && isLoopback;

  const pinnedLookup = (
    hostname: string,
    opts: { family?: number; all?: boolean } | ((err: NodeJS.ErrnoException | null, address: string, family: number) => void),
    cbMaybe?: (err: NodeJS.ErrnoException | null, address: string | Array<{ address: string; family: number }>, family?: number) => void
  ) => {
    const callback = (typeof opts === 'function' ? opts : cbMaybe!) as (
      err: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number
    ) => void;
    const wantAll = typeof opts === 'object' && Boolean(opts?.all);
    const cleanHost = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();

    if (net.isIP(cleanHost) !== 0) {
      if (!allowLoopback && isPrivateOrReservedIp(cleanHost)) {
        callback(new Error('UNSAFE_OUTBOUND_IP') as NodeJS.ErrnoException, '', 4);
        return;
      }
      const fam = net.isIP(cleanHost);
      if (wantAll) {
        callback(null, [{ address: cleanHost, family: fam }]);
      } else {
        callback(null, cleanHost, fam);
      }
      return;
    }

    dns
      .lookup(cleanHost, { all: true, verbatim: true })
      .then((records) => {
        if (!records || records.length === 0) {
          callback(new Error('UNSAFE_OUTBOUND_DNS') as NodeJS.ErrnoException, '', 4);
          return;
        }
        if (!allowLoopback && records.some((r) => isPrivateOrReservedIp(r.address))) {
          callback(new Error('UNSAFE_OUTBOUND_IP') as NodeJS.ErrnoException, '', 4);
          return;
        }
        if (wantAll) {
          callback(null, records);
        } else {
          callback(null, records[0].address, records[0].family);
        }
      })
      .catch(() => {
        callback(new Error('UNSAFE_OUTBOUND_DNS') as NodeJS.ErrnoException, '', 4);
      });
  };

  return new Promise<Response>((resolve, reject) => {
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const reqHeaders: Record<string, string> = {
      'Accept-Encoding': 'gzip, deflate, br',
      ...(init.headers || {}),
    };

    const bodyBuf =
      init.body !== undefined
        ? typeof init.body === 'string'
          ? Buffer.from(init.body, 'utf8')
          : Buffer.from(init.body)
        : undefined;
    if (bodyBuf && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-length')) {
      reqHeaders['Content-Length'] = String(bodyBuf.byteLength);
    }

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: hostNoBrackets,
        port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
        path: `${parsed.pathname}${parsed.search}`,
        method: init.method || 'GET',
        headers: reqHeaders,
        servername: isHttps && net.isIP(hostNoBrackets) === 0 ? hostNoBrackets : undefined,
        lookup: pinnedLookup as unknown as http.RequestOptions['lookup'],
      },
      (res) => {
        const status = res.statusCode || 500;
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v === undefined) continue;
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else {
            headers.append(k, v);
          }
        }

        if (status === 204 || status === 205 || status === 304) {
          res.resume();
          resolve(new Response(null, { status, headers }));
          return;
        }

        const enc = (res.headers['content-encoding'] || '').toLowerCase().trim();
        let stream: Readable = res;
        if (enc === 'gzip' || enc === 'x-gzip') {
          const gunzip = zlib.createGunzip();
          res.pipe(gunzip);
          stream = gunzip;
        } else if (enc === 'deflate') {
          const inflate = zlib.createInflate();
          res.pipe(inflate);
          stream = inflate;
        } else if (enc === 'br') {
          const brotli = zlib.createBrotliDecompress();
          res.pipe(brotli);
          stream = brotli;
        }

        // Clean up underlying socket if caller cancels or aborts the response body
        const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
        resolve(new Response(webStream, { status, headers }));
      }
    );

    const onAbort = () => {
      const reason = init.signal?.reason;
      const err =
        reason instanceof Error ? reason : Object.assign(new Error('Request aborted'), { name: 'AbortError' });
      req.destroy(err);
    };

    if (init.signal) {
      if (init.signal.aborted) {
        onAbort();
        return;
      }
      init.signal.addEventListener('abort', onAbort, { once: true });
      req.once('close', () => {
        init.signal?.removeEventListener('abort', onAbort);
      });
    }

    req.once('error', (err) => {
      reject(err);
    });

    if (bodyBuf) {
      req.write(bodyBuf);
    }
    req.end();
  });
}

export async function readResponseTextWithLimit(res: Response, maxBytes: number): Promise<string> {
  const cl = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(cl) && cl > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new Error('RESPONSE_TOO_LARGE');
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

export async function readResponseBufferWithLimit(res: Response, maxBytes: number): Promise<Buffer> {
  const cl = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(cl) && cl > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new Error('RESPONSE_TOO_LARGE');
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export function normalizeCustomOrigin(raw?: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const trimmed = raw.trim();
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    if (u.username || u.password) return '';
    const hostNoBrackets = u.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
    const isLoopback =
      hostNoBrackets === 'localhost' ||
      hostNoBrackets.endsWith('.localhost') ||
      hostNoBrackets === '127.0.0.1' ||
      hostNoBrackets === '::1';

    // Enforce HTTPS + standard port 443 for all non-loopback custom origins (prevents arbitrary port-scanning SSRF)
    if (u.protocol !== 'https:') {
      if (!(ALLOW_LOCAL_CUSTOM_ORIGIN && u.protocol === 'http:' && isLoopback)) {
        return '';
      }
    } else if (!isLoopback && u.port && u.port !== '443') {
      return '';
    }
    if (isDisallowedHostname(hostNoBrackets)) {
      return '';
    }
    return isLoopback ? `${u.protocol}//${u.host}` : `https://${hostNoBrackets}`;
  } catch {
    return '';
  }
}

export function resolveServerDefinition(
  serverId: ServerId,
  customOrigin = ''
): ServerDefinition {
  if (serverId === 'custom') {
    const cleanOrigin = normalizeCustomOrigin(customOrigin);
    return {
      id: 'custom',
      name: 'Custom / Mirror Server',
      region: 'CUSTOM',
      origin: cleanOrigin || 'https://maimaidx-eng.com',
      siteId: 'maimaidxex',
      backUrl: cleanOrigin || 'https://maimai.sega.com/',
      description: cleanOrigin
        ? `Custom proxy or compatible NET host (${cleanOrigin})`
        : 'Configure a custom HTTPS proxy or compatible NET server URL',
    };
  }
  return BUILTIN_SERVERS[serverId];
}

export async function probeServerHealth(def: ServerDefinition): Promise<HealthProbeRecord> {
  const checkedAt = new Date().toISOString();

  if (def.id === 'demo') {
    const rec: HealthProbeRecord = {
      health: 'local',
      latencyMs: 0,
      statusNote: 'Instant local sandbox ready',
      checkedAt,
      cachedAt: Date.now(),
    };
    setHealthCache(def.id, rec);
    return rec;
  }

  if (def.id === 'custom' && !def.origin) {
    return {
      health: 'unreachable',
      statusNote: 'No valid HTTPS custom server URL configured',
      checkedAt,
      cachedAt: Date.now(),
    };
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await safeFetch(`${def.origin}/maimai-mobile/`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    const latencyMs = Date.now() - start;
    const loc = res.headers.get('location') || '';

    let health: ServerHealthStatus = 'online';
    let statusNote = 'Online';

    if (res.status === 503 || loc.toLowerCase().includes('maintenance')) {
      await res.body?.cancel().catch(() => {});
      health = 'maintenance';
      statusNote = 'Server is currently under maintenance';
    } else if (res.status >= 500) {
      await res.body?.cancel().catch(() => {});
      health = 'unreachable';
      statusNote = 'Upstream server error';
    } else if (res.status === 302 && loc.includes('common_auth/login')) {
      await res.body?.cancel().catch(() => {});
      health = 'online';
      statusNote = 'Online • Auth Gateway active';
    } else if (res.status === 200) {
      const body = await readResponseTextWithLimit(res, MAX_PROBE_BODY_BYTES).catch(() => '');
      if (/maintenance|メンテナンス/i.test(body)) {
        health = 'maintenance';
        statusNote = 'Maintenance notice detected';
      } else {
        statusNote = 'Reachable';
      }
    } else {
      await res.body?.cancel().catch(() => {});
      statusNote = 'Reachable';
    }

    const rec: HealthProbeRecord = { health, latencyMs, statusNote, checkedAt, cachedAt: Date.now() };
    // Never store per-session customOrigin results in the globally shared healthCache
    if (def.id !== 'custom') {
      setHealthCache(`${def.id}:${def.origin}`, rec);
    }
    return rec;
  } catch (err) {
    const latencyMs = Date.now() - start;
    const code = String((err as { code?: string; cause?: { code?: string } })?.code || (err as { cause?: { code?: string } })?.cause?.code || '');
    const isTls =
      code.includes('CERT') ||
      code.includes('LEAF_SIGNATURE') ||
      code.includes('TLS');

    const rec: HealthProbeRecord = {
      health: isTls ? 'tls_issue' : 'unreachable',
      latencyMs,
      statusNote: isTls
        ? 'TLS certificate issue on server'
        : err instanceof Error && err.name === 'AbortError'
          ? 'Timed out'
          : err instanceof Error && err.message.startsWith('UNSAFE_OUTBOUND')
            ? 'Blocked: custom origin must use public HTTPS host on port 443'
            : 'Unreachable',
      checkedAt,
      cachedAt: Date.now(),
    };
    if (def.id !== 'custom') {
      setHealthCache(`${def.id}:${def.origin}`, rec);
    }
    return rec;
  } finally {
    clearTimeout(timer);
  }
}

export function getCachedServerList(
  customOrigin = '',
  customProbeOverride?: HealthProbeRecord
): ServerConfigItem[] {
  const cleanCustom = normalizeCustomOrigin(customOrigin);
  const defs: ServerDefinition[] = [
    BUILTIN_SERVERS.intl,
    BUILTIN_SERVERS.jp,
    {
      id: 'custom',
      name: 'Custom / Mirror Server',
      region: 'CUSTOM',
      origin: cleanCustom,
      siteId: 'maimaidxex',
      backUrl: cleanCustom || 'https://maimai.sega.com/',
      description: cleanCustom
        ? `Custom endpoint (${cleanCustom})`
        : 'Add a custom HTTPS proxy or compatible NET URL',
    },
    BUILTIN_SERVERS.demo,
  ];

  const now = Date.now();
  return defs.map((def) => {
    const key = def.id === 'demo' ? 'demo' : `${def.id}:${def.origin}`;
    const rawCached = def.id === 'custom' ? customProbeOverride : healthCache.get(key);
    const cached = rawCached && now - rawCached.cachedAt <= HEALTH_CACHE_TTL_MS ? rawCached : undefined;
    return {
      id: def.id,
      name: def.name,
      region: def.region,
      origin: def.origin,
      siteId: def.siteId,
      description: def.description,
      health: cached?.health || (def.id === 'demo' ? 'local' : def.id === 'custom' && !cleanCustom ? 'unreachable' : 'online'),
      latencyMs: cached?.latencyMs,
      statusNote:
        cached?.statusNote ||
        (def.id === 'demo'
          ? 'Instant local sandbox ready'
          : def.id === 'custom' && !cleanCustom
            ? 'Not configured yet'
            : 'Click Ping to test live latency'),
      checkedAt: cached?.checkedAt,
    };
  });
}

export async function probeAllServers(customOrigin = ''): Promise<ServerConfigItem[]> {
  const cleanCustom = normalizeCustomOrigin(customOrigin);
  const builtinDefs: ServerDefinition[] = [
    BUILTIN_SERVERS.intl,
    BUILTIN_SERVERS.jp,
    BUILTIN_SERVERS.demo,
  ];

  const [, customRec] = await Promise.all([
    Promise.all(builtinDefs.map((d) => probeServerHealth(d))),
    cleanCustom ? probeServerHealth(resolveServerDefinition('custom', cleanCustom)) : Promise.resolve(undefined),
  ]);
  return getCachedServerList(cleanCustom, customRec);
}

export function pickBestHealthyServer(servers: ServerConfigItem[]): {
  serverId: ServerId;
  reason: string;
} {
  // Prefer official online servers over custom mirrors during auto-select
  const liveCandidates = servers
    .filter((s) => (s.id === 'intl' || s.id === 'jp') && s.origin && s.health === 'online')
    .sort((a, b) => (a.latencyMs ?? 9999) - (b.latencyMs ?? 9999));

  if (liveCandidates.length > 0) {
    const best = liveCandidates[0];
    return {
      serverId: best.id,
      reason: `Auto-selected ${best.name} (${best.latencyMs ?? '?'}ms, online)`,
    };
  }

  return {
    serverId: 'demo',
    reason: 'All live servers are currently in maintenance or unreachable — switched to Demo Sandbox',
  };
}
