# Maiterial Net

## Heavily Vibecoded Project, There Will Always Be Bugs

## Unofficial Fan Project 
**Maiterial Net** is an independent, unofficial UI wrapper and is **not affiliated with, endorsed by, or associated with SEGA / SEGA FAVE CORPORATION**. Using third-party wrappers in Live Mode may violate upstream Terms of Service and carries a risk of account restriction or suspension. Use Live Mode at your own discretion — or explore every view safely offline in **Demo Sandbox** mode.

## Features

- **Overview Dashboard**: Player profile summary, rating tier plate, peak rating, current-version vs. all-version play counts, clear & medal milestones (SSS+, SSS, AP+, AP, FC+, FC, FDX+, FDX), and recent plays.
- **Best 50 (B50) Rating Analyzer & Image Generator**:
  - Exact **Best 15 New** + **Best 35 Old** breakdown (50 active rating charts) plus rating-up target recommendations.
  - Export B50 as JSON or generate a high-resolution **shareable PNG showcase card** with 3 visual styles (*Midnight Prism*, *Sky Daybreak*, *Arcade Neon*), proxied song jackets, **Copy Image**, and **Download PNG**.
- **Music Library & Scores**: Instant client-side search, difficulty/chart-type/level/genre/medal filtering, compact table and visual card views, and detailed chart inspection sheets.
- **Recent Playlog**: Last 50 plays with chart levels, achievement %, DX stars, and full judgement/timing breakdowns.
- **Cabinet Picture Album**: View arcade cabinet Memorial Photos in a full-resolution lightbox, download individual photos with clean date/song/difficulty filenames, or multi-select and export as a single UTF-8 **`.zip` archive**.
- **Events, Chiho Maps, Weekly Missions, Stamp Cards & Rankings**: Live area progress and milestone tracking enriched with release-version lookup and reward details from the Gamerch wiki.
- **maiMile Shop**: Browse Tickets, Tour Members, Nameplates, Frames, Presents, and Partners with confirmation dialogs before permanent exchanges.
- **Circle & CiRCLE FESTA**: Overview, member roster, point ranking, and live FESTA standings (Top 3 + Around Your Circle divider) & season history.
- **Friends & Rivals**: Auto-paginated full friends roster, favorites, rivals, and friend code view.
- **Collections**: Icons, Nameplates, Frames, Titles, Tour Members, and Partners with live equip support.
- **Cabinet Options & Favorite Songs**: Manage cabinet game options, Favorite Songs, player name, friend registration skip setting, startup caution toggle, and route proxy inspector.
- **Mobile-First Material You UI**: Dynamic seed palettes (*Prism Sky*, *Master Violet*, *Coral*, *Emerald*, *Amber*), Dark/Light mode, responsive phone layout, and a top-bar Search popup button on compact screens.

## Problems, Bugs, and Missing Features (That I Discovered, There Might Be More Unidentified Bugs)

- **Event and Chiho Area Details**: Currently can't show the progress correctly while on Live Mode.
- **Friends**: Very limited function wise.
- **Account Management**: Basically anything from friend management (unfriend, rivals, favorite) and circle member is not available right now.
- **Circle**: Circle is mostly not working.
- **Collection**: Some collections may not displayed correctly.
- And maybe more undiscovered problems.

## Data Sources & Attribution

- **Song & Chart Metadata**: Obtained from the [**Zetaraku Arcade Songs Database**](https://arcade-songs.zetaraku.dev/maimai/), providing internal chart constants, artists, BPM, release versions, note counts, note designers, region flags, and cover jackets.
- **Chiho & Event Milestone Database**: Enriched from the [**Gamerch Wiki**](https://gamerch.com/maimai/533627) (cached locally under `server/.cache/`).
- **Live Player Data**: Synced on demand exclusively when signed in via your local BFF session to the official International or Japan NET mobile portal.

## Security & Safe Wrapper Protections

### Shared Wrapper Protections
- **Polite Wrapper Behavior**: Serialized per-session request queue with human pacing (`350ms` minimum interval), strict on-demand tab loading, and 5-minute local page caching (never bulk-scrapes in the background).
- **Scoped Upstream Isolation**: Strict RFC 6265 cookie jar scoping (path-boundary matching, specificity ordering, expiration enforcement, `__Host-`/`__Secure-` checks, IP/custom-origin restrictions), explicit SEGA host redirect allowlist (port 443, no credentialed URLs), endpoint-scoped `formAction` prefixes, and confirmation dialogs before irreversible actions (such as maiMile exchanges).
- **Clean Session Lifecycle**: Atomic `authEpoch` logout & server-switch fencing, immediate memory/UI state clearing on disconnect or dialog close, and automatic re-authentication prompts when an upstream live session expires.

### Web / Local Server (Express BFF)
- **Local-Only by Default**: Express binds strictly to `127.0.0.1` (`HOST` env override available) with `X-Powered-By` disabled and explicit `TRUST_PROXY` support for reverse-proxy HTTPS deployments.
- **CORS, CSRF, CSP & Rate Limiting**: Explicit origin allowlist (dev ports `:5173`/`:4173` disabled in production), `Origin` / `Sec-Fetch-Site` / `X-Requested-With` validation on all `POST /api/*` routes, cross-site GET CSRF & state-changing path blocks on `/api/proxy/page` and `/api/asset`, full CSP + `Cache-Control: no-store` + `X-Frame-Options: DENY` + HSTS over HTTPS, and per-IP sliding-window rate limiting.
- **In-Memory Session & Credential Hygiene**: Server-issued 48-hex `HttpOnly` session IDs (bearer `X-Maiterial-Session` strictly restricted to Capacitor WebView origins), stateless anonymous demo GET handling (preventing session-pool eviction DoS), atomic session ID rotation on login/cookie sync, `AbortController` request cancellation on logout or server switch, and strictly in-memory credentials (never written to disk).
- **DNS-Pinned Outbound Proxy & Asset Guard**: Single-lookup DNS-pinned `safeFetch` with fail-closed validation against all IPv4, IPv6, and NAT64 private/reserved ranges (eliminating DNS rebinding), HTTPS port-443 enforcement on custom origins, raster magic-byte verification + media-path allowlist + `sandbox` CSP + `Cross-Origin-Resource-Policy: same-origin` + concurrency caps on `/api/asset`, timeouts, and bounded response/cache sizes.

### Android Mobile App (Capacitor)
- **Direct On-Device Requests (Zero Middleman)**: By default, the full BFF runs locally inside the app via native `CapacitorHttp` — credentials and session cookies travel directly over HTTPS from your phone to the official portals, never through a third-party proxy unless you explicitly configure a custom remote server.
- **Hardware-Backed Encrypted Cookies-Only Login**: When stay-signed-in is enabled, only revocable session/renewal cookies (never raw passwords) are encrypted with **AES-256-GCM** (with AAD & API 28+ unlocked-device binding) using a key stored exclusively in **Android Keystore** and saved in app-private `MODE_PRIVATE` storage with `android:allowBackup="false"`. Tapping **Disconnect & Forget** immediately wipes stored cookies, offline cache, and local rating history.
- **Hardened In-App Auto-Updater**: Release checks and APK downloads require initial HTTPS URLs strictly under `github.com/betaindo45/maiterial-net/releases/download/*.apk`, validate per-hop GitHub CDN redirects, enforce a 150 MB size cap, and verify exact **package ID**, **signing certificate SHA-256**, and strictly newer **versionCode** before handing off to Android's system Package Installer via an `updates/`-scoped `FileProvider`.
- **Minimal Permissions & Scoped Storage**: Declares only `INTERNET` and `REQUEST_INSTALL_PACKAGES` — no broad storage, camera, contacts, or location permissions. Exported B50 PNGs and Album files use Android **MediaStore** Scoped Storage with extension/MIME allowlists, basename sanitization, canonical path containment checks, and a 25 MB cap to save directly into `Downloads/MaiterialNet/`.
- **Transparency Note (Play Protect & Optional LAN HTTP)**: `REQUEST_INSTALL_PACKAGES` is used solely for optional in-app GitHub Releases updates and may trigger standard Google Play Protect prompts on sideloaded APKs. The Android WebView runs strictly on HTTPS (`androidScheme: 'https'`, `cleartext: false`, `allowMixedContent: false`), blocking all public cleartext `http://` backends while allowing explicit opt-in private LAN PC servers (`http://192.168.x.x:3001`, routed via `CapacitorHttp`) behind clear warning banners in both the Server Switcher and Connect dialogs.

### Frontend SPA, Parsers & External Catalogs
- **XSS, Link & Download Safety**: Zero DOM XSS sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`), strict CSP and `no-referrer` meta policies in `index.html`, HTTPS/host validation on all dynamic external links, origin-scoped credential/header attachment for Album photo downloads, raster-only `data:` URI enforcement (blocking `image/svg+xml`), and Zip Slip / BiDi filename sanitization across single and `.zip` exports.
- **Client Storage Hygiene**: Offline IndexedDB snapshots are automatically cleared on logout, session-expiry dismissal, and server/backend switches; remote backend URLs are validated against `service === 'maiterial-net-bff'` and prominently disclosed inside the Connect dialog whenever configured.
- **Hardened Catalogs & HTML Parsers**: Gamerch wiki links are strictly normalized to `https://gamerch.com/maimai/<digits>` with manual redirect checks and bounded per-lookup fetch budgets; lookup maps and hidden-form extractors use null-prototype objects / `Object.hasOwn()` to prevent prototype-chain collisions; disk caches under `server/.cache/` use atomic `0o600` temp-file writes with symlink, size, and schema validation.

### Build & Release Supply Chain (CI/CD)
- **Isolated 3-Job Release Pipeline**: `.github/workflows/android-build.yml` splits releases into least-privilege **`build`** (read-only, no signing secrets) → **`sign`** (no repo checkout, no npm/Gradle, ephemeral `chmod 600` keystore in `$RUNNER_TEMP`) → **`publish`** (`contents: write` on `v*` tag pushes only, no signing secrets).
- **Hardened Workflow Hygiene**: All GitHub Actions are pinned to immutable 40-character commit SHAs, checkouts use `persist-credentials: false`, and all tag/version inputs are passed via `env:` and regex-validated to prevent shell injection.

### Reporting Security Issues
If you discover a security vulnerability in Maiterial Net, please report it responsibly via [GitHub Security Advisories](https://github.com/betaindo45/maiterial-net/security/advisories) (preferred for private disclosure) or open an issue on [GitHub Issues](https://github.com/betaindo45/maiterial-net/issues) for non-sensitive hardening suggestions.

## Getting Started

### Prerequisites
- **Node.js 20+** (recommended: Node.js 22+)
- **npm 10+**

### Installation
```bash
npm install
```

### Development (Vite HMR + Express BFF)
```bash
npm run dev
```
- Frontend dev server: `http://localhost:5173`
- Local Express BFF API: `http://127.0.0.1:3001`

### Production Build & Run
```bash
npm run build
npm start
```
Open **`http://localhost:3001`** in your browser.

---

## Android App Build (Capacitor APK)

Maiterial Net includes a native **Capacitor Android** project (`android/`, package `net.maiterial.app`) with a built-in **Internal On-Device Server** powered by native Android HTTP (`CapacitorHttp`) and an isolated 3-job GitHub Actions workflow (`.github/workflows/android-build.yml`) that builds and signs a Release APK on `v*` tag pushes or manual `workflow_dispatch` runs.

- **Works Anywhere (No PC or VPS Required)**: By default on Android, Maiterial Net runs its full BFF engine internally on your phone over Wi-Fi or mobile data — including Live Mode login/cookies, Demo Sandbox, Zetaraku song catalog, Gamerch Chiho milestones, B50 PNG card export, and Cabinet Picture Album single/ZIP downloads (saved directly to `Downloads/MaiterialNet/`).
- **Optional Remote Server**: If you prefer connecting to a PC/LAN or self-hosted Maiterial Net server, open the **Server Switcher** (top-bar server pill) → enter your URL → **Test & Save**, or tap **Use Internal (On-Device)** to switch back anytime.

### Build the Release APK Locally
Requires **JDK 21** and the **Android SDK** (`ANDROID_HOME`):
```bash
npm run android:sync
cd android
./gradlew assembleRelease
```
The compiled Release APK is written to:
`android/app/build/outputs/apk/release/`

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | Port the Express server listens on. |
| `HOST` | `127.0.0.1` | Bind interface (loopback-only by default). |
| `ALLOWED_ORIGINS` | Localhost (`3001`; plus `5173`/`4173` in dev) | Optional comma-separated list of additional allowed CORS origins (Vite dev ports are disabled when `NODE_ENV=production`). |
| `TRUST_PROXY` | `0` | Set to `1` when deployed behind a trusted HTTPS reverse proxy so `req.secure`, `Secure` cookies, HSTS, and rate-limit IPs work accurately. |
| `ALLOW_LOCAL_CUSTOM_ORIGIN` | `0` | Set to `1` only if testing against a local loopback custom proxy origin. |

---

## Project Structure

```text
├── index.html                   # SPA entry HTML ("Maiterial Net")
├── public/                      # Static assets (Derakkuma logo)
├── server/
│   ├── index.ts                 # Express BFF API, security middleware & static SPA host
│   ├── segaClient.ts            # Session manager, RFC 6265 cookie jar & hardened proxy client
│   ├── servers.ts               # Server definitions, health checks & SSRF/DNS guards
│   ├── parser.ts                # Cheerio HTML parsers (profile, B50, scores, album, events, shop, circle, etc.)
│   ├── songCatalog.ts           # Zetaraku song metadata loader & disk cache
│   ├── chihoCatalog.ts          # Gamerch Chiho milestone catalog & disk cache
│   ├── demoData.ts              # Offline Demo Sandbox dataset
│   └── routesMap.ts             # Official /maimai-mobile/ route registry
└── src/
    ├── App.tsx                  # Root router, lazy section loading & session state management
    ├── components/              # AppShell, B50ImageDialog, CautionDialog, ConnectDialog, EventDetailSheet, etc.
    ├── pages/                   # Overview, Rating (B50), Songs, Records, Album, Events, Shop, Circle, Friends, Collections, Options
    ├── router/maimaiRoutes.ts   # Canonical /maimai-mobile/ pathname router
    ├── services/api.ts          # Typed BFF API client
    ├── theme/m3Theme.ts         # Material Design 3 / Material You seed palettes
    └── utils/                   # Rating calculator, B50 Canvas PNG generator, PKZIP archive builder
```
