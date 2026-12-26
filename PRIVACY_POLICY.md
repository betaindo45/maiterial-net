# Privacy Policy for Maiterial Net

Effective date: December 26, 2026

Maiterial Net is an open-source, unofficial Material You companion client for viewing your maimai DX NET player data. Maiterial Net is not affiliated with or endorsed by SEGA.

## Data We Collect

Maiterial Net does **not** operate a developer-owned analytics, tracking, or account backend, and does **not** collect, sell, or share your personal data with third parties.

## Network Requests

When you use Live Mode or optional lookup features, the app connects directly from your device to:

- **Official SEGA NET portals** (`maimaidx-eng.com`, `maimaidx.jp`, `lng-tgk-aime-gw.am-all.net`, `my-aime.net`) to sign in and fetch your own player records, rating, songs, events, friends, album photos, and options.
- **Public community song metadata** (`dp4p6x0xfi5o9.cloudfront.net`) to display chart constants, BPM, note counts, and note designers.
- **Official game news feeds** (`maimai.sega.jp` and the public repository news feed on GitHub) when viewing the News tab.

In **Demo Sandbox Mode**, the app works offline with built-in sample data and sends no account credentials.

## Local Storage & Security

- Optional saved credentials and session cookies on Android are encrypted on-device with AES-256-GCM using a hardware-backed key stored in the Android Keystore (`android:allowBackup="false"` prevents cloud backup of session data).
- Cached snapshots, chart notes, grind list pins, timing caches, and preferences are stored locally on your device only.
- You can disconnect and wipe all stored session data at any time from the account menu inside the app or by clearing app storage in Android Settings.

## Permissions

- `INTERNET`: required to fetch your maimai DX NET data and public chart metadata.
- Store builds (F-Droid / Google Play) do not request `REQUEST_INSTALL_PACKAGES` or any storage, location, camera, or contacts permissions.

## Contact

For questions or privacy requests, open an issue at:
https://github.com/betaindo45/maiterial-net/issues
