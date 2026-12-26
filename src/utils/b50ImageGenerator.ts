import { fetchOnDeviceDataUrl, getBackendBaseUrl, isUsingOnDeviceBackend, resolveApiUrl } from '../services/api';
import { getBrandIconUrl } from '../native/appUpdater';
import type { ClearRank, Difficulty, FcStatus, FsStatus, PlayerProfile, RatingBreakdown, SongScore } from '../types/maimai';
import { DIFFICULTY_META, getRatingTier } from './rating';

export type B50ThemeId = 'midnight' | 'daybreak' | 'neon';

export interface B50RenderOptions {
  theme: B50ThemeId;
  onProgress?: (loaded: number, total: number) => void;
}

export interface B50RenderResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  jacketsLoaded: number;
  jacketsTotal: number;
}

interface B50Palette {
  bgStops: [string, string, string];
  orbA: string;
  orbB: string;
  headerBg: string;
  headerBorder: string;
  cardBg: string;
  cardBorder: string;
  cardEmptyBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  pillBg: string;
  pillBorder: string;
  accentNew: string;
  accentOld: string;
  divider: string;
  shadowColor: string;
  isDark: boolean;
}

const PALETTES: Record<B50ThemeId, B50Palette> = {
  midnight: {
    bgStops: ['#090E1A', '#0F172A', '#131C31'],
    orbA: 'rgba(56, 189, 248, 0.16)',
    orbB: 'rgba(168, 85, 247, 0.16)',
    headerBg: 'rgba(17, 25, 45, 0.88)',
    headerBorder: 'rgba(148, 163, 184, 0.22)',
    cardBg: 'rgba(20, 30, 52, 0.94)',
    cardBorder: 'rgba(148, 163, 184, 0.18)',
    cardEmptyBg: 'rgba(15, 23, 42, 0.5)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    pillBg: 'rgba(30, 41, 59, 0.9)',
    pillBorder: 'rgba(148, 163, 184, 0.25)',
    accentNew: '#38BDF8',
    accentOld: '#C084FC',
    divider: 'rgba(148, 163, 184, 0.16)',
    shadowColor: 'rgba(2, 6, 23, 0.45)',
    isDark: true,
  },
  daybreak: {
    bgStops: ['#EEF4FC', '#F8FAFF', '#EAF2FD'],
    orbA: 'rgba(14, 165, 233, 0.16)',
    orbB: 'rgba(236, 72, 153, 0.12)',
    headerBg: 'rgba(255, 255, 255, 0.94)',
    headerBorder: 'rgba(148, 163, 184, 0.34)',
    cardBg: 'rgba(255, 255, 255, 0.96)',
    cardBorder: 'rgba(148, 163, 184, 0.28)',
    cardEmptyBg: 'rgba(226, 232, 240, 0.45)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    pillBg: 'rgba(241, 245, 249, 0.95)',
    pillBorder: 'rgba(148, 163, 184, 0.35)',
    accentNew: '#0284C7',
    accentOld: '#9333EA',
    divider: 'rgba(148, 163, 184, 0.24)',
    shadowColor: 'rgba(15, 23, 42, 0.08)',
    isDark: false,
  },
  neon: {
    bgStops: ['#080614', '#130A26', '#0A1328'],
    orbA: 'rgba(236, 72, 153, 0.22)',
    orbB: 'rgba(34, 211, 238, 0.2)',
    headerBg: 'rgba(22, 14, 44, 0.9)',
    headerBorder: 'rgba(232, 121, 249, 0.32)',
    cardBg: 'rgba(21, 16, 42, 0.92)',
    cardBorder: 'rgba(192, 132, 252, 0.24)',
    cardEmptyBg: 'rgba(17, 12, 34, 0.5)',
    textPrimary: '#FAF5FF',
    textSecondary: '#E9D5FF',
    textMuted: '#A78BFA',
    pillBg: 'rgba(37, 23, 68, 0.9)',
    pillBorder: 'rgba(192, 132, 252, 0.32)',
    accentNew: '#22D3EE',
    accentOld: '#F472B6',
    divider: 'rgba(192, 132, 252, 0.22)',
    shadowColor: 'rgba(4, 2, 14, 0.55)',
    isDark: true,
  },
};

export const CARD_FONT_SANS =
  '"Plus Jakarta Sans", "M PLUS Rounded 1c", "Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", sans-serif';
export const CARD_FONT_NUM = '"Outfit", "M PLUS Rounded 1c", "Noto Sans JP", sans-serif';

const FONT_SANS = CARD_FONT_SANS;
const FONT_MONO = CARD_FONT_NUM;

export async function preloadCanvasCardFonts(sampleText: string): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const text = sampleText || '0123456789%ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  await Promise.allSettled([
    document.fonts.ready,
    document.fonts.load('700 16px "Plus Jakarta Sans"', text),
    document.fonts.load('800 20px "Plus Jakarta Sans"', text),
    document.fonts.load('700 16px "Outfit"', '0123456789.,%+RTMAS'),
    document.fonts.load('800 20px "Outfit"', '0123456789.,%+RTMAS'),
    document.fonts.load('900 42px "Outfit"', '0123456789,'),
    document.fonts.load('800 16px "M PLUS Rounded 1c"', text),
  ]);
}

const VERSION_TIMELINE: readonly string[] = [
  'maimai',
  'maimai PLUS',
  'GReeeeN',
  'GReeeeN PLUS',
  'ORANGE',
  'ORANGE PLUS',
  'PiNK',
  'PiNK PLUS',
  'MURASAKi',
  'MURASAKi PLUS',
  'MiLK',
  'MiLK PLUS',
  'FiNALE',
  'でらっくす',
  'でらっくす PLUS',
  'Splash',
  'Splash PLUS',
  'UNiVERSE',
  'UNiVERSE PLUS',
  'FESTiVAL',
  'FESTiVAL PLUS',
  'BUDDiES',
  'BUDDiES PLUS',
  'PRiSM',
  'PRiSM PLUS',
  'CiRCLE',
  'CiRCLE PLUS',
  'MAGiCAL',
];

function resolveNewVersionPairLabel(rating: RatingBreakdown): string {
  // Prefer the region-aware active version pair computed from the server's region (INTL vs JP) + Zetaraku catalog
  if (rating.newVersionLabel && rating.newVersionLabel.trim()) {
    return rating.newVersionLabel.trim();
  }

  const newSongs = rating.newSongs;
  const norm = (v: string) => v.replace(/^maimai\s*(?:でらっくす|dx)?\s*/i, '').trim().toLowerCase();
  const timelineIndex = new Map<string, number>();
  VERSION_TIMELINE.forEach((v, idx) => timelineIndex.set(norm(v), idx));

  const countsByIdx = new Map<number, number>();
  const distinctRaw: string[] = [];
  for (const s of newSongs) {
    if (!s.version) continue;
    const cleaned = s.version.replace(/^maimai\s*(?:でらっくす|dx)?\s*/i, '').trim();
    if (cleaned && !distinctRaw.includes(cleaned)) distinctRaw.push(cleaned);
    const hit = timelineIndex.get(norm(s.version));
    if (hit !== undefined) {
      countsByIdx.set(hit, (countsByIdx.get(hit) || 0) + 1);
    }
  }

  // Outlier-resistant fallback: ignore a single simultaneous-release song if earlier versions have >= 2 songs
  const sortedIndices = Array.from(countsByIdx.keys()).sort((a, b) => b - a);
  let chosenIdx = -1;
  if (sortedIndices.length > 0) {
    const topIdx = sortedIndices[0];
    const hasMultiEarlier = sortedIndices.slice(1).some((idx) => (countsByIdx.get(idx) || 0) >= 2);
    chosenIdx =
      (countsByIdx.get(topIdx) || 0) === 1 && hasMultiEarlier && sortedIndices.length > 1
        ? sortedIndices[1]
        : topIdx;
  }

  if (chosenIdx >= 1) {
    return `${VERSION_TIMELINE[chosenIdx - 1]} & ${VERSION_TIMELINE[chosenIdx]}`;
  }
  if (chosenIdx === 0) {
    return VERSION_TIMELINE[0];
  }
  if (distinctRaw.length >= 2) {
    return `${distinctRaw[0]} & ${distinctRaw[1]}`;
  }
  if (distinctRaw.length === 1) {
    return distinctRaw[0];
  }
  return 'CiRCLE & CiRCLE PLUS';
}

/**
 * Route external jacket/icon URLs through our same-origin `/api/asset` proxy
 * (or on-device native HTTP bridge on Android) so HTML5 Canvas remains completely untainted for PNG export.
 */
const SAFE_RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|webp|gif|avif);base64,/i;

export function toCanvasSafeImageUrl(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('data:')) {
    return SAFE_RASTER_DATA_URI_RE.test(trimmed) ? trimmed : null;
  }
  if (trimmed.startsWith('/api/')) return resolveApiUrl(trimmed);
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const allowedOrigin = getBackendBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
      if (parsed.pathname === '/api/asset' && parsed.origin === allowedOrigin) {
        return trimmed;
      }
      if (parsed.protocol === 'https:') {
        if (isUsingOnDeviceBackend()) {
          return trimmed;
        }
        return resolveApiUrl(`/api/asset?url=${encodeURIComponent(trimmed)}`);
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function loadImage(src: string, timeoutMs = 8000): Promise<HTMLImageElement | null> {
  let effectiveSrc = src;
  if (isUsingOnDeviceBackend() && src.startsWith('https://')) {
    const dataUrl = await fetchOnDeviceDataUrl(src);
    if (!dataUrl) return null;
    effectiveSrc = dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (!effectiveSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = effectiveSrc;
  });
}

export async function preloadImages(
  urls: string[],
  concurrency = 10,
  onProgress?: (loaded: number, total: number) => void
): Promise<Map<string, HTMLImageElement>> {
  const unique = Array.from(new Set(urls.filter(Boolean)));
  const results = new Map<string, HTMLImageElement>();
  let completed = 0;
  onProgress?.(0, unique.length);

  let cursor = 0;
  const worker = async () => {
    while (cursor < unique.length) {
      const idx = cursor++;
      const url = unique[idx];
      const img = await loadImage(url);
      if (img) results.set(url, img);
      completed++;
      onProgress?.(completed, unique.length);
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, unique.length)) }, () =>
    worker()
  );
  await Promise.all(workers);
  return results;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string | CanvasGradient,
  lineWidth = 1
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo) + ellipsis : ellipsis;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgAspect > boxAspect) {
    sw = img.naturalHeight * boxAspect;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxAspect;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

function makeRatingPlateGradient(
  ctx: CanvasRenderingContext2D,
  rating: number,
  x: number,
  y: number,
  w: number,
  h: number
): CanvasGradient {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  if (rating >= 15000) {
    g.addColorStop(0, '#FF5F6D');
    g.addColorStop(0.24, '#FFC371');
    g.addColorStop(0.5, '#6EE7B7');
    g.addColorStop(0.76, '#38BDF8');
    g.addColorStop(1, '#C084FC');
  } else if (rating >= 14500) {
    g.addColorStop(0, '#F8FAFC');
    g.addColorStop(0.45, '#CBD5E1');
    g.addColorStop(1, '#FEF08A');
  } else if (rating >= 14000) {
    g.addColorStop(0, '#FACC15');
    g.addColorStop(0.55, '#F59E0B');
    g.addColorStop(1, '#FEF08A');
  } else if (rating >= 13000) {
    g.addColorStop(0, '#94A3B8');
    g.addColorStop(0.5, '#E2E8F0');
    g.addColorStop(1, '#CBD5E1');
  } else if (rating >= 12000) {
    g.addColorStop(0, '#C2410C');
    g.addColorStop(0.5, '#EA580C');
    g.addColorStop(1, '#FDBA74');
  } else if (rating >= 10000) {
    g.addColorStop(0, '#7E22CE');
    g.addColorStop(1, '#A855F7');
  } else if (rating >= 7000) {
    g.addColorStop(0, '#DC2626');
    g.addColorStop(1, '#F43F5E');
  } else {
    g.addColorStop(0, '#0284C7');
    g.addColorStop(1, '#38BDF8');
  }
  return g;
}

function getRankCanvasColors(
  ctx: CanvasRenderingContext2D,
  rank: ClearRank,
  x: number,
  y: number,
  w: number
): { bg: string | CanvasGradient; fg: string } {
  if (rank === 'SSS+') {
    const g = ctx.createLinearGradient(x, y, x + w, y + 20);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(0.5, '#EC4899');
    g.addColorStop(1, '#6366F1');
    return { bg: g, fg: '#FFFFFF' };
  }
  if (rank === 'SSS') {
    const g = ctx.createLinearGradient(x, y, x + w, y + 20);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(1, '#F97316');
    return { bg: g, fg: '#FFFFFF' };
  }
  if (rank === 'SS+' || rank === 'SS') return { bg: '#EAB308', fg: '#1F1300' };
  if (rank === 'S+' || rank === 'S') return { bg: '#F97316', fg: '#FFFFFF' };
  if (rank === 'AAA' || rank === 'AA' || rank === 'A') return { bg: '#EF4444', fg: '#FFFFFF' };
  return { bg: '#64748B', fg: '#FFFFFF' };
}

function getFcColors(fc: FcStatus): { bg: string; fg: string } | null {
  if (!fc) return null;
  if (fc === 'AP+' || fc === 'AP') return { bg: '#F59E0B', fg: '#FFFFFF' };
  return { bg: '#16A34A', fg: '#FFFFFF' };
}

function getFsColors(fs: FsStatus): { bg: string; fg: string } | null {
  if (!fs) return null;
  if (fs === 'FDX+' || fs === 'FDX') return { bg: '#EA580C', fg: '#FFFFFF' };
  if (fs === 'SYNC') return { bg: '#0D9488', fg: '#FFFFFF' };
  return { bg: '#0284C7', fg: '#FFFFFF' };
}

function drawBadgePill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string | CanvasGradient,
  fg: string,
  fontSize = 10.5,
  padX = 6,
  height = 18
): number {
  ctx.save();
  ctx.font = `800 ${fontSize}px ${FONT_MONO}`;
  const textW = ctx.measureText(text).width;
  const w = Math.ceil(textW + padX * 2);
  fillRoundRect(ctx, x, y, w, height, height / 2, bg);
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2, y + height / 2 + 0.5);
  ctx.restore();
  return w;
}

function drawFallbackJacket(
  ctx: CanvasRenderingContext2D,
  title: string,
  difficulty: Difficulty,
  x: number,
  y: number,
  size: number
) {
  const diffColor = DIFFICULTY_META[difficulty]?.color || '#9333EA';
  const g = ctx.createLinearGradient(x, y, x + size, y + size);
  g.addColorStop(0, diffColor);
  g.addColorStop(1, '#1E1B4B');
  fillRoundRect(ctx, x, y, size, size, 10, g);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `800 ${Math.round(size * 0.34)}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mono = (title || 'DX').trim().slice(0, 2).toUpperCase();
  ctx.fillText(mono, x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

function drawSongCard(
  ctx: CanvasRenderingContext2D,
  song: SongScore | null,
  rankIndex: number,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: B50Palette,
  imageMap: Map<string, HTMLImageElement>
) {
  if (!song) {
    fillRoundRect(ctx, x, y, w, h, 14, palette.cardEmptyBg);
    strokeRoundRect(ctx, x, y, w, h, 14, palette.cardBorder, 1);
    ctx.save();
    ctx.fillStyle = palette.textMuted;
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${rankIndex + 1} • EMPTY SLOT`, x + w / 2, y + h / 2);
    ctx.restore();
    return;
  }

  const diffMeta = DIFFICULTY_META[song.difficulty] || DIFFICULTY_META.Master;

  // Card surface + subtle shadow
  ctx.save();
  ctx.shadowColor = palette.shadowColor;
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  fillRoundRect(ctx, x, y, w, h, 14, palette.cardBg);
  ctx.restore();

  strokeRoundRect(ctx, x, y, w, h, 14, palette.cardBorder, 1);

  // Left difficulty accent stripe
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.clip();
  ctx.fillStyle = diffMeta.color;
  ctx.fillRect(x, y, 5, h);
  ctx.restore();

  // Jacket artwork
  const jacketSize = 94;
  const jx = x + 13;
  const jy = y + (h - jacketSize) / 2;
  const safeJacket = toCanvasSafeImageUrl(song.jacketUrl);
  const jacketImg = safeJacket ? imageMap.get(safeJacket) : undefined;
  if (jacketImg) {
    drawCoverImage(ctx, jacketImg, jx, jy, jacketSize, jacketSize, 10);
    strokeRoundRect(ctx, jx, jy, jacketSize, jacketSize, 10, 'rgba(255,255,255,0.18)', 1);
  } else {
    drawFallbackJacket(ctx, song.title, song.difficulty, jx, jy, jacketSize);
  }

  // Top-left rank pill on jacket
  drawBadgePill(
    ctx,
    jx + 4,
    jy + 4,
    `#${rankIndex + 1}`,
    'rgba(15, 23, 42, 0.82)',
    '#FFFFFF',
    10,
    5.5,
    17
  );

  // Bottom-left DX / STD pill on jacket
  const chartBg =
    song.chartType === 'DX' ? '#0284C7' : song.chartType === 'UTAGE' ? '#EC4899' : '#EA580C';
  drawBadgePill(ctx, jx + 4, jy + jacketSize - 21, song.chartType, chartBg, '#FFFFFF', 9.5, 5.5, 17);

  // Right content area
  const cx = jx + jacketSize + 11;
  const cw = x + w - cx - 12;

  // Row 1: Song Title
  ctx.save();
  ctx.font = `800 14.5px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, song.title, cw), cx, y + 12);
  ctx.restore();

  // Row 2: Single combined Difficulty + Constant pill (avoids repeating level) + Rating pill
  const row2Y = y + 34;
  const levelLabel =
    song.chartType === 'UTAGE'
      ? song.level
      : song.levelValue > 0
        ? song.levelValue.toFixed(1)
        : song.level;
  drawBadgePill(
    ctx,
    cx,
    row2Y,
    `${diffMeta.short} ${levelLabel}`,
    diffMeta.color,
    '#FFFFFF',
    10.5,
    7,
    19
  );

  // Rating pill right-aligned
  const rtText = `${song.rating} RT`;
  ctx.save();
  ctx.font = `800 11px ${FONT_MONO}`;
  const rtW = Math.ceil(ctx.measureText(rtText).width + 12);
  ctx.restore();
  drawBadgePill(
    ctx,
    cx + cw - rtW,
    row2Y,
    rtText,
    palette.isDark ? 'rgba(56, 189, 248, 0.2)' : 'rgba(2, 132, 199, 0.14)',
    palette.isDark ? '#7DD3FC' : '#0369A1',
    10.5,
    6,
    18
  );

  // Row 3: Achievement % + Rank badge
  const row3Y = y + 61;
  ctx.save();
  ctx.font = `800 19px ${FONT_MONO}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const achText = `${song.achievement.toFixed(4)}%`;
  ctx.fillText(achText, cx, row3Y);
  ctx.restore();

  ctx.save();
  ctx.font = `800 10.5px ${FONT_MONO}`;
  const rankW = Math.ceil(ctx.measureText(song.rank).width + 12);
  ctx.restore();
  const rankColors = getRankCanvasColors(ctx, song.rank, cx + cw - rankW, row3Y + 2, rankW);
  drawBadgePill(ctx, cx + cw - rankW, row3Y + 2, song.rank, rankColors.bg, rankColors.fg, 10.5, 6, 19);

  // Row 4: FC / FS badges + DX Stars
  const row4Y = y + 90;
  let bx = cx;
  const fcStyle = getFcColors(song.fc);
  if (fcStyle && song.fc) {
    const bw = drawBadgePill(ctx, bx, row4Y, song.fc, fcStyle.bg, fcStyle.fg, 9.5, 5.5, 17);
    bx += bw + 5;
  }
  const fsStyle = getFsColors(song.fs);
  if (fsStyle && song.fs) {
    const bw = drawBadgePill(ctx, bx, row4Y, song.fs, fsStyle.bg, fsStyle.fg, 9.5, 5.5, 17);
    bx += bw + 5;
  }

  // DX Stars right-aligned on row 4
  if (song.dxStars > 0) {
    const starColor =
      song.dxStars >= 5 ? '#FACC15' : song.dxStars >= 3 ? '#FB923C' : '#4ADE80';
    ctx.save();
    ctx.font = `800 12px ${FONT_SANS}`;
    ctx.fillStyle = starColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText('✦'.repeat(Math.min(5, song.dxStars)), cx + cw, row4Y + 9);
    ctx.restore();
  }
}

function drawSectionHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  tag: string,
  title: string,
  statsText: string,
  accent: string,
  palette: B50Palette
) {
  const pillW = drawBadgePill(ctx, x, y + 3, tag, accent, '#08101E', 12, 11, 26);

  ctx.save();
  ctx.font = `800 20px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + pillW + 12, y + 16);

  ctx.font = `700 13.5px ${FONT_MONO}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.textAlign = 'right';
  ctx.fillText(statsText, x + w, y + 16);
  ctx.restore();

  // Accent underline
  const lineGrad = ctx.createLinearGradient(x, y + 38, x + w, y + 38);
  lineGrad.addColorStop(0, accent);
  lineGrad.addColorStop(0.35, palette.divider);
  lineGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(x, y + 38, w, 2);
}

export async function generateB50Image(
  profile: PlayerProfile,
  rating: RatingBreakdown,
  options: B50RenderOptions
): Promise<B50RenderResult> {
  const palette = PALETTES[options.theme] || PALETTES.midnight;

  const newSongs = rating.newSongs.slice(0, 15);
  const oldSongs = rating.oldSongs.slice(0, 35);

  // Ensure bundled Latin + Japanese subset fonts are decoded before canvas fillText
  const fontSampleText = [
    profile.name,
    profile.title,
    profile.courseRank,
    profile.classRank,
    ...newSongs.map((s) => s.title),
    ...oldSongs.map((s) => s.title),
  ]
    .filter(Boolean)
    .join('');
  await preloadCanvasCardFonts(fontSampleText);

  // Collect all images to preload through canvas-safe URLs
  const brandIconUrl = getBrandIconUrl();
  const urlsToLoad: string[] = [brandIconUrl];
  const avatarSafe = toCanvasSafeImageUrl(profile.iconUrl);
  if (avatarSafe) urlsToLoad.push(avatarSafe);

  const jacketSafeUrls: string[] = [];
  for (const s of [...newSongs, ...oldSongs]) {
    const safe = toCanvasSafeImageUrl(s.jacketUrl);
    if (safe) {
      urlsToLoad.push(safe);
      jacketSafeUrls.push(safe);
    }
  }

  const imageMap = await preloadImages(urlsToLoad, 10, options.onProgress);

  // Layout geometry
  const W = 1640;
  const padX = 36;
  const contentW = W - padX * 2;
  const cols = 5;
  const gapX = 14;
  const gapY = 14;
  const cardW = (contentW - gapX * (cols - 1)) / cols;
  const cardH = 118;

  const newRows = Math.max(1, Math.ceil(Math.max(newSongs.length, 15) / cols));
  const oldRows = Math.max(1, Math.ceil(Math.max(oldSongs.length, 35) / cols));

  const headerY = 32;
  const headerH = 178;

  const newHeaderY = headerY + headerH + 28;
  const newGridY = newHeaderY + 50;
  const newGridH = newRows * cardH + (newRows - 1) * gapY;

  const oldHeaderY = newGridY + newGridH + 30;
  const oldGridY = oldHeaderY + 50;
  const oldGridH = oldRows * cardH + (oldRows - 1) * gapY;

  const footerY = oldGridY + oldGridH + 24;
  const H = footerY + 58;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available in this browser.');
  }

  // 1. Background gradient + ambient glow orbs
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, palette.bgStops[0]);
  bgGrad.addColorStop(0.5, palette.bgStops[1]);
  bgGrad.addColorStop(1, palette.bgStops[2]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const orb1 = ctx.createRadialGradient(260, 120, 20, 260, 120, 520);
  orb1.addColorStop(0, palette.orbA);
  orb1.addColorStop(1, 'transparent');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, 680);

  const orb2 = ctx.createRadialGradient(W - 220, 180, 20, W - 220, 180, 560);
  orb2.addColorStop(0, palette.orbB);
  orb2.addColorStop(1, 'transparent');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, W, 760);

  // 2. Player Header Card
  ctx.save();
  ctx.shadowColor = palette.shadowColor;
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, padX, headerY, contentW, headerH, 24, palette.headerBg);
  ctx.restore();
  strokeRoundRect(ctx, padX, headerY, contentW, headerH, 24, palette.headerBorder, 1.5);

  // Avatar (116x116)
  const avSize = 116;
  const avX = padX + 28;
  const avY = headerY + (headerH - avSize) / 2;
  const avatarImg = (avatarSafe && imageMap.get(avatarSafe)) || imageMap.get(brandIconUrl);
  if (avatarImg) {
    drawCoverImage(ctx, avatarImg, avX, avY, avSize, avSize, 20);
    strokeRoundRect(ctx, avX, avY, avSize, avSize, 20, palette.accentNew, 2.5);
  } else {
    drawFallbackJacket(ctx, profile.name, 'Master', avX, avY, avSize);
  }

  // Player Info Column (vertically balanced inside header; date moved to footer right)
  const infoX = avX + avSize + 24;
  const dateStr = new Date().toISOString().slice(0, 10);

  // Player Name
  ctx.save();
  ctx.font = `800 40px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.textBaseline = 'top';
  ctx.fillText(truncateText(ctx, profile.name || 'PLAYER', 520), infoX, headerY + 46);
  ctx.restore();

  // Player Title + Course/Class pills
  let pillCursorX = infoX;
  const pillRowY = headerY + 104;
  if (profile.title) {
    const titleText = truncateText(ctx, profile.title, 340);
    ctx.save();
    ctx.font = `700 12.5px ${FONT_SANS}`;
    const tw = Math.ceil(ctx.measureText(titleText).width + 22);
    fillRoundRect(ctx, pillCursorX, pillRowY, tw, 28, 14, palette.pillBg);
    strokeRoundRect(ctx, pillCursorX, pillRowY, tw, 28, 14, palette.pillBorder, 1);
    ctx.fillStyle = palette.textPrimary;
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText, pillCursorX + 11, pillRowY + 14.5);
    ctx.restore();
    pillCursorX += tw + 10;
  }
  if (profile.courseRank) {
    ctx.save();
    ctx.font = `700 12px ${FONT_MONO}`;
    const cw = Math.ceil(ctx.measureText(profile.courseRank).width + 18);
    fillRoundRect(ctx, pillCursorX, pillRowY, cw, 28, 14, palette.pillBg);
    strokeRoundRect(ctx, pillCursorX, pillRowY, cw, 28, 14, palette.pillBorder, 1);
    ctx.fillStyle = palette.textSecondary;
    ctx.textBaseline = 'middle';
    ctx.fillText(profile.courseRank, pillCursorX + 9, pillRowY + 14.5);
    ctx.restore();
    pillCursorX += cw + 10;
  }
  if (profile.classRank) {
    ctx.save();
    ctx.font = `700 12px ${FONT_MONO}`;
    const cw = Math.ceil(ctx.measureText(profile.classRank).width + 18);
    fillRoundRect(ctx, pillCursorX, pillRowY, cw, 28, 14, palette.pillBg);
    strokeRoundRect(ctx, pillCursorX, pillRowY, cw, 28, 14, palette.pillBorder, 1);
    ctx.fillStyle = palette.textSecondary;
    ctx.textBaseline = 'middle';
    ctx.fillText(profile.classRank, pillCursorX + 9, pillRowY + 14.5);
    ctx.restore();
  }

  // Right Side of Header: Rating Plate + B15/B35 Breakdown Summary
  const plateW = 266;
  const plateH = 92;
  const plateX = padX + contentW - plateW - 28;
  const plateY = headerY + 24;
  const tier = getRatingTier(rating.totalRating);
  const plateGrad = makeRatingPlateGradient(ctx, rating.totalRating, plateX, plateY, plateW, plateH);
  fillRoundRect(ctx, plateX, plateY, plateW, plateH, 18, plateGrad);
  strokeRoundRect(ctx, plateX, plateY, plateW, plateH, 18, 'rgba(255,255,255,0.45)', 1.5);

  ctx.save();
  ctx.fillStyle = tier.textColor;
  ctx.font = `800 11.5px ${FONT_MONO}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(`DX RATING • ${tier.label.toUpperCase()}`, plateX + 18, plateY + 14);
  ctx.font = `900 42px ${FONT_MONO}`;
  ctx.fillText(rating.totalRating.toLocaleString(), plateX + 18, plateY + 34);
  ctx.restore();

  // Summary stat chips below Rating Plate (distinct SSS+ / SSS / AP tiers)
  const b50All = [...newSongs, ...oldSongs];
  const sssPlusCount = b50All.filter((s) => s.rank === 'SSS+' || s.achievement >= 100.5).length;
  const sssCount = b50All.filter(
    (s) => s.rank === 'SSS' || (s.achievement >= 100.0 && s.achievement < 100.5)
  ).length;
  const apCount = b50All.filter((s) => s.fc === 'AP' || s.fc === 'AP+').length;

  const statsStripY = plateY + plateH + 12;
  const statBoxes = [
    { label: 'B15 NEW', val: `${rating.newTotal.toLocaleString()}`, accent: palette.accentNew },
    { label: 'B35 OLD', val: `${rating.oldTotal.toLocaleString()}`, accent: palette.accentOld },
    { label: 'SSS+ / SSS / AP', val: `${sssPlusCount} / ${sssCount} / ${apCount}`, accent: '#F59E0B' },
  ];

  let sx = padX + contentW - 28;
  for (let i = statBoxes.length - 1; i >= 0; i--) {
    const sb = statBoxes[i];
    ctx.save();
    ctx.font = `800 13px ${FONT_MONO}`;
    const valW = ctx.measureText(sb.val).width;
    ctx.font = `700 10px ${FONT_MONO}`;
    const lblW = ctx.measureText(sb.label).width;
    const boxW = Math.max(valW, lblW) + 26;
    sx -= boxW;
    fillRoundRect(ctx, sx, statsStripY, boxW, 38, 12, palette.pillBg);
    strokeRoundRect(ctx, sx, statsStripY, boxW, 38, 12, palette.pillBorder, 1);
    ctx.fillStyle = sb.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `800 9.5px ${FONT_MONO}`;
    ctx.fillText(sb.label, sx + boxW / 2, statsStripY + 5);
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 13.5px ${FONT_MONO}`;
    ctx.fillText(sb.val, sx + boxW / 2, statsStripY + 18);
    ctx.restore();
    sx -= 10;
  }

  // 3. BEST 15 NEW Section
  const newVersionLabel = resolveNewVersionPairLabel(rating);
  drawSectionHeader(
    ctx,
    padX,
    newHeaderY,
    contentW,
    'BEST 15 • NEW',
    newVersionLabel,
    `Avg ${rating.newAvg}  •  Floor ${rating.newFloor}`,
    palette.accentNew,
    palette
  );

  for (let i = 0; i < 15; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (cardW + gapX);
    const y = newGridY + row * (cardH + gapY);
    drawSongCard(ctx, newSongs[i] || null, i, x, y, cardW, cardH, palette, imageMap);
  }

  // 4. BEST 35 OLD Section (totals live once in the header strip; section headers show Avg & Floor consistently)
  drawSectionHeader(
    ctx,
    padX,
    oldHeaderY,
    contentW,
    'BEST 35 • OLD',
    '',
    `Avg ${rating.oldAvg}  •  Floor ${rating.oldFloor}`,
    palette.accentOld,
    palette
  );

  for (let i = 0; i < 35; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (cardW + gapX);
    const y = oldGridY + row * (cardH + gapY);
    drawSongCard(ctx, oldSongs[i] || null, i, x, y, cardW, cardH, palette, imageMap);
  }

  // 5. Footer
  ctx.fillStyle = palette.divider;
  ctx.fillRect(padX, footerY, contentW, 1);

  const derakuma = imageMap.get(brandIconUrl);
  let footLeftX = padX;
  if (derakuma) {
    drawCoverImage(ctx, derakuma, padX, footerY + 14, 28, 28, 8);
    footLeftX += 36;
  }

  ctx.save();
  ctx.font = `700 13px ${FONT_SANS}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Generated by Maiterial Net', footLeftX, footerY + 28);

  ctx.font = `700 12.5px ${FONT_MONO}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, padX + contentW, footerY + 28);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode B50 PNG image.'));
    }, 'image/png');
  });

  const dataUrl = URL.createObjectURL(blob);
  const jacketsLoaded = jacketSafeUrls.filter((u) => imageMap.has(u)).length;

  return {
    blob,
    dataUrl,
    width: W,
    height: H,
    jacketsLoaded,
    jacketsTotal: jacketSafeUrls.length,
  };
}
