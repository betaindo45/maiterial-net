# Maiterial Net

A modern, responsive **Material Design 3 (Material You)** web wrapper and analytics dashboard for your arcade rhythm game NET portal — built with React 19, MUI 6, Vite 6, and a hardened local Express + TypeScript BFF proxy.

> **Unofficial Fan Project Notice**  
> **Maiterial Net** is an independent, unofficial UI wrapper and is **not affiliated with, endorsed by, or associated with SEGA / SEGA FAVE CORPORATION**. Using third-party wrappers in Live Mode may violate upstream Terms of Service and carries a risk of account restriction or suspension. Use Live Mode at your own discretion — or explore every view safely offline in **Demo Sandbox** mode.

---

## Features

- **Overview Dashboard (`/maimai-mobile/home/`)**: Player profile summary, rating tier plate, peak rating, current-version vs. all-version play counts, clear & medal milestones (SSS+, SSS, AP+, AP, FC+, FC, FDX+, FDX), and recent plays.
- **Best 50 (B50) Rating Analyzer & PNG Image Generator (`/maimai-mobile/home/ratingTargetMusic/`)**:
  - Exact **Best 15 New** + **Best 35 Old** breakdown (50 active rating charts) plus smart rating-up target recommendations.
  - Export B50 as JSON or generate a high-resolution **`1640×1742px` shareable PNG showcase card** with 3 visual styles (*Midnight Prism*, *Sky Daybreak*, *Arcade Neon*), proxied song jackets, **Copy Image**, and **Download PNG**.
- **Music Library & Scores (`/maimai-mobile/record/musicGenre/`)**: Instant client-side search, difficulty/chart-type/level/genre/medal filtering, compact table and visual card views, and detailed chart inspection sheets.
- **Recent Playlog (`/maimai-mobile/record/`)**: Last 50 plays with chart levels, achievement %, DX stars, and full judgement/timing breakdowns.
- **Cabinet Picture Album (`/maimai-mobile/playerData/photo/`)**: View arcade cabinet Memorial Photos in a full-resolution lightbox, download individual photos with clean date/song/difficulty filenames, or multi-select and export as a single UTF-8 **`.zip` archive**.
- **Events, Chiho Maps, Weekly Missions, Stamp Cards & Rankings (`/maimai-mobile/map/`)**: Live area progress and milestone tracking enriched with release-version lookup and reward details from the Gamerch wiki.
- **maiMile Shop (`/maimai-mobile/shop/`)**: Browse Tickets, Tour Members, Nameplates, Frames, Presents, and Partners with confirmation dialogs before permanent exchanges.
- **Circle & CiRCLE FESTA (`/maimai-mobile/circle/`)**: Overview, member roster, point ranking, and live FESTA standings (Top 3 + Around Your Circle divider) & season history.
- **Friends & Rivals (`/maimai-mobile/friend/`)**: Auto-paginated full friends roster, favorites, rivals, and friend code view.
- **Collections (`/maimai-mobile/collection/`)**: Icons, Nameplates, Frames, Titles, Tour Members, and Partners with live equip support.
- **Cabinet Options & Favorite Songs (`/maimai-mobile/home/userOption/`)**: Manage all 39 cabinet game options, Favorite Songs, player name, friend registration skip setting, startup caution toggle, and route proxy inspector.
- **Mobile-First Material You UI**: Dynamic seed palettes (*Prism Sky*, *Master Violet*, *Coral*, *Emerald*, *Amber*), Dark/Light mode, responsive phone layout (iPhone SE / iPhone 16+), and a top-bar Search popup button on compact screens.

---

## Data Sources & Attribution

- **Song & Chart Metadata**: Obtained from the [**Zetaraku Arcade Songs Database**](https://arcade-songs.zetaraku.dev/maimai/) (`dp4p6x0xfi5o9.cloudfront.net/maimai/data.json`), providing internal chart constants, artists, BPM, release versions, note counts, note designers, region flags, and cover jackets.
- **Chiho & Event Milestone Database**: Enriched from the [**Gamerch Wiki**](https://gamerch.com/maimai/533627) (cached locally under `server/.cache/`).
- **Live Player Data**: Synced on demand exclusively when signed in via your local BFF session to the official International (`maimaidx-eng.com`) or Japan (`maimaidx.jp`) NET mobile portal.

---

## Security & Safe Wrapper Protections

- **Local-only by default**: Express binds to `127.0.0.1` (`HOST` env override available) with `X-Powered-By` disabled.
- **Strict CORS, CSRF & Framing Protection**: Explicit local origin allowlist, `Origin` / `Sec-Fetch-Site` / `X-Requested-With` checks on all `POST /api/*` routes, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, and confirmation dialogs for irreversible actions.
- **Session & Credential Hygiene**: Server-issued 48-hex `HttpOnly` session IDs, session rotation on login/cookie sync, atomic `authEpoch` + `AbortController` logout fencing, in-memory-only credentials (never written to disk), and SPA state/dialog credential clearing on logout or close.
- **Hardened Outbound Proxy**: HTTPS-only non-loopback custom origins with DNS private-IP blocking, RFC 6265 cookie jar scoping, manual redirect allowlist validation, raster-image MIME allowlist + `sandbox` CSP on `/api/asset`, timeouts, and response size caps.
- **Polite Wrapper Behavior**: Serialized per-session request queue with human pacing, on-demand tab loading, and 5-minute local page caching (no background scraping).

---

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

Maiterial Net includes a native **Capacitor Android** project (`android/`, package `net.maiterial.app`) plus a GitHub Actions workflow (`.github/workflows/android-build.yml`) that automatically builds `app-debug.apk` on every push to `main`.

### Build the APK Locally
Requires **JDK 21** and the **Android SDK** (`ANDROID_HOME`):
```bash
npm run android:sync
cd android
./gradlew assembleDebug
```
The compiled APK is written to:
`android/app/build/outputs/apk/debug/app-debug.apk`

### Connecting the Android App to Your Maiterial Net Server
1. Start Maiterial Net on your PC, NAS, or VPS reachable from your phone (for same-Wi-Fi LAN access, bind to `0.0.0.0`):
   ```bash
   HOST=0.0.0.0 npm start
   ```
2. Open **Maiterial Net** on Android → tap **Configure Server URL** (or the top-bar server pill) → enter your server URL (e.g. `http://192.168.1.50:3001` or `https://your-server.example.com`) → **Test & Save**.

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | Port the Express server listens on. |
| `HOST` | `127.0.0.1` | Bind interface (loopback-only by default). |
| `ALLOWED_ORIGINS` | Localhost ports `3001`/`5173`/`4173` | Optional comma-separated list of additional allowed CORS origins. |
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
