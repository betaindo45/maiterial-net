<div align="center">
  <img src="public/derakuma.png" alt="Maiterial Net logo" width="96" height="96" />
  <h1>Maiterial Net</h1>
  <p>A Material You web and Android companion client for viewing scores, Best 50 rating breakdowns, cabinet photos, collections, events, and official news.</p>
  <p>
    <a href="https://github.com/betaindo45/maiterial-net/releases"><img src="https://img.shields.io/github/v/release/betaindo45/maiterial-net?style=flat-square&label=Release" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Android-Capacitor%209-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android Capacitor 9" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Node-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 20+" />
  </p>
  <p>
    <a href="#features">Features</a> |
    <a href="#quick-start">Quick Start</a> |
    <a href="#android-app">Android App</a> |
    <a href="#architecture">Architecture</a> |
    <a href="#security--safe-wrapper-protections">Security</a> |
    <a href="#known-limitations">Known Limitations</a>
  </p>
</div>

> [!WARNING]
> **Unofficial Fan Project:** Maiterial Net is an independent UI wrapper and is not affiliated with, endorsed by, or associated with SEGA or SEGA FAVE CORPORATION. Using third-party wrappers in Live Mode may violate upstream Terms of Service and carries a risk of account restriction. Use Live Mode at your own discretion, or explore every view offline in **Demo Sandbox** mode.

> [!NOTE]
> Maiterial Net is an independent, AI-assisted hobby project. Expect rough edges when upstream portal markup changes. Report issues on [GitHub Issues](https://github.com/betaindo45/maiterial-net/issues).

---

## Features

### Scores, Rating & Practice

| Area | What it does |
| --- | --- |
| **Overview Dashboard** | Shows player profile, rating plate, peak rating, version and total play counts, clear and medal milestones (SSS+, SSS, AP+, AP, FC+, FC, FDX+, FDX), recent plays, and a Latest News preview. |
| **B50 Rating & PNG Generator** | Computes Best 15 New + Best 35 Old with regional new-version headers (`CiRCLE & CiRCLE PLUS` on INTL, `CiRCLE PLUS & MAGiCAL` on JP). Renders shareable PNG cards in 3 themes (*Midnight Prism*, *Sky Daybreak*, *Arcade Neon*) with native Android clipboard copy, Share, and PNG download. |
| **What to Play Next (Recommender)** | Ranks realistic rating-up targets against your B15 and B35 floors using Zetaraku chart constants, with pool, target rank, max `%` gap, and effort-weighted sorting. |
| **What-If Rating Simulator** | Tests hypothetical scores on library charts or custom constants and lets you queue multiple plays to preview projected B50 totals and floor changes. |
| **Music Library & Plate Tracker** | Searches and filters scores by difficulty, chart type, level, genre, and medals across table and card views. Includes a **Version Plate Tracker** (極 FC, 将 SSS, 神 AP, 舞舞 FDX) showing remaining charts per version. |
| **Random Song Picker** | Filters your library by chart constant range, difficulty, version, chart type, and score status to roll 1, 3, or 4 practice tracks with per-slot re-roll. |
| **Score Export & Backup** | Exports your B50 or full library as CSV (UTF-8 BOM with spreadsheet formula escaping), Full JSON Backup, or DXRating.net `sheetId` JSON. |

### Play History, News, Events & Collections

| Area | What it does |
| --- | --- |
| **Official News** | Fetches SEGA International Notices POP posters (`maimai.sega.com`) and SEGA Japan RSS announcements (`info-maimai.sega.jp/feed/`) with an inline INTL/JP toggle, in-app reader and poster lightbox, and direct links to official Facebook and X accounts. |
| **Recent Playlog & Photo Album** | Lists the last 50 plays with judgement and timing breakdowns. Opens cabinet Memorial Photos in a lightbox with native clipboard copy, Share, single download, and multi-select UTF-8 `.zip` export. |
| **Events, Areas, Missions & Stamps** | Tracks live Event Areas, permanent Chiho progress, weekly missions, active and completed Stamp Cards, and rankings, enriched with milestone rewards and distances from the Gamerch wiki. |
| **Collections & Tour Members** | Manages Icons, Nameplates, Frames, Partners, all 5 Title rarities (Normal through Rainbow), and Tour Members across both Area and Event Area tabs, including Active Formation and Presets 1 to 3. |
| **Shop, Circle, Friends & Options** | Browses the maiMile Shop (with confirmation before exchange), Circle overview and CiRCLE FESTA standings, paginated Friends and Rivals, cabinet options, Favorite Songs, and 5 Material You color palettes in Dark or Light mode. |

---

## Quick Start

### Prerequisites

- **Node.js 20+** (22+ recommended)
- **npm 10+**

### Run Locally (Web + Local Express BFF)

```bash
npm install
npm run dev
```

- Frontend (Vite HMR): `http://localhost:5173`
- Local Express BFF API: `http://127.0.0.1:3001`

### Production Build

```bash
npm run build
npm start
```

Open `http://127.0.0.1:3001` in your browser.

---

## Android App

Maiterial Net includes a native **Capacitor Android** app (`android/`, package `net.maiterial.app`). By default, the full backend runs on-device through `CapacitorHttp` so credentials and cookies go straight from your phone to the official portals over HTTPS with no middleman server required.

- **Download a signed APK:** Grab the latest release from [GitHub Releases](https://github.com/betaindo45/maiterial-net/releases) (or update inside **Options -> Check for Updates**).
- **Optional remote backend:** Open the top-bar **Server Switcher** to point the Android app at a self-hosted HTTPS server or private LAN PC server, or switch back to **Use Internal (On-Device)** at any time.

### Build Locally (JDK 21 + Android SDK)

```bash
npm run android:sync
cd android
```

- **Release APK** (`net.maiterial.app`):
  ```bash
  ./gradlew assembleRelease
  ```
  Output: `android/app/build/outputs/apk/release/`
- **Side-by-side Dev APK** (`net.maiterial.app.debug`, installed as **Maiterial Net Dev** alongside the main app):
  ```bash
  ./gradlew assembleDebug
  ```
  Output: `android/app/build/outputs/apk/debug/`

---

## Architecture

```mermaid
flowchart LR
    UI["React + Material 3 UI<br/>(Web SPA / Android WebView)"]
    BFF["Express BFF (Web)<br/>or On-Device CapacitorHttp (Android)"]
    NET["Official NET Portals<br/>(INTL / JP + am-all.net)"]
    CAT["Public Metadata & News<br/>(Zetaraku / Gamerch / SEGA News)"]

    UI -->|"JSON API"| BFF
    BFF -->|"Serialized HTTPS + Cookie Jar"| NET
    BFF -->|"Cached HTTPS (Allowlisted)"| CAT
```

---

## Data Sources & Attribution

| Data | Source | Notes |
| --- | --- | --- |
| Song & chart metadata | [Zetaraku Arcade Songs Database](https://arcade-songs.zetaraku.dev/maimai/) | Chart constants, artists, BPM, versions, note counts, designers, region flags, and jackets. |
| Chiho & event milestones | [Gamerch Wiki](https://gamerch.com/maimai/533627) | Milestone reward lists and total distances (cached under `server/.cache/`). |
| Official news | [maimai.sega.com](https://maimai.sega.com/download/) & [info-maimai.sega.jp](https://info-maimai.sega.jp/feed/) | International Notices POP JSON and Japan RSS feed (15-minute cache). |
| Live player data | Official International / Japan NET portals | Synced on demand only while signed into Live Mode. |

---

## Security & Safe Wrapper Protections

Maiterial Net serializes upstream requests with human pacing (`350ms` minimum interval), loads tabs strictly on demand with 5-minute caching, isolates cookies per RFC 6265 rules, and binds local Express servers to `127.0.0.1` by default. Expand the sections below for full implementation details.

<details>
<summary><strong>Shared Wrapper & Session Protections</strong></summary>

- **Polite request pacing:** Serialized per-session queue (`350ms` minimum gap), on-demand tab loading, 5-minute page cache, and foreground keep-alive every 10 minutes while Live Mode is open to avoid premature upstream timeouts.
- **Scoped cookies & redirects:** RFC 6265 cookie jar matching (path boundaries, specificity ordering, expiration enforcement, `__Host-` and `__Secure-` checks), explicit SEGA host redirect allowlists on port 443 with no credentialed URLs, endpoint-scoped `formAction` prefixes, and confirmation dialogs before permanent actions like maiMile exchanges.
- **Session lifecycle:** Atomic `authEpoch` fencing on logout and server switch, immediate state clearing on disconnect, `clal` gateway auto-renewal on `lng-tgk-aime-gw.am-all.net`, and an explicit re-login prompt if renewal fails.

</details>

<details>
<summary><strong>Web / Local Server (Express BFF)</strong></summary>

- **Local-only default:** Express binds to `127.0.0.1` (`HOST` override available), disables `X-Powered-By`, and supports `TRUST_PROXY=1` behind HTTPS reverse proxies.
- **CORS, CSRF, CSP & rate limits:** Explicit origin allowlist (dev ports `:5173`/`:4173` disabled in production), `Origin` / `Sec-Fetch-Site` / `X-Requested-With` checks on `POST /api/*`, cross-site GET CSRF and state-changing path blocks on `/api/proxy/page` and `/api/asset`, CSP + `Cache-Control: no-store` + `X-Frame-Options: DENY` + HSTS over HTTPS, and per-IP sliding-window rate limiting.
- **In-memory session hygiene:** 48-hex `HttpOnly` session IDs (bearer `X-Maiterial-Session` restricted to Capacitor WebView origins), stateless anonymous demo GETs, session ID rotation on login, `AbortController` cancellation on logout or server switch, and zero disk persistence of credentials.
- **DNS-pinned outbound fetch & asset proxy:** Single-lookup DNS-pinned `safeFetch` blocking private and reserved IPv4, IPv6, and NAT64 ranges, HTTPS port-443 checks on custom origins, raster magic-byte verification, media-path allowlists, `sandbox` CSP, `Cross-Origin-Resource-Policy: same-origin`, and bounded response and cache sizes.

</details>

<details>
<summary><strong>Android Mobile App (Capacitor)</strong></summary>

- **Direct on-device traffic:** By default, `CapacitorHttp` talks directly to the official HTTPS portals with no third-party relay.
- **Android Keystore encryption:** Staying signed in persists revocable session cookies by default using **AES-256-GCM** (with AAD and API 28+ unlocked-device binding) backed by **Android Keystore** in `MODE_PRIVATE` storage with `android:allowBackup="false"`. An optional **Auto re-sign-in fallback** toggle (disabled by default) lets Android users opt into storing encrypted SEGA ID credentials in the same Keystore vault if `clal` is revoked. **Disconnect & Forget** wipes stored auth data, offline snapshots, and local rating history.
- **Verified in-app updater:** Checks GitHub Releases with `ETag` (`If-None-Match`) caching and falls back to `github.com` release pages when `api.github.com` reaches its unauthenticated IP quota. APK downloads require `https://github.com/betaindo45/maiterial-net/releases/download/*.apk`, validate redirect hops, cap size at 150 MB, and verify exact **package ID**, **signing certificate SHA-256**, and strictly newer **versionCode** before handing off via an `updates/`-scoped `FileProvider`.
- **Minimal permissions & scoped storage:** Declares only `INTERNET` and `REQUEST_INSTALL_PACKAGES`. Exports (PNG, JPEG, WebP, GIF, JSON, CSV, ZIP) use Android **MediaStore** Scoped Storage into `Downloads/MaiterialNet/` with extension/MIME allowlists, filename sanitization, and a 25 MB cap. Clipboard copy and Share write temporary images into a capped `cache/clipboard/` directory shared through `FileProvider`.
- **Play Protect & LAN HTTP note:** `REQUEST_INSTALL_PACKAGES` is used only for optional GitHub Releases updates and can trigger standard Play Protect prompts on sideloaded APKs. The WebView enforces HTTPS (`androidScheme: 'https'`, `cleartext: false`, `allowMixedContent: false`), blocking public `http://` backends while allowing explicit opt-in private LAN PC servers behind warning banners.

</details>

<details>
<summary><strong>Frontend SPA, Parsers & CI/CD Supply Chain</strong></summary>

- **SPA & download safety:** Zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval` sinks, strict CSP and `no-referrer` meta tags in `index.html`, HTTPS host validation on dynamic external links, origin-scoped Album photo credentials, raster-only `data:` URIs (blocking `image/svg+xml`), CSV formula-injection escaping, and Zip Slip / BiDi filename sanitization.
- **Hardened catalogs & parsers:** Gamerch wiki URLs are normalized to `https://gamerch.com/maimai/<digits>` with bounded fetch budgets, null-prototype lookup maps, and atomic `0o600` disk cache writes. Official news feeds parse strictly allowlisted SEGA domains into plain text paragraphs and allowlisted image URLs.
- **Isolated 3-job release pipeline:** `.github/workflows/android-build.yml` splits releases into **`build`** (read-only, no signing secrets) -> **`sign`** (no repo checkout or npm/Gradle, ephemeral `chmod 600` keystore in `$RUNNER_TEMP`) -> **`publish`** (`contents: write` on `v*` tag pushes via `gh release`). Third-party actions are pinned to 40-character commit SHAs with `persist-credentials: false` and `env:`-validated inputs.

</details>

### Reporting Security Issues

Report vulnerabilities privately through [GitHub Security Advisories](https://github.com/betaindo45/maiterial-net/security/advisories), or open a regular [GitHub Issue](https://github.com/betaindo45/maiterial-net/issues) for general hardening suggestions.

---

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | Port the Express server listens on. |
| `HOST` | `127.0.0.1` | Bind interface (loopback-only by default). |
| `ALLOWED_ORIGINS` | Localhost (`3001`, plus `5173`/`4173` in dev) | Comma-separated extra CORS origins. Vite dev ports are disabled when `NODE_ENV=production`. |
| `TRUST_PROXY` | `0` | Set to `1` behind a trusted HTTPS reverse proxy so `req.secure`, `Secure` cookies, HSTS, and rate-limit IPs resolve accurately. |
| `ALLOW_LOCAL_CUSTOM_ORIGIN` | `0` | Set to `1` only when testing against a local loopback custom proxy origin. |

<details>
<summary><strong>Project Structure</strong></summary>

```text
├── index.html                        # SPA entry HTML ("Maiterial Net")
├── public/                           # Static assets (Derakkuma logo)
├── android/                          # Capacitor Android project (net.maiterial.app)
│   └── app/src/main/java/net/maiterial/app/
│       ├── AppUpdaterPlugin.java     # Verified GitHub Releases APK downloader & installer
│       ├── FileSaverPlugin.java      # MediaStore exports + native image clipboard & Share
│       └── SecureAuthPlugin.java     # Android Keystore AES-256-GCM session vault
├── server/
│   ├── index.ts                      # Express BFF API, security middleware & static SPA host
│   ├── segaClient.ts                 # Session manager, RFC 6265 cookie jar & clal renewal
│   ├── servers.ts                    # Server definitions, health checks & DNS-pinned safeFetch
│   ├── parser.ts                     # Cheerio parsers (profile, B50, scores, album, events, collections, etc.)
│   ├── songCatalog.ts                # Zetaraku song metadata loader & regional version detector
│   ├── chihoCatalog.ts               # Gamerch Chiho milestone catalog & disk cache
│   ├── newsFeed.ts                   # Official INTL/JP news fetcher & cache
│   ├── demoData.ts                   # Offline Demo Sandbox dataset
│   └── routesMap.ts                  # Official /maimai-mobile/ route registry
└── src/
    ├── App.tsx                       # Root router, lazy section loading & keep-alive lifecycle
    ├── components/                   # AppShell, B50ImageDialog, RatingSimulatorCard, PlateTrackerPanel, RandomSongPickerPanel, EventDetailSheet, ConnectDialog, etc.
    ├── native/                       # On-device backend, CapacitorHttp wrapper, Keystore bridge, updater & news feed
    ├── pages/                        # Overview, News, Rating, Songs, Records, Album, Events, Shop, Circle, Friends, Collections, Options
    ├── router/maimaiRoutes.ts        # Canonical pathname router
    ├── services/api.ts               # Typed API client (Web BFF or on-device Capacitor)
    ├── theme/m3Theme.ts              # Material You seed palettes
    └── utils/                        # Rating math, recommender/simulator, plate tracker, B50 PNG generator, CSV/JSON/DXRating exporter, news parser, ZIP builder
```

</details>

---

## Known Limitations

| Area | Current status |
| --- | --- |
| **Friends & Account Management** | Read-only roster, favorites, rivals, and friend code view. Adding/removing friends, toggling rivals/favorites, and circle member management are not implemented yet. |
| **Circle & FESTA** | Some live Circle pages remain untested across all states and may show partial data depending on circle membership or season status. |
| **Plate Tracker scope** | Progress counts charts present in your loaded NET score library. Unplayed charts do not appear in NET until played once on a cabinet. |
