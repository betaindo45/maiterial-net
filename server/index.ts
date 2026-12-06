import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import * as cheerio from 'cheerio';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  connectWithCookies,
  destroySession,
  fetchAllowedAsset,
  fetchFirstAvailableMaimaiPage,
  fetchMaimaiPage,
  getActiveServerDef,
  getOrCreateSession,
  invalidateSessionCache,
  loginWithSegaId,
  onSessionDestroyed,
  postMaimaiForm,
  resolveSameOriginMaimaiUrl,
  rotateSessionId,
  switchSessionServer,
} from './segaClient.js';
import {
  getCachedServerList,
  pickBestHealthyServer,
  probeAllServers,
  resolveServerDefinition,
} from './servers.js';
import {
  enrichEventMapDetailWithGamerch,
  mergeScoreBadgesFromLibrary,
  parseCircleData,
  parseCollections,
  parseEventMapDetail,
  parseEventsData,
  parseFriendsPage,
  parseGenericMaimaiPage,
  parseHomeAndPlayerData,
  parseMusicList,
  parsePhotoAlbum,
  parsePlaylogDetail,
  parseRatingTargetMusic,
  parseRecentRecords,
  parseShopData,
  parseTourMembersPage,
  parseUserOptions,
} from './parser.js';
import {
  buildDemoAlbum,
  buildDemoAllSongs,
  buildDemoFriends,
  buildDemoProfile,
  buildDemoRatingBreakdown,
  buildDemoRecords,
  DEMO_CIRCLE,
  DEMO_COLLECTIONS,
  DEMO_EVENTS,
  DEMO_OPTIONS,
  DEMO_SHOP,
  DEMO_TOUR_MEMBERS,
} from './demoData.js';
import {
  enrichFavoriteSong,
  enrichPlayRecord,
  enrichSongScore,
  ensureCatalogLoaded,
  getCatalogChartTotals,
  getCatalogMeta,
} from './songCatalog.js';
import {
  ensureGamerchIndexLoaded,
  lookupChihoFromGamerch,
  searchGamerchChihosByVersion,
} from './chihoCatalog.js';
import { MAIMAI_ROUTES } from './routesMap.js';
import type { DifficultyIndex, FriendItem, ServerId } from '../src/types/maimai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_COOKIE = 'mdxm_sid';

app.disable('x-powered-by');

// Wrap Express 4 async handlers so any thrown error or rejected Promise forwards to Express error middleware
const wrapAsync =
  (fn: express.RequestHandler): express.RequestHandler =>
  (req, res, next) => {
    try {
      const result = fn(req, res, next) as unknown;
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(next);
      }
    } catch (err) {
      next(err);
    }
  };

const origGet = app.get.bind(app);
const origPost = app.post.bind(app);
(app as unknown as Record<string, unknown>).get = (routePath: unknown, ...handlers: unknown[]) => {
  if (handlers.length === 0) return origGet(routePath as string);
  return origGet(
    routePath as string,
    ...handlers.map((h) => (typeof h === 'function' ? wrapAsync(h as express.RequestHandler) : h) as express.RequestHandler)
  );
};
(app as unknown as Record<string, unknown>).post = (routePath: unknown, ...handlers: unknown[]) =>
  origPost(
    routePath as string,
    ...handlers.map((h) => (typeof h === 'function' ? wrapAsync(h as express.RequestHandler) : h) as express.RequestHandler)
  );

function safeString(val: unknown, fallback = '', maxLen = 4096): string {
  if (typeof val === 'string') return val.slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val === 'boolean') return String(val);
  return fallback;
}

function safeStringRecord(val: unknown, maxKeys = 64, maxValLen = 512): Record<string, string> {
  const out: Record<string, string> = {};
  if (!val || typeof val !== 'object' || Array.isArray(val)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (count >= maxKeys) break;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k.slice(0, 128)] = String(v).slice(0, maxValLen);
      count++;
    }
  }
  return out;
}

const demoShopOwned = new Set<string>(['sh-8']);
const demoMilesDelta = new Map<string, number>();
const demoFestaVote = new Map<string, string>();
const demoOptionsOverride = new Map<string, Record<string, string>>();
const demoRemovedFavorites = new Map<string, Set<string>>();
const demoPlayerNameOverride = new Map<string, string>();
const demoFriendRegistOverride = new Map<string, string>();
const demoEquipped = new Map<string, Record<string, string>>();

onSessionDestroyed((sid) => {
  demoMilesDelta.delete(sid);
  demoFestaVote.delete(sid);
  demoOptionsOverride.delete(sid);
  demoRemovedFavorites.delete(sid);
  demoPlayerNameOverride.delete(sid);
  demoFriendRegistOverride.delete(sid);
  demoEquipped.delete(sid);
  for (const k of Array.from(demoShopOwned)) {
    if (k.startsWith(`${sid}:`)) demoShopOwned.delete(k);
  }
});

// Strict local origin allowlist (never reflects arbitrary origins with credentials!)
const ALLOWED_ORIGINS = new Set<string>([
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  // Capacitor Android / iOS WebView origins
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
]);
if (process.env.ALLOWED_ORIGIN) {
  for (const o of process.env.ALLOWED_ORIGIN.split(',')) {
    const trimmed = o.trim();
    if (trimmed) ALLOWED_ORIGINS.add(trimmed);
  }
}

// Baseline security headers on all responses (prevents clickjacking, MIME sniffing, referrer leakage)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, false);
      if (ALLOWED_ORIGINS.has(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-Requested-With', 'X-Maiterial-Session'],
    exposedHeaders: ['X-Maiterial-Session'],
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Anti-CSRF & cross-origin guard on all state-changing POST /api/* endpoints
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  const originHeader = req.headers.origin;
  const xrw = req.headers['x-requested-with'];
  const isAllowedOrigin = typeof originHeader === 'string' && ALLOWED_ORIGINS.has(originHeader);

  const secFetchSite = req.headers['sec-fetch-site'];
  if (
    typeof secFetchSite === 'string' &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'none' &&
    !(isAllowedOrigin && xrw === 'maiterial-net')
  ) {
    res.status(403).json({ ok: false, error: 'Cross-site request blocked.' });
    return;
  }

  if (typeof originHeader === 'string' && !isAllowedOrigin) {
    res.status(403).json({ ok: false, error: 'Forbidden request origin.' });
    return;
  }

  if (!originHeader && typeof req.headers.referer === 'string') {
    try {
      const refOrigin = new URL(req.headers.referer).origin;
      if (!ALLOWED_ORIGINS.has(refOrigin)) {
        res.status(403).json({ ok: false, error: 'Forbidden request referer.' });
        return;
      }
    } catch {
      res.status(403).json({ ok: false, error: 'Invalid request referer.' });
      return;
    }
  }

  // Require custom header or JSON content-type so simple HTML <form method="POST"> cannot trigger state changes
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (xrw !== 'maiterial-net' && !ct.startsWith('application/json')) {
    res.status(403).json({ ok: false, error: 'Missing required CSRF header or JSON content type.' });
    return;
  }

  next();
});

// Warm up zetaraku & gamerch chiho catalogs only (never send unsolicited startup probes to SEGA!)
ensureCatalogLoaded().catch(() => {});
ensureGamerchIndexLoaded().catch(() => {});

function setSessionCookie(req: express.Request, res: express.Response, sessionId: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
  if (req.headers['x-requested-with'] === 'maiterial-net') {
    res.setHeader('X-Maiterial-Session', sessionId);
  }
}

function resolveSession(req: express.Request, res: express.Response) {
  const headerSid =
    typeof req.headers['x-maiterial-session'] === 'string'
      ? req.headers['x-maiterial-session']
      : undefined;
  const existingId = req.cookies?.[SESSION_COOKIE] || headerSid;
  const session = getOrCreateSession(existingId);
  if (existingId !== session.id) {
    setSessionCookie(req, res, session.id);
  } else if (req.headers['x-requested-with'] === 'maiterial-net') {
    res.setHeader('X-Maiterial-Session', session.id);
  }
  return session;
}

function buildServerState(session: ReturnType<typeof resolveSession>) {
  return {
    activeServerId: session.serverId,
    autoSwitch: session.autoSwitch,
    customOrigin: session.customOrigin,
    servers: getCachedServerList(session.customOrigin),
    lastSwitchReason: session.lastSwitchReason,
  };
}

// Health check
app.get('/api/health', async (_req, res) => {
  await ensureCatalogLoaded();
  res.json({
    ok: true,
    service: 'maiterial-net-bff',
    catalog: getCatalogMeta(),
    routeCount: MAIMAI_ROUTES.length,
    timestamp: new Date().toISOString(),
  });
});

// Multi-server management
app.get('/api/servers', (req, res) => {
  const session = resolveSession(req, res);
  res.json(buildServerState(session));
});

app.post('/api/servers/probe', async (req, res) => {
  const session = resolveSession(req, res);
  const customOrigin =
    typeof req.body?.customOrigin === 'string' ? req.body.customOrigin : session.customOrigin;
  if (typeof req.body?.customOrigin === 'string') {
    switchSessionServer(session, session.serverId, customOrigin);
  }
  await probeAllServers(session.customOrigin);
  res.json(buildServerState(session));
});

app.post('/api/servers/select', async (req, res) => {
  const session = resolveSession(req, res);
  const { serverId, customOrigin, autoSwitch } = req.body || {};
  const validIds: ServerId[] = ['intl', 'jp', 'custom', 'demo'];
  const nextId: ServerId = validIds.includes(serverId) ? serverId : session.serverId;

  const def = resolveServerDefinition(
    nextId,
    typeof customOrigin === 'string' ? customOrigin : session.customOrigin
  );
  switchSessionServer(
    session,
    nextId,
    typeof customOrigin === 'string' ? customOrigin : undefined,
    typeof autoSwitch === 'boolean' ? autoSwitch : undefined,
    `Manually selected ${def.name}`
  );

  res.json({
    ok: true,
    ...buildServerState(session),
  });
});

app.post('/api/servers/auto-select', async (req, res) => {
  const session = resolveSession(req, res);
  if (typeof req.body?.customOrigin === 'string') {
    switchSessionServer(session, session.serverId, req.body.customOrigin);
  }
  const probed = await probeAllServers(session.customOrigin);
  const pick = pickBestHealthyServer(probed);
  switchSessionServer(session, pick.serverId, undefined, true, pick.reason);

  res.json({
    ok: true,
    selectedServerId: pick.serverId,
    reason: pick.reason,
    ...buildServerState(session),
  });
});

// Official NET portal route map
app.get('/api/routes', (req, res) => {
  const session = resolveSession(req, res);
  const def = getActiveServerDef(session);
  const baseOrigin = def.id === 'demo' ? 'https://maimaidx-eng.com' : def.origin;
  res.json({
    serverId: session.serverId,
    origin: baseOrigin,
    discoveredPaths: Array.from(session.discoveredPaths),
    routes: MAIMAI_ROUTES.map((r) => ({
      ...r,
      upstreamUrl: `${baseOrigin}${r.path}`,
    })),
  });
});

// Catalog metadata
app.get('/api/catalog/meta', async (_req, res) => {
  await ensureCatalogLoaded();
  res.json(getCatalogMeta());
});

// Manual cache reset (only when user clicks Refresh!)
app.post('/api/cache/clear', (req, res) => {
  const session = resolveSession(req, res);
  invalidateSessionCache(session);
  res.json({ ok: true });
});

// Auth status
app.get('/api/auth/status', async (req, res) => {
  const session = resolveSession(req, res);
  const def = getActiveServerDef(session);
  res.json({
    authenticated: session.authenticated,
    mode: session.mode,
    serverId: session.serverId,
    serverOrigin: def.origin,
    autoSwitch: session.autoSwitch,
    playerName: session.playerName || (session.mode === 'demo' ? 'SKY☆RUNNER' : undefined),
    connectedAt: session.connectedAt,
    aimeCards: session.aimeCards,
    lastError: session.lastError,
  });
});

// Login via SEGA ID
app.post('/api/auth/login', async (req, res) => {
  const session = resolveSession(req, res);
  const { sid, password, retention = true, serverId, autoSwitch } = req.body || {};

  if (!sid || !password) {
    res.status(400).json({ ok: false, error: 'Both SEGA ID and password are required.' });
    return;
  }

  if (serverId && ['intl', 'jp', 'custom'].includes(serverId)) {
    switchSessionServer(
      session,
      serverId as ServerId,
      undefined,
      typeof autoSwitch === 'boolean' ? autoSwitch : undefined
    );
  } else if (typeof autoSwitch === 'boolean') {
    session.autoSwitch = autoSwitch;
  }

  try {
    const result = await loginWithSegaId(
      session,
      safeString(sid, '', 256),
      safeString(password, '', 256),
      Boolean(retention)
    );
    if (!result.ok) {
      res.status(401).json({ ok: false, error: result.error });
      return;
    }

    // Rotate session ID on authentication to prevent session fixation
    rotateSessionId(session);
    setSessionCookie(req, res, session.id);

    if (result.homeHtml) {
      const profile = parseHomeAndPlayerData(result.homeHtml);
      session.playerName = profile.name;
    }

    res.json({
      ok: true,
      mode: 'live',
      serverId: result.serverId || session.serverId,
      switchedServer: Boolean(result.switchedServer),
      playerName: session.playerName,
      connectedAt: session.connectedAt,
      aimeCards: result.aimeCards,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: `Could not reach the official NET authentication gateway: ${
        err instanceof Error ? err.message : 'Network error'
      }`,
    });
  }
});

// Connect via copied session cookies
app.post('/api/auth/cookie', async (req, res) => {
  const session = resolveSession(req, res);
  const { cookieString, serverId, autoSwitch } = req.body || {};

  if (!cookieString || typeof cookieString !== 'string') {
    res.status(400).json({ ok: false, error: 'Please paste a valid Cookie string from the official NET portal.' });
    return;
  }

  if (serverId && ['intl', 'jp', 'custom'].includes(serverId)) {
    switchSessionServer(
      session,
      serverId as ServerId,
      undefined,
      typeof autoSwitch === 'boolean' ? autoSwitch : undefined
    );
  } else if (typeof autoSwitch === 'boolean') {
    session.autoSwitch = autoSwitch;
  }

  try {
    const result = await connectWithCookies(session, cookieString);
    if (!result.ok) {
      res.status(401).json({ ok: false, error: result.error });
      return;
    }

    // Rotate session ID on authentication to prevent session fixation
    rotateSessionId(session);
    setSessionCookie(req, res, session.id);

    if (result.homeHtml) {
      const profile = parseHomeAndPlayerData(result.homeHtml);
      session.playerName = profile.name;
    }

    res.json({
      ok: true,
      mode: 'live',
      serverId: result.serverId || session.serverId,
      switchedServer: Boolean(result.switchedServer),
      playerName: session.playerName,
      connectedAt: session.connectedAt,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: `Failed to verify cookies against the official NET portal: ${
        err instanceof Error ? err.message : 'Network error'
      }`,
    });
  }
});

// Logout: destroy server session, abort in-flight tasks, and clear client cookie
app.post('/api/auth/logout', (req, res) => {
  const session = resolveSession(req, res);
  destroySession(session);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true, mode: 'demo' });
});

// Profile -> /maimai-mobile/home/ + /playerData/ + /friend/userFriendCode/
app.get('/api/profile', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    const p = buildDemoProfile();
    const customName = demoPlayerNameOverride.get(session.id);
    res.json(customName ? { ...p, name: customName } : p);
    return;
  }

  try {
    const homeHtml = await fetchMaimaiPage(session, '/maimai-mobile/home/');
    const playerHtml = await fetchMaimaiPage(session, '/maimai-mobile/playerData/', {
      optional: true,
    }).catch(() => undefined);
    const friendCodeHtml = await fetchMaimaiPage(session, '/maimai-mobile/friend/userFriendCode/', {
      optional: true,
    }).catch(() => undefined);

    const profile = parseHomeAndPlayerData(homeHtml, playerHtml, friendCodeHtml);
    const regionKey: 'intl' | 'jp' = session.serverId === 'jp' ? 'jp' : 'intl';
    const chartTotals = getCatalogChartTotals(regionKey);
    profile.clearSummary.chartTotals = chartTotals;
    if (!profile.clearSummary.totalCharts || profile.clearSummary.totalCharts <= 0) {
      profile.clearSummary.totalCharts = chartTotals.All;
    }
    if (session.authenticated) {
      session.playerName = profile.name;
    }
    res.json(profile);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SESSION_EXPIRED';
    res.status(msg === 'SESSION_EXPIRED' ? 401 : 502).json({
      error: msg,
      fallbackDemo: true,
    });
  }
});

// B50 Rating Target Music -> exact 15 New + 35 Old = 50 active rating songs + Candidates
app.get('/api/rating', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    res.json(buildDemoRatingBreakdown());
    return;
  }

  try {
    const html = await fetchMaimaiPage(session, '/maimai-mobile/home/ratingTargetMusic/', {
      optional: true,
    });
    const parsed = parseRatingTargetMusic(html);

    // Fetch ONLY the unique difficulty library pages present in the B50 (cached 5 min) so FC/AP/Sync/DX Stars populate accurately!
    const allParsed = [
      ...parsed.newSongs,
      ...parsed.oldSongs,
      ...(parsed.newCandidates || []),
      ...(parsed.oldCandidates || []),
    ];
    const neededDiffs = Array.from(new Set(allParsed.map((s) => s.diffIndex)));
    const libraryScores: ReturnType<typeof parseMusicList> = [];
    for (const d of neededDiffs) {
      try {
        const diffHtml = await fetchMaimaiPage(
          session,
          `/maimai-mobile/record/musicGenre/search/?genre=99&diff=${d}`,
          { optional: true }
        );
        libraryScores.push(...parseMusicList(diffHtml, d));
      } catch {
        // Non-fatal: still return B50 even if a difficulty page is temporarily unavailable
      }
    }

    const newSongs = mergeScoreBadgesFromLibrary(parsed.newSongs, libraryScores).map(enrichSongScore);
    const oldSongs = mergeScoreBadgesFromLibrary(parsed.oldSongs, libraryScores).map(enrichSongScore);
    const newCandidates = mergeScoreBadgesFromLibrary(
      parsed.newCandidates || [],
      libraryScores
    ).map(enrichSongScore);
    const oldCandidates = mergeScoreBadgesFromLibrary(
      parsed.oldCandidates || [],
      libraryScores
    ).map(enrichSongScore);

    const newTotal = newSongs.reduce((acc, s) => acc + s.rating, 0);
    const oldTotal = oldSongs.reduce((acc, s) => acc + s.rating, 0);

    res.json({
      ...parsed,
      totalRating: newTotal + oldTotal,
      newTotal,
      oldTotal,
      newAvg: newSongs.length ? Math.round(newTotal / newSongs.length) : 0,
      oldAvg: oldSongs.length ? Math.round(oldTotal / oldSongs.length) : 0,
      newFloor: newSongs.length ? Math.min(...newSongs.map((s) => s.rating)) : 0,
      oldFloor: oldSongs.length ? Math.min(...oldSongs.map((s) => s.rating)) : 0,
      newSongs,
      oldSongs,
      newCandidates,
      oldCandidates,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'PAGE_UNAVAILABLE') {
      res.json({
        totalRating: 0,
        newTotal: 0,
        oldTotal: 0,
        newAvg: 0,
        oldAvg: 0,
        newFloor: 0,
        oldFloor: 0,
        newSongs: [],
        oldSongs: [],
        source: 'live',
      });
      return;
    }
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Songs -> /maimai-mobile/record/musicGenre/search/?genre=99&diff=0..4
app.get('/api/songs', async (req, res) => {
  const session = resolveSession(req, res);
  const diffParam = safeString(req.query.diff, 'all', 16).trim();
  const parsedDiff = diffParam !== 'all' ? Number.parseInt(diffParam, 10) : NaN;
  const hasValidDiff =
    diffParam !== 'all' &&
    /^[0-4]$/.test(diffParam) &&
    Number.isInteger(parsedDiff) &&
    parsedDiff >= 0 &&
    parsedDiff <= 4;
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    const allDemo = buildDemoAllSongs();
    if (hasValidDiff) {
      res.json({
        source: 'demo',
        songs: allDemo.filter((s) => s.diffIndex === parsedDiff),
      });
      return;
    }
    res.json({ source: 'demo', songs: allDemo });
    return;
  }

  try {
    const diffs: DifficultyIndex[] = hasValidDiff
      ? [parsedDiff as DifficultyIndex]
      : [2, 3, 4];

    const collected = [];
    for (const d of diffs) {
      try {
        const html = await fetchMaimaiPage(
          session,
          `/maimai-mobile/record/musicGenre/search/?genre=99&diff=${d}`,
          { optional: true }
        );
        collected.push(...parseMusicList(html, d).map(enrichSongScore));
      } catch (e) {
        if (e instanceof Error && e.message === 'SESSION_EXPIRED') throw e;
      }
    }

    res.json({ source: 'live', songs: collected });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Recent 50 play records -> /maimai-mobile/record/
app.get('/api/records', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    res.json({ source: 'demo', records: buildDemoRecords() });
    return;
  }

  try {
    const html = await fetchMaimaiPage(session, '/maimai-mobile/record/', { optional: true });
    const records = parseRecentRecords(html).map(enrichPlayRecord);
    res.json({ source: 'live', records });
  } catch (err) {
    if (err instanceof Error && err.message === 'PAGE_UNAVAILABLE') {
      res.json({ source: 'live', records: [] });
      return;
    }
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Play record detail -> /maimai-mobile/record/playlogDetail/?idx=...
app.get('/api/records/:idx', async (req, res) => {
  const session = resolveSession(req, res);
  const { idx } = req.params;
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    const found = buildDemoRecords().find((r) => r.idx === idx || r.id === idx);
    res.json(found || {});
    return;
  }

  try {
    const html = await fetchMaimaiPage(
      session,
      `/maimai-mobile/record/playlogDetail/?idx=${encodeURIComponent(idx)}`,
      { optional: true }
    );
    res.json(parsePlaylogDetail(html));
  } catch {
    res.json({});
  }
});

// FIXED Events -> /map/ + /map/eventMap/ + /playerData/ (Missions!) + /playerData/stampCard/ + /ranking/deluxeRating/ + /shop/ (balance)
app.get('/api/events', async (req, res) => {
  const session = resolveSession(req, res);

  if (session.mode !== 'live' || !session.authenticated) {
    const spent = demoMilesDelta.get(session.id) || 0;
    res.json({
      ...DEMO_EVENTS,
      maiMiles: Math.max(0, DEMO_EVENTS.maiMiles - spent),
    });
    return;
  }

  try {
    const eventMapHtml = await fetchMaimaiPage(session, '/maimai-mobile/map/eventMap/', {
      optional: true,
    }).catch(() => undefined);
    const mapHtml = await fetchMaimaiPage(session, '/maimai-mobile/map/', { optional: true }).catch(
      () => undefined
    );
    const playerDataHtml = await fetchMaimaiPage(session, '/maimai-mobile/playerData/', {
      optional: true,
    }).catch(() => undefined);
    const stampHtml = await fetchMaimaiPage(session, '/maimai-mobile/playerData/stampCard/', {
      optional: true,
    }).catch(() => undefined);
    const rankingRes = await fetchFirstAvailableMaimaiPage(session, [
      '/maimai-mobile/ranking/deluxeRating/',
      '/maimai-mobile/ranking/',
    ]).catch(() => null);
    const shopHtml = await fetchMaimaiPage(session, '/maimai-mobile/shop/', {
      optional: true,
    }).catch(() => undefined);

    res.json(
      parseEventsData({
        playerDataHtml,
        mapHtml,
        eventMapHtml,
        stampHtml,
        rankingHtml: rankingRes?.html,
        shopHtml,
        upstreamRoutes: [
          '/maimai-mobile/map/',
          '/maimai-mobile/map/eventMap/',
          '/maimai-mobile/playerData/',
          '/maimai-mobile/playerData/stampCard/',
          rankingRes?.path || '/maimai-mobile/ranking/deluxeRating/',
        ],
      })
    );
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Event Map / Chiho Area Detail -> /maimai-mobile/map/eventMapDetail/?idx=... or /maimai-mobile/map/mapDetail/?idx=...
// Enriched with Gamerch Chiho Wiki progression & rewards (https://gamerch.com/maimai/533627)
app.get('/api/events/map-detail', async (req, res) => {
  const session = resolveSession(req, res);
  const id = safeString(req.query.id, '', 128);
  const idx = safeString(req.query.idx, '', 128);
  const type: 'Event' | 'Chiho' = safeString(req.query.type, 'Event', 16) === 'Chiho' ? 'Chiho' : 'Event';
  const hintName = typeof req.query.name === 'string' && req.query.name.trim() ? req.query.name.trim() : undefined;
  const hintCurrentKm =
    typeof req.query.currentKm === 'string' && req.query.currentKm !== '' && !Number.isNaN(Number(req.query.currentKm))
      ? Number(req.query.currentKm)
      : undefined;
  const hintTotalKm =
    typeof req.query.totalKm === 'string' && req.query.totalKm !== '' && !Number.isNaN(Number(req.query.totalKm))
      ? Number(req.query.totalKm)
      : undefined;
  const hintCompleted =
    req.query.completed === '1' || req.query.completed === 'true'
      ? true
      : req.query.completed === '0' || req.query.completed === 'false'
        ? false
        : undefined;
  const versionHint =
    typeof req.query.version === 'string' && req.query.version.trim() ? req.query.version.trim() : undefined;

  const def = getActiveServerDef(session);
  const baseOrigin = def.id === 'demo' ? 'https://maimaidx-eng.com' : def.origin;

  if (session.mode !== 'live' || !session.authenticated) {
    // Allow direct Gamerch Wiki Chiho preview when opening from Wiki Search in demo mode
    if (hintName && id.startsWith('wiki-')) {
      const wiki = await lookupChihoFromGamerch(hintName, { versionHint, mapType: type }).catch(() => null);
      if (wiki) {
        const curKm = hintCurrentKm ?? 0;
        const baseDetail = {
          id,
          name: wiki.name,
          type,
          releaseVersion: wiki.version,
          period: wiki.period || 'Gamerch Wiki Reference',
          currentKm: curKm,
          totalKm: wiki.totalKm,
          remainingKm: Math.max(0, wiki.totalKm - curKm),
          completed: wiki.totalKm > 0 && curKm > 0 && curKm >= wiki.totalKm,
        hasCompleteBadge: false,
          upstreamUrl: `${baseOrigin}/maimai-mobile/map/`,
          wikiUrl: wiki.wikiUrl,
          wikiEnriched: true,
          milestones: [],
          source: 'demo' as const,
        };
        res.json(enrichEventMapDetailWithGamerch(baseDetail, wiki));
        return;
      }
    }

    const found = DEMO_EVENTS.maps.find((m) => m.id === id || m.idx === idx) || DEMO_EVENTS.maps[0];
    const pathUrl =
      found.detailPath ||
      (found.type === 'Event'
        ? `/maimai-mobile/map/eventMapDetail/?idx=${encodeURIComponent(found.idx || '101')}`
        : `/maimai-mobile/map/mapDetail/?idx=${encodeURIComponent(found.idx || '201')}`);

    const demoDetail = {
      id: found.id,
      name: found.name,
      type: found.type,
      period: found.endsAt ? `Event Period: Until ${found.endsAt}` : 'Permanent Chiho Area',
      currentKm: found.currentKm,
      totalKm: found.totalKm,
      remainingKm: found.completed ? 0 : Math.max(0, found.totalKm - found.currentKm),
      completed: found.completed,
      hasCompleteBadge: found.completed,
      bannerUrl: found.bannerUrl,
      description: found.rewardSummary,
      upstreamUrl: `${baseOrigin}${pathUrl}`,
      milestones: (found.milestones || []).map((m) => ({
        ...m,
        unlocked: found.completed ? true : m.distanceKm === 0 ? found.currentKm > 0 : found.currentKm >= m.distanceKm,
        remainingToUnlockKm:
          found.completed || found.currentKm >= m.distanceKm
            ? 0
            : Math.max(0, m.distanceKm - found.currentKm),
      })),
      source: 'demo' as const,
    };

    const wiki = await lookupChihoFromGamerch(found.name, { versionHint, mapType: found.type }).catch(() => null);
    res.json(wiki ? enrichEventMapDetailWithGamerch(demoDetail, wiki) : demoDetail);
    return;
  }

  // Allow direct Gamerch Wiki preview even in live mode when opening from Wiki Search without a SEGA idx
  if (!idx && hintName) {
    const wiki = await lookupChihoFromGamerch(hintName, { versionHint, mapType: type }).catch(() => null);
    if (wiki) {
      const curKm = hintCurrentKm ?? 0;
      const baseDetail = {
        id: id || `wiki-${wiki.normalizedName}`,
        name: wiki.name,
        type,
        releaseVersion: wiki.version,
        period: wiki.period,
        currentKm: curKm,
        totalKm: wiki.totalKm,
        remainingKm: Math.max(0, wiki.totalKm - curKm),
        completed: (Boolean(hintCompleted) && curKm > 0) || (wiki.totalKm > 0 && curKm > 0 && curKm >= wiki.totalKm),
        hasCompleteBadge: Boolean(hintCompleted) && curKm > 0,
        upstreamUrl: `${baseOrigin}/maimai-mobile/map/`,
        wikiUrl: wiki.wikiUrl,
        wikiEnriched: true,
        milestones: [],
        source: 'live' as const,
      };
      res.json(enrichEventMapDetailWithGamerch(baseDetail, wiki));
      return;
    }
  }

  if (!idx) {
    res.status(400).json({ error: 'Missing map idx parameter.' });
    return;
  }

  const detailPath =
    type === 'Event'
      ? `/maimai-mobile/map/eventMapDetail/?idx=${encodeURIComponent(idx)}`
      : `/maimai-mobile/map/mapDetail/?idx=${encodeURIComponent(idx)}`;

  try {
    const html = await fetchMaimaiPage(session, detailPath, { optional: true });
    const parsed = parseEventMapDetail(html, {
      id: id || `${type}-${idx}`,
      type,
      upstreamUrl: `${baseOrigin}${detailPath}`,
      hintName,
      hintCurrentKm,
      hintTotalKm,
      hintCompleted,
    });
    const wiki = await lookupChihoFromGamerch(parsed.name || hintName || '', {
      versionHint,
      mapType: type,
    }).catch(() => null);
    res.json(enrichEventMapDetailWithGamerch(parsed, wiki));
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch event detail page.',
    });
  }
});

// Gamerch Chiho Wiki search by release version & chiho/reward query
app.get('/api/events/chiho-wiki', async (req, res) => {
  resolveSession(req, res);
  const version = typeof req.query.version === 'string' && req.query.version.trim() ? req.query.version.trim() : undefined;
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
  try {
    const data = await searchGamerchChihosByVersion({ version, query });
    res.json(data);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch Gamerch Chiho wiki data.',
    });
  }
});

// FIXED maiMile Shop -> exact URL /maimai-mobile/shop/
app.get('/api/shop', async (req, res) => {
  const session = resolveSession(req, res);

  if (session.mode !== 'live' || !session.authenticated) {
    const spent = demoMilesDelta.get(session.id) || 0;
    res.json({
      ...DEMO_SHOP,
      maiMiles: Math.max(0, DEMO_SHOP.maiMiles - spent),
      items: DEMO_SHOP.items.map((item) => ({
        ...item,
        owned: item.owned || demoShopOwned.has(`${session.id}:${item.id}`),
      })),
    });
    return;
  }

  try {
    const shopRes = await fetchFirstAvailableMaimaiPage(session, [
      '/maimai-mobile/shop/',
      '/maimai-mobile/collection/shop/',
    ]);
    if (!shopRes) {
      res.json({
        source: 'live',
        upstreamRoute: '/maimai-mobile/shop/',
        maiMiles: 0,
        items: [],
      });
      return;
    }
    res.json(parseShopData(shopRes.html, shopRes.path));
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Shop Exchange POST -> /maimai-mobile/shop/exchange/ (with hidden idx + token)
app.post('/api/shop/exchange', async (req, res) => {
  const session = resolveSession(req, res);
  const { itemId, formAction, formFields } = req.body || {};

  if (session.mode !== 'live' || !session.authenticated) {
    const item = DEMO_SHOP.items.find((i) => i.id === itemId);
    if (!item) {
      res.status(404).json({ ok: false, error: 'Shop item not found.' });
      return;
    }
    const spent = demoMilesDelta.get(session.id) || 0;
    const balance = DEMO_SHOP.maiMiles - spent;
    if (balance < item.costMiles) {
      res.status(400).json({ ok: false, error: 'Not enough maiMile for this exchange.' });
      return;
    }
    demoMilesDelta.set(session.id, spent + item.costMiles);
    if (item.category !== 'Ticket' && item.category !== 'Present') {
      demoShopOwned.add(`${session.id}:${item.id}`);
    }
    res.json({
      ok: true,
      message: `Exchanged "${item.name}" for ${item.costMiles.toLocaleString()} maiMile (Demo preview).`,
      remainingMiles: balance - item.costMiles,
    });
    return;
  }

  const cleanFormAction = safeString(formAction, '', 512);
  if (!cleanFormAction) {
    res.status(400).json({ ok: false, error: 'Missing live exchange form action from upstream server.' });
    return;
  }

  try {
    const def = getActiveServerDef(session);
    // Validate client-provided formAction stays strictly same-origin under /maimai-mobile/shop/
    const resolvedAction = new URL(resolveSameOriginMaimaiUrl(def.origin, cleanFormAction));
    if (!resolvedAction.pathname.startsWith('/maimai-mobile/shop/')) {
      res.status(400).json({ ok: false, error: 'Invalid shop exchange action path.' });
      return;
    }

    const firstRes = await postMaimaiForm(
      session,
      `${resolvedAction.pathname}${resolvedAction.search}`,
      safeStringRecord(formFields, 32, 256),
      '/maimai-mobile/shop/'
    );

    // Handle optional 2-step SEGA exchange confirmation page if returned, strictly validating target origin & shop path
    const $confirm = cheerio.load(firstRes.text);
    const $confirmForm = $confirm('form[action*="exchange"]').first();
    if ($confirmForm.length) {
      const confirmAction = $confirmForm.attr('action');
      const confirmFields: Record<string, string> = {};
      $confirmForm.find('input[type="hidden"]').each((_, inp) => {
        const k = $confirm(inp).attr('name');
        const v = $confirm(inp).attr('value') ?? '';
        if (k) confirmFields[k] = v;
      });
      if (confirmAction && Object.keys(confirmFields).length > 0) {
        const resolvedConfirm = new URL(resolveSameOriginMaimaiUrl(def.origin, confirmAction));
        if (!resolvedConfirm.pathname.startsWith('/maimai-mobile/shop/')) {
          throw new Error('Blocked unexpected shop confirmation target.');
        }
        await postMaimaiForm(
          session,
          `${resolvedConfirm.pathname}${resolvedConfirm.search}`,
          confirmFields,
          firstRes.finalUrl
        );
      }
    }

    // IMPORTANT: Invalidate cached shop & collection HTML so the exchanged item immediately shows as Owned!
    invalidateSessionCache(session, '/maimai-mobile/shop/');
    invalidateSessionCache(session, '/maimai-mobile/collection/');

    res.json({ ok: true, message: 'Shop exchange completed!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Shop exchange failed.',
    });
  }
});

// FIXED Circle & CiRCLE FESTA -> exact URLs /circle/, /circleMember/, /circleRanking/, /circlePointReward/, /circle/festa/, /festaRanking, /festaHistory
app.get('/api/circle', async (req, res) => {
  const session = resolveSession(req, res);

  if (session.mode !== 'live' || !session.authenticated) {
    const votedTeamId = demoFestaVote.get(session.id);
    const teams = DEMO_CIRCLE.festa.teams.map((t) => ({
      ...t,
      voted: votedTeamId ? t.id === votedTeamId : t.voted,
    }));
    res.json({
      ...DEMO_CIRCLE,
      festa: {
        ...DEMO_CIRCLE.festa,
        teams,
      },
    });
    return;
  }

  try {
    const circleHtml = await fetchMaimaiPage(session, '/maimai-mobile/circle/', {
      optional: true,
    }).catch(() => undefined);
    const memberHtml = await fetchMaimaiPage(session, '/maimai-mobile/circle/circleMember/', {
      optional: true,
    }).catch(() => undefined);
    const rankingHtml = await fetchMaimaiPage(session, '/maimai-mobile/circle/circleRanking/', {
      optional: true,
    }).catch(() => undefined);
    const rewardHtml = await fetchMaimaiPage(session, '/maimai-mobile/circle/circlePointReward/', {
      optional: true,
    }).catch(() => undefined);
    const festaRes = await fetchFirstAvailableMaimaiPage(session, [
      '/maimai-mobile/circle/festa/',
      '/maimai-mobile/circle/festa',
    ]).catch(() => null);
    const festaRankingRes = await fetchFirstAvailableMaimaiPage(session, [
      '/maimai-mobile/circle/festa/festaRanking/',
      '/maimai-mobile/circle/festa/festaRanking',
    ]).catch(() => null);
    const festaHistoryRes = await fetchFirstAvailableMaimaiPage(session, [
      '/maimai-mobile/circle/festa/festaHistory/',
      '/maimai-mobile/circle/festa/festaHistory',
    ]).catch(() => null);

    res.json(
      parseCircleData({
        circleHtml,
        memberHtml,
        rankingHtml,
        rewardHtml,
        festaHtml: festaRes?.html,
        festaRankingHtml: festaRankingRes?.html,
        festaHistoryHtml: festaHistoryRes?.html,
        upstreamRoutes: [
          '/maimai-mobile/circle/',
          festaRes?.path || '/maimai-mobile/circle/festa/',
          '/maimai-mobile/circle/circleMember/',
          '/maimai-mobile/circle/circleRanking/',
        ],
      })
    );
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// CiRCLE FESTA Team Vote
app.post('/api/circle/festa/vote', async (req, res) => {
  const session = resolveSession(req, res);
  const teamId = safeString(req.body?.teamId, '', 64);

  if (session.mode !== 'live' || !session.authenticated) {
    demoFestaVote.set(session.id, teamId || 'team-a');
    res.json({ ok: true, message: 'Updated CiRCLE FESTA team selection (Demo preview).' });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      '/maimai-mobile/circle/festa/vote/',
      { team: teamId },
      '/maimai-mobile/circle/festa/'
    );
    res.json({ ok: true, message: 'CiRCLE FESTA vote submitted!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to submit CiRCLE FESTA vote.',
    });
  }
});

// FIXED Options -> /updateUserOption/ (39 cabinet options) + /favorite/musicList + /updateUserName/ + /updateUserFriendRegistOption/
app.get('/api/options', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    const overrides = demoOptionsOverride.get(session.id) || {};
    const removed = demoRemovedFavorites.get(session.id) || new Set<string>();
    const favs = (DEMO_OPTIONS.favoriteSongs || [])
      .filter((f) => !removed.has(f.id))
      .map(enrichFavoriteSong);

    res.json({
      ...DEMO_OPTIONS,
      playerName: demoPlayerNameOverride.get(session.id) || DEMO_OPTIONS.playerName,
      friendRegistSkip: demoFriendRegistOverride.get(session.id) ?? DEMO_OPTIONS.friendRegistSkip,
      favoriteSongs: favs,
      options: DEMO_OPTIONS.options.map((opt) => ({
        ...opt,
        value: overrides[opt.key] ?? opt.value,
      })),
    });
    return;
  }

  try {
    const optionHtml = await fetchMaimaiPage(
      session,
      '/maimai-mobile/home/userOption/updateUserOption/',
      { optional: true }
    ).catch(() => '');
    const userNameHtml = await fetchMaimaiPage(
      session,
      '/maimai-mobile/home/userOption/updateUserName/',
      { optional: true }
    ).catch(() => undefined);
    const favoriteMusicHtml = await fetchMaimaiPage(
      session,
      '/maimai-mobile/home/userOption/favorite/musicList',
      { optional: true }
    ).catch(() => undefined);
    const friendRegistHtml = await fetchMaimaiPage(
      session,
      '/maimai-mobile/home/userOption/updateUserFriendRegistOption/',
      { optional: true }
    ).catch(() => undefined);

    const parsed = parseUserOptions(
      optionHtml,
      '/maimai-mobile/home/userOption/updateUserOption/',
      { userNameHtml, favoriteMusicHtml, friendRegistHtml }
    );
    parsed.favoriteSongs = (parsed.favoriteSongs || []).map(enrichFavoriteSong);
    res.json(parsed);
  } catch {
    res.json({
      source: 'live',
      upstreamRoute: '/maimai-mobile/home/userOption/updateUserOption/',
      options: [],
      favoriteSongs: [],
    });
  }
});

// Update Cabinet Game Options -> POST /maimai-mobile/home/userOption/updateUserOption/update/
app.post('/api/options/update', async (req, res) => {
  const session = resolveSession(req, res);
  const cleanValues = safeStringRecord(req.body?.values, 64, 128);
  const cleanHidden = safeStringRecord(req.body?.hiddenFields, 32, 256);
  const cleanAction = safeString(req.body?.formAction, '/maimai-mobile/home/userOption/updateUserOption/update/', 512);

  if (session.mode !== 'live' || !session.authenticated) {
    const prev = demoOptionsOverride.get(session.id) || {};
    const merged = safeStringRecord({ ...prev, ...cleanValues }, 64, 128);
    demoOptionsOverride.set(session.id, merged);
    res.json({ ok: true, message: 'Cabinet game options saved (Demo preview).' });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      cleanAction,
      { ...cleanHidden, ...cleanValues },
      '/maimai-mobile/home/userOption/updateUserOption/'
    );
    invalidateSessionCache(session, '/maimai-mobile/home/userOption/');
    res.json({ ok: true, message: 'Cabinet game options synced live!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save options.',
    });
  }
});

// Update Player Name -> POST /maimai-mobile/home/userOption/updateUserName/update/
app.post('/api/options/username', async (req, res) => {
  const session = resolveSession(req, res);
  const cleanName = safeString(req.body?.userName, '', 64).trim();
  const cleanToken = safeString(req.body?.token, '', 256);
  if (!cleanName) {
    res.status(400).json({ ok: false, error: 'Player name cannot be empty.' });
    return;
  }

  if (session.mode !== 'live' || !session.authenticated) {
    demoPlayerNameOverride.set(session.id, cleanName);
    res.json({ ok: true, message: `Updated Player Name to "${cleanName}" (Demo preview).` });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      '/maimai-mobile/home/userOption/updateUserName/update/',
      { userName: cleanName, ...(cleanToken ? { token: cleanToken } : {}) },
      '/maimai-mobile/home/userOption/updateUserName/'
    );
    if (session.authenticated) {
      session.playerName = cleanName;
    }
    invalidateSessionCache(session, '/maimai-mobile/home/');
    res.json({ ok: true, message: 'Player Name updated live!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update Player Name.',
    });
  }
});

// Update Friend Registration Skip -> POST /maimai-mobile/home/userOption/updateUserFriendRegistOption/update/
app.post('/api/options/friend-regist', async (req, res) => {
  const session = resolveSession(req, res);
  const cleanOption = safeString(req.body?.userOption, '0', 16);
  const cleanToken = safeString(req.body?.token, '', 256);

  if (session.mode !== 'live' || !session.authenticated) {
    demoFriendRegistOverride.set(session.id, cleanOption);
    res.json({ ok: true, message: 'Friend registration skip setting updated (Demo preview).' });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      '/maimai-mobile/home/userOption/updateUserFriendRegistOption/update/',
      { userOption: cleanOption, ...(cleanToken ? { token: cleanToken } : {}) },
      '/maimai-mobile/home/userOption/updateUserFriendRegistOption/'
    );
    invalidateSessionCache(session, '/maimai-mobile/home/userOption/');
    res.json({ ok: true, message: 'Friend registration skip setting synced live!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update setting.',
    });
  }
});

// Remove Favorite Song -> POST /maimai-mobile/home/userOption/favorite/musicList/favoriteDrop/
app.post('/api/options/favorite/remove', async (req, res) => {
  const session = resolveSession(req, res);
  const cleanId = safeString(req.body?.id, '', 128);
  const cleanOrderId = safeString(req.body?.orderId, '', 128);
  const cleanMusicId = safeString(req.body?.musicId, '', 128);
  const cleanToken = safeString(req.body?.token, '', 256);
  const cleanAction = safeString(req.body?.removeAction, '/maimai-mobile/home/userOption/favorite/musicList/favoriteDrop/', 512);

  if (session.mode !== 'live' || !session.authenticated) {
    if (!demoRemovedFavorites.has(session.id)) {
      demoRemovedFavorites.set(session.id, new Set());
    }
    const set = demoRemovedFavorites.get(session.id)!;
    if (cleanId && set.size < 100) set.add(cleanId);
    res.json({ ok: true, message: 'Removed song from Favorites (Demo preview).' });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      cleanAction,
      {
        orderId: cleanOrderId,
        musicId: cleanMusicId,
        ...(cleanToken ? { token: cleanToken } : {}),
      },
      '/maimai-mobile/home/userOption/favorite/musicList'
    );
    invalidateSessionCache(session, '/maimai-mobile/home/userOption/favorite/');
    res.json({ ok: true, message: 'Removed song from Favorites!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to remove favorite song.',
    });
  }
});

// FIXED Friends -> auto-paginates ALL pages (/maimai-mobile/friend/pages/?idx=<p>&type=next) so ALL friends are returned!
app.get('/api/friends', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    res.json({ source: 'demo', friends: buildDemoFriends() });
    return;
  }

  try {
    const page1Html = await fetchMaimaiPage(session, '/maimai-mobile/friend/', { optional: true });
    const first = parseFriendsPage(page1Html);
    const allFriends: FriendItem[] = [...first.friends];
    const seen = new Set(allFriends.map((f) => f.idx || f.name));

    const maxPages = Math.min(first.totalPages, 12);
    for (let p = 1; p < maxPages; p++) {
      try {
        const nextHtml = await fetchMaimaiPage(
          session,
          `/maimai-mobile/friend/pages/?idx=${p}&type=next`,
          { optional: true }
        );
        const parsedNext = parseFriendsPage(nextHtml);
        for (const f of parsedNext.friends) {
          const key = f.idx || f.name;
          if (!seen.has(key)) {
            seen.add(key);
            allFriends.push(f);
          }
        }
      } catch {
        break;
      }
    }

    res.json({ source: 'live', friends: allFriends });
  } catch {
    res.json({ source: 'live', friends: [] });
  }
});

// FIXED Collections -> Icon, Nameplate, Frame, Title, Partner, Tour Member with exact DOM classes & CSRF tokens
app.get('/api/collections', async (req, res) => {
  const session = resolveSession(req, res);
  if (session.mode !== 'live' || !session.authenticated) {
    const eqMap = demoEquipped.get(session.id) || {};
    const activePresetId = eqMap['Tour Preset'] || 'preset-1';
    const presets = DEMO_TOUR_MEMBERS.presets.map((p) => ({
      ...p,
      active: p.id === activePresetId,
    }));
    const activePreset = presets.find((p) => p.active) || presets[0];
    res.json({
      source: 'demo',
      collections: DEMO_COLLECTIONS.map((item) => ({
        ...item,
        equipped: eqMap[item.category] ? eqMap[item.category] === item.id : item.equipped,
      })),
      tourMembers: {
        currentFormation: activePreset ? activePreset.members : DEMO_TOUR_MEMBERS.currentFormation,
        presets,
      },
    });
    return;
  }

  try {
    const iconHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/', {
      optional: true,
    }).catch(() => '');
    const plateHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/nameplate/', {
      optional: true,
    }).catch(() => '');
    const frameHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/frame/', {
      optional: true,
    }).catch(() => '');
    const trophyHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/trophy/', {
      optional: true,
    }).catch(() => '');
    const partnerHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/partner/', {
      optional: true,
    }).catch(() => '');
    const charaHtml = await fetchMaimaiPage(session, '/maimai-mobile/collection/character/', {
      optional: true,
    }).catch(() => '');

    // Ensure ALL obtained Titles are fetched even when SEGA filters /collection/trophy/ by category/rarity
    const titleItemsMap = new Map<string, ReturnType<typeof parseCollections>[number]>();
    for (const t of parseCollections(trophyHtml, 'Title')) {
      titleItemsMap.set(t.idx || t.name, t);
    }
    if (trophyHtml) {
      const $t = cheerio.load(trophyHtml);
      const genreOpts = $t('select[name="genre"] option')
        .map((_, o) => $t(o).attr('value') || '')
        .get()
        .filter((v) => v && v !== '0');
      const targetGenres = genreOpts.includes('99')
        ? ['99']
        : Array.from(new Set(genreOpts)).slice(0, 8);
      for (const g of targetGenres) {
        try {
          const gHtml = await fetchMaimaiPage(
            session,
            `/maimai-mobile/collection/trophy/?genre=${encodeURIComponent(g)}`,
            { optional: true }
          );
          for (const t of parseCollections(gHtml, 'Title')) {
            const key = t.idx || t.name;
            if (!titleItemsMap.has(key)) titleItemsMap.set(key, t);
          }
        } catch {
          // Non-fatal
        }
      }
    }

    const parsedTour = parseTourMembersPage(charaHtml);

    const collections = [
      ...parseCollections(iconHtml, 'Icon'),
      ...parseCollections(plateHtml, 'Nameplate'),
      ...parseCollections(frameHtml, 'Frame'),
      ...Array.from(titleItemsMap.values()),
      ...parseCollections(partnerHtml, 'Partner'),
      ...parsedTour.obtained,
    ];
    res.json({ source: 'live', collections, tourMembers: parsedTour.formation });
  } catch {
    res.json({ source: 'live', collections: [] });
  }
});

// Equip collection item (forwards hidden `token` + `idx`, strictly validated)
app.post('/api/collections/equip', async (req, res) => {
  const session = resolveSession(req, res);
  const cleanId = safeString(req.body?.id, '', 128);
  const cleanCategory = safeString(req.body?.category, '', 32);
  const cleanIdx = safeString(req.body?.idx, '', 128);
  const cleanToken = safeString(req.body?.token, '', 256);
  const cleanAction = safeString(req.body?.formAction, '', 512);

  if (session.mode !== 'live' || !session.authenticated) {
    const allowedDemoCats = new Set(['Title', 'Icon', 'Nameplate', 'Frame', 'Partner', 'Tour Member', 'Tour Preset']);
    if (!allowedDemoCats.has(cleanCategory) || !cleanId) {
      res.status(400).json({ ok: false, error: 'Invalid collection category or item id.' });
      return;
    }
    const eqMap = demoEquipped.get(session.id) || {};
    eqMap[cleanCategory] = cleanId;
    demoEquipped.set(session.id, eqMap);
    res.json({ ok: true, message: `Equipped ${cleanCategory} item (Demo preview).` });
    return;
  }

  if (!cleanAction || !cleanIdx) {
    res.status(400).json({ ok: false, error: 'Missing collection form target.' });
    return;
  }

  try {
    await postMaimaiForm(
      session,
      cleanAction,
      { idx: cleanIdx, ...(cleanToken ? { token: cleanToken } : {}) },
      '/maimai-mobile/collection/'
    );
    invalidateSessionCache(session, '/maimai-mobile/collection/');
    res.json({ ok: true, message: 'Equipped live!' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to equip collection item.',
    });
  }
});

// Cabinet Picture Album -> /maimai-mobile/playerData/photo/
app.get('/api/album', async (req, res) => {
  const session = resolveSession(req, res);
  await ensureCatalogLoaded();

  if (session.mode !== 'live' || !session.authenticated) {
    res.json(buildDemoAlbum());
    return;
  }

  try {
    const html = await fetchMaimaiPage(session, '/maimai-mobile/playerData/photo/', {
      optional: true,
    });
    res.json(parsePhotoAlbum(html, '/maimai-mobile/playerData/photo/'));
  } catch (err) {
    if (err instanceof Error && err.message === 'PAGE_UNAVAILABLE') {
      res.json({
        source: 'live',
        upstreamRoute: '/maimai-mobile/playerData/photo/',
        photos: [],
      });
      return;
    }
    res.status(401).json({ error: err instanceof Error ? err.message : 'SESSION_EXPIRED' });
  }
});

// Live Route Inspector Proxy (normalizes dot-segments via URL parsing before checking /maimai-mobile/)
app.get('/api/proxy/page', async (req, res) => {
  const session = resolveSession(req, res);
  const rawPath = safeString(req.query.path, '/maimai-mobile/home/', 512);
  const def = getActiveServerDef(session);
  const baseOrigin = def.id === 'demo' ? 'https://maimaidx-eng.com' : def.origin;

  let normalizedPath = '';
  try {
    const resolved = new URL(resolveSameOriginMaimaiUrl(baseOrigin, rawPath));
    normalizedPath = `${resolved.pathname}${resolved.search}`;
  } catch {
    res.status(400).json({ error: 'Path must resolve strictly within /maimai-mobile/' });
    return;
  }

  if (session.mode !== 'live' || !session.authenticated) {
    const matched = MAIMAI_ROUTES.find((r) => r.path === normalizedPath);
    res.json({
      path: normalizedPath,
      upstreamUrl: `${baseOrigin}${normalizedPath}`,
      title: matched ? `${matched.title} (Demo Preview)` : `Maiterial Net • ${normalizedPath}`,
      headings: [matched?.title || normalizedPath, 'Connect your SEGA ID or Session Cookie to fetch live HTML'],
      links: MAIMAI_ROUTES.map((r) => ({ text: r.title, path: r.path })),
      textBlocks: [
        matched?.description || `Direct route bridge to ${baseOrigin}.`,
        'When connected live, this endpoint proxies authenticated requests to the active server and extracts structured headings, links, and content blocks.',
      ],
      source: 'demo',
    });
    return;
  }

  try {
    const html = await fetchMaimaiPage(session, normalizedPath, { optional: true });
    res.json(parseGenericMaimaiPage(html, normalizedPath));
  } catch (err) {
    res.json({
      path: normalizedPath,
      upstreamUrl: `${baseOrigin}${normalizedPath}`,
      title: `${normalizedPath} (Unavailable on this server)`,
      headings: ['Page unavailable or not active on current server'],
      links: [],
      textBlocks: [
        `Upstream returned: ${err instanceof Error ? err.message : 'PAGE_UNAVAILABLE'}. Your live session remains active.`,
      ],
      source: 'live',
    });
  }
});

// Strict allowlisted raster image asset proxy (HTTPS, manual redirect re-check, raster MIME allowlist, CSP sandbox)
app.get('/api/asset', async (req, res) => {
  const session = resolveSession(req, res);
  const rawUrl = safeString(req.query.url, '', 2048);
  if (!rawUrl) {
    res.status(400).send('Missing url');
    return;
  }

  try {
    const { buffer, contentType, usedCookies } = await fetchAllowedAsset(session, rawUrl);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', usedCookies ? 'private, no-store' : 'public, max-age=86400');
    res.send(buffer);
  } catch {
    res.status(404).send('Asset unavailable');
  }
});

// Serve built production SPA
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Sanitized 4-argument Express error handler (never exposes stack traces or host paths)
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status =
    typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
  res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    error: status === 400 ? 'Malformed request payload.' : 'Internal server error.',
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Maiterial Net BFF listening on http://${HOST}:${PORT}`);
});
