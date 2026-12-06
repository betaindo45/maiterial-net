import dns from 'node:dns/promises';
import net from 'node:net';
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

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  const ver = net.isIP(clean);
  if (ver === 4) {
    const parts = clean.split('.').map((n) => parseInt(n, 10));
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
    if (a === 192 && b === 168) return true; // RFC 1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (ver === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // unique local
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // link-local
    }
    if (clean.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export function isDisallowedHostname(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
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

export async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  const u = new URL(rawUrl);
  const hostNoBrackets = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isLoopback =
    hostNoBrackets === 'localhost' || hostNoBrackets === '127.0.0.1' || hostNoBrackets === '::1';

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

  // DNS resolution check against private / loopback / link-local / metadata IP ranges
  if (net.isIP(hostNoBrackets) === 0 && !(ALLOW_LOCAL_CUSTOM_ORIGIN && isLoopback)) {
    try {
      const resolved = await dns.lookup(hostNoBrackets, { all: true, verbatim: true });
      if (resolved.length === 0 || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
        throw new Error('UNSAFE_OUTBOUND_IP');
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'UNSAFE_OUTBOUND_IP') throw err;
      // If DNS fails completely, let fetch fail naturally rather than crashing unexpectedly
    }
  }

  return u;
}

export async function readResponseTextWithLimit(res: Response, maxBytes: number): Promise<string> {
  const cl = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(cl) && cl > maxBytes) {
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
    const hostNoBrackets = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const isLoopback =
      hostNoBrackets === 'localhost' || hostNoBrackets === '127.0.0.1' || hostNoBrackets === '::1';

    // Enforce HTTPS for all non-loopback custom origins; allow loopback HTTP only if explicitly opted in
    if (u.protocol !== 'https:') {
      if (!(ALLOW_LOCAL_CUSTOM_ORIGIN && u.protocol === 'http:' && isLoopback)) {
        return '';
      }
    }
    if (isDisallowedHostname(hostNoBrackets)) {
      return '';
    }
    return `${u.protocol}//${u.host}`;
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
        ? `Custom proxy or compatible maimai NET host (${cleanOrigin})`
        : 'Configure a custom HTTPS proxy or compatible maimai NET server URL',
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
    const rec: HealthProbeRecord = {
      health: 'unreachable',
      statusNote: 'No valid HTTPS custom server URL configured',
      checkedAt,
      cachedAt: Date.now(),
    };
    setHealthCache(def.id, rec);
    return rec;
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    await assertSafeOutboundUrl(`${def.origin}/maimai-mobile/`);

    const res = await fetch(`${def.origin}/maimai-mobile/`, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    const latencyMs = Date.now() - start;
    const loc = res.headers.get('location') || '';

    let health: ServerHealthStatus = 'online';
    let statusNote = `Reachable (HTTP ${res.status})`;

    if (res.status === 503 || loc.toLowerCase().includes('maintenance')) {
      health = 'maintenance';
      statusNote = 'Server is currently under SEGA maintenance';
    } else if (res.status >= 500) {
      health = 'unreachable';
      statusNote = `Server error (HTTP ${res.status})`;
    } else if (res.status === 302 && loc.includes('common_auth/login')) {
      health = 'online';
      statusNote = 'Online • SEGA Auth Gateway active';
    } else if (res.status === 200) {
      const body = await readResponseTextWithLimit(res, MAX_PROBE_BODY_BYTES).catch(() => '');
      if (/maintenance|メンテナンス/i.test(body)) {
        health = 'maintenance';
        statusNote = 'Maintenance notice detected';
      }
    }

    const rec: HealthProbeRecord = { health, latencyMs, statusNote, checkedAt, cachedAt: Date.now() };
    setHealthCache(`${def.id}:${def.origin}`, rec);
    return rec;
  } catch (err) {
    const latencyMs = Date.now() - start;
    const causeCode = (err as { cause?: { code?: string } })?.cause?.code || '';
    const isTls =
      causeCode.includes('CERT') ||
      causeCode.includes('LEAF_SIGNATURE') ||
      causeCode.includes('TLS');

    const rec: HealthProbeRecord = {
      health: isTls ? 'tls_issue' : 'unreachable',
      latencyMs,
      statusNote: isTls
        ? 'Missing intermediate TLS cert on server (set NODE_EXTRA_CA_CERTS or use a proxy/mirror)'
        : err instanceof Error && err.name === 'AbortError'
          ? 'Timed out after 6s'
          : err instanceof Error && err.message.startsWith('UNSAFE_OUTBOUND')
            ? 'Blocked: custom origin must use public HTTPS host'
            : `Unreachable (${causeCode || (err instanceof Error ? err.message : 'network error')})`,
      checkedAt,
      cachedAt: Date.now(),
    };
    setHealthCache(`${def.id}:${def.origin}`, rec);
    return rec;
  } finally {
    clearTimeout(timer);
  }
}

export function getCachedServerList(customOrigin = ''): ServerConfigItem[] {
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
        : 'Add a custom HTTPS proxy or compatible maimai NET URL',
    },
    BUILTIN_SERVERS.demo,
  ];

  const now = Date.now();
  return defs.map((def) => {
    const key = def.id === 'demo' ? 'demo' : `${def.id}:${def.origin}`;
    const rawCached = healthCache.get(key);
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
  const defs: ServerDefinition[] = [
    BUILTIN_SERVERS.intl,
    BUILTIN_SERVERS.jp,
    ...(cleanCustom ? [resolveServerDefinition('custom', cleanCustom)] : []),
    BUILTIN_SERVERS.demo,
  ];

  await Promise.all(defs.map((d) => probeServerHealth(d)));
  return getCachedServerList(cleanCustom);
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
