# Maiterial Net Icon Specification

## Origin

Custom brand emblem (**Cabinet Ring & Slide**) drawn in flat Material 3 style matching `M3_SEEDS.sky` tokens from `src/theme/m3Theme.ts` (`#00639B`, `#004A76`, `#97CBFF`, `#FFFFFF`) and `Plus Jakarta Sans` rounded geometry. Zero gradients, zero drop glows, zero letters, and zero copyrighted game artwork.

## Rules

- **Canvas**: `viewBox="0 0 48 48"` (1 unit = 1 display pixel at Android `mdpi` 48px launcher size).
- **Live area**: `36 x 36` centered at `(24, 24)` (`75%` of tile; outer button ring radius `16.4` + half stroke `1.6` = `18.0`).
- **Tile**: rounded square `rx="12"` (`25%` of canvas) for web/favicon/legacy launcher; full-bleed `rx="0"` for F-Droid/Play 512px store icon; circular `r="24"` for `ic_launcher_round`.
- **Construction**: flat solid fills for tile and recessed disc (`r="12.0"`), uniform stroked paths (`fill="none"`, `stroke-linecap="round"`, `stroke-linejoin="round"`) for the 8 cabinet arcs and twin slide chevrons.
- **Weight**: `3.2` for the 8 cabinet arcs, `3.0` for the twin slide chevrons.
- **Angles (A1-A8 buttons)**: 8 equal arcs centered at `-67.5° + k * 45°` (`k = 0..7`), spanning `±13°` each (`26°` arc, `19°` gap — stays open down to `20px`).
- **Tones (flat Material 3)**:
  - Tile: `#00639B` (`M3_SEEDS.sky.light.primary`)
  - Recessed disc: `#004A76` (`M3_SEEDS.sky.dark.primaryContainer`)
  - Primary strokes (8 arcs + lead chevron): `#FFFFFF`
  - Secondary stroke (trailing chevron): `#97CBFF` (`M3_SEEDS.sky.dark.primary`)
- **Adaptive Android icon (`108dp` canvas)**:
  - Background color (`res/values/ic_launcher_background.xml`): `#00639B`
  - Foreground (`mipmap-*/ic_launcher_foreground.png`): inner artwork scaled `0.66` around `(24, 24)` to sit strictly inside Android's `66dp` safe zone.
  - Monochrome (`res/drawable/ic_launcher_monochrome.xml`): pure Android `<vector>` on `108x108` viewport (`scale = 1.485` from `48x48`, centered at `(54, 54)`), `#FFFFFFFF` strokes with `strokeAlpha="0.58"` on the trailing chevron.

## Sizes & Outputs

- **Store flavor (`store` — F-Droid & Google Play)**:
  - `public/app-icon.svg` and `public/app-icon.png` (`512x512`): Option A master vector & PNG (used in-app on `store` builds via `getBrandIconUrl()`).
  - `fastlane/metadata/android/en-US/images/icon.png`: `512x512` opaque full-bleed square PNG for F-Droid / Google Play store listings.
  - `android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/` + `drawable/ic_launcher_monochrome.xml`: Option A Android launcher & Android 13+ monochrome adaptive icons.
- **GitHub flavor (`github`) & Web**:
  - `public/derakuma.png` and `android/app/src/github/res/`: retain the Derakuma icon for Web and GitHub Release builds (`index.html`, `README.md`, `getBrandIconUrl()`).
- **Startup splash (`src/components/StartupSplash.tsx`)**:
  - Inline `48x48` Option A vector rendered at `120x120`, re-colored dynamically from active Material You theme tokens with sequential clockwise arc animation.

## Decisions

- **No letter monogram or mascot**: avoids translation/blurring issues at `20px-24px` and keeps the repository 100% free of third-party SEGA character IP for F-Droid and Google Play.
- **No gradients or SVG `<defs>` IDs**: prevents broken duplicate IDs when inlined and matches flat Material 3 surfaces.
- **Twin chevrons over curved arrow**: tested at `20px` and `48px`; a curved arrow read like a `9` at small sizes, while twin centered chevrons stay unmistakable at every size.
