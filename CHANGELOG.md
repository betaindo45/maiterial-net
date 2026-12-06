# Changelog

All notable changes to **Maiterial Net** are documented here.
When pushing a new version tag (e.g. `v1.3.0`), GitHub Actions will automatically use the matching section below as the Release Notes — or fall back to generating a bullet list of commits since the previous tag if no section is added.

## v1.3.0

### Highlights
- **GitHub Repository Links**: Added direct links to `betaindo45/maiterial-net` in the Mobile Drawer, Desktop Sidebar, and Options App Info card.
- **Mobile Pull-to-Refresh**: Swipe down from the top of any page to sync fresh Live Mode data.
- **Songs Tab Performance**: Added pre-indexed search, deferred filtering, memoized rows/cards, and progressive infinite scroll (60 charts per batch) for smooth scrolling on Android.
- **Offline Last-Synced Cache**: Automatically caches your latest Live Profile, B50 Rating, Songs, Records, Friends, and Events in IndexedDB and displays them with an Offline Cache banner + Retry Sync button when offline or during maintenance.
- **Score & B50 Progress History**: Automatically records local rating snapshots & new B50 personal bests, shown as an interactive SVG trend chart and recent PB gains list in the B50 Rating tab + delta chip on Overview.
- **Friend Code Fix & Enhanced Friends Page**: Fixed Live Mode friend code extraction across INTL & JP portals, added formatted Friend Code Copy/Share, search, sorting, and Favorites/Rivals/VS filter chips.
- **Auto-Updater & Release Notes**: Fixed updater & CI version parsing for dotted `v.X.Y.Z` tags and added automated GitHub Release changelog generation.
