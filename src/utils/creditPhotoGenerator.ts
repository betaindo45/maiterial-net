import type {
  ClearRank,
  FcStatus,
  FsStatus,
  PlayerProfile,
} from '../types/maimai';
import { DIFFICULTY_META, getDxStarRatio } from './rating';
import { formatTrackLabel, type ArcadeCreditGroup } from './creditGrouping';
import {
  resolveRecordTiming,
  summarizeSessionTiming,
  type CachedPlayTiming,
} from './sessionTimingCache';
import {
  CARD_FONT_NUM,
  CARD_FONT_SANS,
  preloadCanvasCardFonts,
  preloadImages,
  toCanvasSafeImageUrl,
  type B50ThemeId,
} from './b50ImageGenerator';

export interface CreditPhotoRenderResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

interface CardPalette {
  bgTop: string;
  bgBottom: string;
  orbA: string;
  orbB: string;
  panelBg: string;
  cardBg: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
}

const PALETTES: Record<B50ThemeId, CardPalette> = {
  midnight: {
    bgTop: '#0B1120',
    bgBottom: '#131D34',
    orbA: 'rgba(56, 189, 248, 0.14)',
    orbB: 'rgba(168, 85, 247, 0.14)',
    panelBg: 'rgba(18, 28, 50, 0.94)',
    cardBg: 'rgba(26, 38, 66, 0.92)',
    border: 'rgba(148, 163, 184, 0.22)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#38BDF8',
  },
  daybreak: {
    bgTop: '#EEF4FC',
    bgBottom: '#E7F0FD',
    orbA: 'rgba(14, 165, 233, 0.14)',
    orbB: 'rgba(236, 72, 153, 0.1)',
    panelBg: 'rgba(255, 255, 255, 0.96)',
    cardBg: 'rgba(241, 245, 249, 0.95)',
    border: 'rgba(148, 163, 184, 0.32)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    accent: '#0284C7',
  },
  neon: {
    bgTop: '#090616',
    bgBottom: '#140B2A',
    orbA: 'rgba(236, 72, 153, 0.18)',
    orbB: 'rgba(34, 211, 238, 0.16)',
    panelBg: 'rgba(24, 15, 48, 0.94)',
    cardBg: 'rgba(33, 21, 64, 0.92)',
    border: 'rgba(192, 132, 252, 0.3)',
    textPrimary: '#FAF5FF',
    textSecondary: '#E9D5FF',
    textMuted: '#A78BFA',
    accent: '#F472B6',
  },
};

const FONT_SANS = CARD_FONT_SANS;
const FONT_MONO = CARD_FONT_NUM;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (maxW <= 0) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string | CanvasGradient,
  fg: string,
  opts?: { fontSize?: number; height?: number; padX?: number; fontFamily?: string }
): number {
  const fontSize = opts?.fontSize ?? 12.5;
  const h = opts?.height ?? 24;
  const padX = opts?.padX ?? 8.5;
  const family = opts?.fontFamily ?? FONT_SANS;
  ctx.font = `800 ${fontSize}px ${family}`;
  const tw = ctx.measureText(text).width;
  const w = Math.ceil(tw + padX * 2);
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + h / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
  return w;
}

function drawFastLatePill(
  ctx: CanvasRenderingContext2D,
  rightEdge: number,
  y: number,
  fast: number,
  late: number,
  pal: CardPalette,
  height = 24
): number {
  const fastText = `FAST ${fast}`;
  const sepText = ' / ';
  const lateText = `LATE ${late}`;
  const padX = 9;
  ctx.font = `800 11.5px ${FONT_MONO}`;
  const fw = ctx.measureText(fastText).width;
  const sw = ctx.measureText(sepText).width;
  const lw = ctx.measureText(lateText).width;
  const totalW = Math.ceil(fw + sw + lw + padX * 2);
  const x = rightEdge - totalW;

  roundRect(ctx, x, y, totalW, height, height / 2);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();

  const midY = y + height / 2 + 0.5;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0EA5E9';
  ctx.fillText(fastText, x + padX, midY);
  ctx.fillStyle = pal.textMuted;
  ctx.fillText(sepText, x + padX + fw, midY);
  ctx.fillStyle = '#F43F5E';
  ctx.fillText(lateText, x + padX + fw + sw, midY);
  ctx.textBaseline = 'alphabetic';
  return totalW;
}

function getRankColors(
  ctx: CanvasRenderingContext2D,
  rank: ClearRank,
  x: number,
  y: number,
  w: number,
  accent: string
): { bg: string | CanvasGradient; fg: string } {
  if (rank === 'SSS+') {
    const g = ctx.createLinearGradient(x, y, x + w, y + 24);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(0.5, '#EC4899');
    g.addColorStop(1, '#6366F1');
    return { bg: g, fg: '#FFFFFF' };
  }
  if (rank === 'SSS') {
    const g = ctx.createLinearGradient(x, y, x + w, y + 24);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(1, '#F97316');
    return { bg: g, fg: '#FFFFFF' };
  }
  if (rank === 'SS+' || rank === 'SS') return { bg: '#EAB308', fg: '#1F1300' };
  if (rank === 'S+' || rank === 'S') return { bg: '#F97316', fg: '#FFFFFF' };
  if (rank === 'AAA' || rank === 'AA' || rank === 'A') return { bg: '#EF4444', fg: '#FFFFFF' };
  if (rank === 'BBB' || rank === 'BB' || rank === 'B') return { bg: '#3B82F6', fg: '#FFFFFF' };
  if (rank === 'C' || rank === 'D') return { bg: '#64748B', fg: '#FFFFFF' };
  return { bg: accent, fg: '#FFFFFF' };
}

function getFcColor(fc: FcStatus): { bg: string; fg: string } | null {
  if (!fc) return null;
  if (fc === 'AP+' || fc === 'AP') return { bg: '#F59E0B', fg: '#FFFFFF' };
  return { bg: '#16A34A', fg: '#FFFFFF' };
}

function getFsColor(fs: FsStatus): { bg: string; fg: string } | null {
  if (!fs) return null;
  if (fs === 'FDX+' || fs === 'FDX') return { bg: '#EA580C', fg: '#FFFFFF' };
  if (fs === 'SYNC') return { bg: '#0D9488', fg: '#FFFFFF' };
  return { bg: '#0284C7', fg: '#FFFFFF' };
}

function drawScoreBadgesInline(
  ctx: CanvasRenderingContext2D,
  startX: number,
  y: number,
  maxRight: number,
  pal: CardPalette,
  stats: { rank: ClearRank; fc: FcStatus; fs: FsStatus; dxStars: number }
) {
  let sx = startX;
  const badges: Array<{ label: string; bg: string | CanvasGradient; fg: string }> = [];
  if (stats.rank && stats.rank !== 'None') {
    ctx.font = `800 12.5px ${FONT_SANS}`;
    const rw = Math.ceil(ctx.measureText(stats.rank).width + 17);
    const rc = getRankColors(ctx, stats.rank, sx, y, rw, pal.accent);
    badges.push({ label: stats.rank, bg: rc.bg, fg: rc.fg });
  }
  const fcC = getFcColor(stats.fc);
  if (fcC && stats.fc) badges.push({ label: stats.fc, bg: fcC.bg, fg: fcC.fg });
  const fsC = getFsColor(stats.fs);
  if (fsC && stats.fs) badges.push({ label: stats.fs, bg: fsC.bg, fg: fsC.fg });
  if (stats.dxStars > 0) {
    badges.push({ label: `★${stats.dxStars}`, bg: '#CA8A04', fg: '#FFFFFF' });
  }

  for (const badge of badges) {
    ctx.font = `800 12.5px ${FONT_SANS}`;
    const needed = Math.ceil(ctx.measureText(badge.label).width + 17);
    if (sx + needed > maxRight) break;
    sx += drawBadge(ctx, sx, y, badge.label, badge.bg, badge.fg, { height: 24, fontSize: 12.5 }) + 6;
  }
}

function drawAmbientBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pal: CardPalette
) {
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const orb1 = ctx.createRadialGradient(140, 80, 10, 140, 80, 300);
  orb1.addColorStop(0, pal.orbA);
  orb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(
    width - 120,
    height - 60,
    10,
    width - 120,
    height - 60,
    280
  );
  orb2.addColorStop(0, pal.orbB);
  orb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);
}

function drawInlineDxScoreBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  barY: number,
  w: number,
  dxScore: number,
  dxScoreMax: number,
  pal: CardPalette,
  fillColor: string
) {
  const dxPct = getDxStarRatio(dxScore, dxScoreMax);
  const barH = 8;

  ctx.fillStyle = pal.textSecondary;
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillText(`DX SCORE (${dxPct.toFixed(1)}%)`, x, barY - 7);
  ctx.textAlign = 'right';
  ctx.fillText(
    `${dxScore.toLocaleString()} / ${dxScoreMax.toLocaleString()}`,
    x + w,
    barY - 7
  );
  ctx.textAlign = 'left';

  roundRect(ctx, x, barY, w, barH, 4);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();
  if (dxPct > 0) {
    roundRect(ctx, x, barY, Math.max(8, (dxPct / 100) * w), barH, 4);
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
}

export async function generateCreditPhotoImage(
  credit: ArcadeCreditGroup,
  options: {
    profile?: PlayerProfile | null;
    timings?: Record<string, CachedPlayTiming>;
    showTiming?: boolean;
    theme: B50ThemeId;
  }
): Promise<CreditPhotoRenderResult> {
  const pal = PALETTES[options.theme];
  const timings = options.timings || {};
  const showTiming = options.showTiming ?? true;
  const timingSummary = summarizeSessionTiming(credit.tracks, timings);
  const hasCreditTiming = showTiming && timingSummary.loadedCount > 0;

  const fontSample = `${options.profile?.name || ''}${options.profile?.title || ''}${credit.tracks
    .map((r) => `${r.title}${r.utageType || ''}`)
    .join('')}`;
  await preloadCanvasCardFonts(fontSample);

  const jacketUrls = credit.tracks
    .map((r) => toCanvasSafeImageUrl(r.jacketFullUrl || r.jacketUrl))
    .filter((u): u is string => Boolean(u));
  const imageMap = await preloadImages(jacketUrls, 6);

  const width = 920;
  const pad = 24;
  const panelW = width - pad * 2;
  const leftX = pad + 20;
  const rightEdge = pad + panelW - 20;
  const cardGap = 12;
  const trackGap = 10;

  const hasProfileStrip = Boolean(options.profile?.name);
  const headerBodyBottom = hasCreditTiming ? 130 : 86;
  const headerH = hasProfileStrip ? headerBodyBottom + 44 : headerBodyBottom + 12;
  const trackHeights = credit.tracks.map((rec) => (rec.dxScoreMax > 0 ? 158 : 126));
  const tracksTotalH = trackHeights.reduce(
    (sum, h, idx) => sum + h + (idx > 0 ? trackGap : 0),
    0
  );
  const footerH = 30;
  const height =
    pad +
    headerH +
    (credit.tracks.length > 0 ? cardGap + tracksTotalH : 0) +
    footerH +
    pad -
    6;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  drawAmbientBackground(ctx, width, height, pal);

  let y = pad;

  // ==========================================================
  // 1. Compact Header Card (Credit Info + Inline Summary + Player Strip)
  // ==========================================================
  roundRect(ctx, pad, y, panelW, headerH, 20);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  roundRect(ctx, pad, y + 16, 6, headerH - 32, 3);
  ctx.fillStyle = pal.accent;
  ctx.fill();

  // Row 1: CREDIT PHOTO + Credit #N + Date/Time Window on left; Track Count pill right
  let hx = leftX;
  hx +=
    drawBadge(ctx, hx, y + 16, 'CREDIT PHOTO', pal.accent, '#FFFFFF', {
      fontSize: 11.5,
      height: 24,
      padX: 10,
      fontFamily: FONT_MONO,
    }) + 8;
  hx +=
    drawBadge(ctx, hx, y + 16, `CREDIT #${credit.creditIndexInDay}`, pal.cardBg, pal.textPrimary, {
      fontSize: 12,
      height: 24,
      padX: 9,
      fontFamily: FONT_MONO,
    }) + 10;

  const trackPillLabel = `${credit.trackCount} TRACK${credit.trackCount === 1 ? '' : 'S'}`;
  ctx.font = `800 12.5px ${FONT_MONO}`;
  const trackPillW = Math.ceil(ctx.measureText(trackPillLabel).width + 18);
  drawBadge(ctx, rightEdge - trackPillW, y + 16, trackPillLabel, pal.cardBg, pal.textPrimary, {
    fontSize: 12.5,
    height: 24,
    padX: 9,
    fontFamily: FONT_MONO,
  });

  const dateTimeStr = credit.timeRangeLabel
    ? `${credit.dateLabel}  •  ${credit.timeRangeLabel}`
    : credit.dateLabel;
  const dateMaxW = rightEdge - trackPillW - 12 - hx;
  if (dateMaxW > 60) {
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.fillText(fitText(ctx, dateTimeStr, dateMaxW), hx, y + 33);
  }

  // Row 2: Compact Inline Credit Summary Pills
  let sx = leftX;
  const sumY = y + 52;
  const summaryPills: Array<{ label: string; bg: string; fg: string; mono?: boolean }> = [
    {
      label: `AVG ${credit.avgAchievement.toFixed(4)}%`,
      bg: pal.cardBg,
      fg: pal.accent,
      mono: true,
    },
  ];
  if (credit.sssCount > 0 || credit.sssPlusCount > 0) {
    summaryPills.push({
      label:
        credit.sssPlusCount > 0
          ? `SSS ${credit.sssCount} (${credit.sssPlusCount} SSS+)`
          : `SSS ${credit.sssCount}`,
      bg: pal.cardBg,
      fg: '#F59E0B',
      mono: true,
    });
  }
  if (credit.fcCount > 0 || credit.apCount > 0) {
    summaryPills.push({
      label:
        credit.apCount > 0
          ? `FC ${credit.fcCount} / AP ${credit.apCount}`
          : `FC ${credit.fcCount}`,
      bg: pal.cardBg,
      fg: '#16A34A',
      mono: true,
    });
  }
  if (credit.newRecordCount > 0) {
    summaryPills.push({
      label: `${credit.newRecordCount} NEW RECORD${credit.newRecordCount === 1 ? '' : 'S'}`,
      bg: '#EF4444',
      fg: '#FFFFFF',
    });
  }
  if (credit.totalRatingDelta > 0) {
    summaryPills.push({
      label: `+${credit.totalRatingDelta} RT`,
      bg: '#16A34A',
      fg: '#FFFFFF',
      mono: true,
    });
  }

  const sumMaxRight = rightEdge;
  for (const pill of summaryPills) {
    ctx.font = `800 12.5px ${pill.mono ? FONT_MONO : FONT_SANS}`;
    const needed = Math.ceil(ctx.measureText(pill.label).width + 18);
    if (sx + needed > sumMaxRight) break;
    sx +=
      drawBadge(ctx, sx, sumY, pill.label, pill.bg, pill.fg, {
        fontSize: 12.5,
        height: 26,
        padX: 9,
        fontFamily: pill.mono ? FONT_MONO : FONT_SANS,
      }) + 7;
  }

  // Row 2.5: Compact Credit Fast/Late Balance Bar (shown whenever timing is loaded, including 0 / 0)
  if (hasCreditTiming) {
    const t = timingSummary;
    const barW = rightEdge - leftX;
    const labelY = y + 104;
    const barY = y + 112;
    const barH = 8;

    const fastLabel =
      t.stats.total > 0
        ? `FAST ${t.totalFast.toLocaleString()} (${Math.round(t.stats.fastPct)}%)`
        : 'FAST 0';
    const lateLabel =
      t.stats.total > 0
        ? `LATE ${t.totalLate.toLocaleString()} (${Math.round(t.stats.latePct)}%)`
        : 'LATE 0';
    const centerBase = t.stats.total === 0 ? 'Perfect (0 / 0)' : t.stats.summaryLabel;
    const centerLabel =
      t.loadedCount < t.totalCount
        ? `${centerBase} (${t.loadedCount}/${t.totalCount} tracks)`
        : centerBase;

    ctx.fillStyle = '#0EA5E9';
    ctx.font = `800 12.5px ${FONT_MONO}`;
    ctx.fillText(fastLabel, leftX, labelY);

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillText(centerLabel, leftX + barW / 2, labelY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F43F5E';
    ctx.font = `800 12.5px ${FONT_MONO}`;
    ctx.fillText(lateLabel, rightEdge, labelY);
    ctx.textAlign = 'left';

    ctx.save();
    roundRect(ctx, leftX, barY, barW, barH, 4);
    ctx.clip();
    if (t.stats.total === 0) {
      ctx.fillStyle = '#10B981';
      ctx.fillRect(leftX, barY, barW, barH);
    } else if (t.totalFast === 0) {
      ctx.fillStyle = '#F43F5E';
      ctx.fillRect(leftX, barY, barW, barH);
    } else if (t.totalLate === 0) {
      ctx.fillStyle = '#0EA5E9';
      ctx.fillRect(leftX, barY, barW, barH);
    } else {
      const fastW = Math.max(6, Math.min(barW - 6, (t.stats.fastPct / 100) * barW));
      ctx.fillStyle = '#0EA5E9';
      ctx.fillRect(leftX, barY, fastW, barH);
      ctx.fillStyle = '#F43F5E';
      ctx.fillRect(leftX + fastW, barY, barW - fastW, barH);
    }
    ctx.restore();
  }

  // Row 3: Bottom Hairline Player Metadata Strip (matches All Difficulties Play Card)
  if (hasProfileStrip && options.profile) {
    const profile = options.profile;
    const divY = y + headerBodyBottom + 4;
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, divY);
    ctx.lineTo(rightEdge, divY);
    ctx.stroke();

    const metaY = divY + 23;
    const leftParts: string[] = [profile.name];
    if (profile.rating > 0) leftParts.push(`DX RT ${profile.rating.toLocaleString()}`);
    if (profile.courseRank) leftParts.push(profile.courseRank);
    if (profile.classRank) leftParts.push(profile.classRank);

    const rightLabel = profile.title ? fitText(ctx, profile.title, 300) : '';
    let rightW = 0;
    if (rightLabel) {
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textMuted;
      ctx.font = `600 12.5px ${FONT_SANS}`;
      rightW = Math.ceil(ctx.measureText(rightLabel).width);
      ctx.fillText(rightLabel, rightEdge, metaY);
      ctx.textAlign = 'left';
    }

    const leftAvail = rightW > 0 ? rightEdge - leftX - rightW - 16 : rightEdge - leftX;
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillText(fitText(ctx, leftParts.join('  •  '), leftAvail), leftX, metaY);
  }

  y += headerH;

  // ==========================================================
  // 2. Stacked Chronological Track Cards (TRACK 01 -> 02 -> ...)
  // ==========================================================
  credit.tracks.forEach((rec, idx) => {
    y += idx === 0 ? cardGap : trackGap;
    const cardH = trackHeights[idx];
    const isUtage = rec.chartType === 'UTAGE';
    const diffColor = isUtage ? '#EC4899' : DIFFICULTY_META[rec.difficulty]?.color || '#9333EA';

    roundRect(ctx, pad, y, panelW, cardH, 18);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Left vertical difficulty accent bar
    roundRect(ctx, pad, y + 15, 6, cardH - 30, 3);
    ctx.fillStyle = diffColor;
    ctx.fill();

    // Jacket artwork on left
    const jSize = 96;
    const jx = leftX;
    const jy = y + 16;
    const assetUrl = toCanvasSafeImageUrl(rec.jacketFullUrl || rec.jacketUrl);
    const jacketImg = assetUrl ? imageMap.get(assetUrl) : null;
    ctx.save();
    roundRect(ctx, jx, jy, jSize, jSize, 14);
    ctx.clip();
    if (jacketImg) {
      ctx.drawImage(jacketImg, jx, jy, jSize, jSize);
    } else {
      ctx.fillStyle = diffColor;
      ctx.fillRect(jx, jy, jSize, jSize);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `800 28px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText((rec.title || 'M').slice(0, 2).toUpperCase(), jx + jSize / 2, jy + jSize / 2 + 10);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    roundRect(ctx, jx, jy, jSize, jSize, 14);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const tx = jx + jSize + 16;

    // Row 1: Track / Diff / CC / Chart Type on left; NEW RECORD / +RT / Fast-Late on right
    let rx = rightEdge;
    const recTiming = showTiming ? resolveRecordTiming(rec, timings) : null;
    if (recTiming) {
      const flW = drawFastLatePill(ctx, rx, y + 16, recTiming.fastCount, recTiming.lateCount, pal, 24);
      rx -= flW + 6;
    }
    if (typeof rec.ratingDelta === 'number' && rec.ratingDelta > 0) {
      const rtStr = `+${rec.ratingDelta} RT`;
      ctx.font = `800 12px ${FONT_MONO}`;
      const rw = Math.ceil(ctx.measureText(rtStr).width + 16);
      drawBadge(ctx, rx - rw, y + 16, rtStr, '#16A34A', '#FFFFFF', {
        fontSize: 12,
        height: 24,
        padX: 8,
        fontFamily: FONT_MONO,
      });
      rx -= rw + 6;
    }
    if (rec.isNewRecord) {
      const nrStr = 'NEW RECORD';
      ctx.font = `800 11.5px ${FONT_SANS}`;
      const nw = Math.ceil(ctx.measureText(nrStr).width + 16);
      drawBadge(ctx, rx - nw, y + 16, nrStr, '#EF4444', '#FFFFFF', {
        fontSize: 11.5,
        height: 24,
        padX: 8,
      });
      rx -= nw + 6;
    }

    let bx = tx;
    const leftBadgeLimit = rx - 6;
    const leftBadges: Array<{ label: string; bg: string; fg: string; mono?: boolean }> = [
      {
        label: formatTrackLabel(rec.trackNumber),
        bg: pal.cardBg,
        fg: pal.textPrimary,
        mono: true,
      },
      {
        label: isUtage
          ? `UTAGE${rec.utageType ? ` ${rec.utageType}` : ''}`
          : `${rec.difficulty.toUpperCase()}${rec.level && rec.level !== '—' ? ` ${rec.level}` : ''}`,
        bg: diffColor,
        fg: '#FFFFFF',
      },
    ];
    if (!isUtage && rec.levelValue > 0) {
      leftBadges.push({
        label: `CC ${rec.levelValue.toFixed(1)}`,
        bg: pal.cardBg,
        fg: pal.textSecondary,
        mono: true,
      });
    }
    if (!isUtage) {
      leftBadges.push({
        label: rec.chartType,
        bg: rec.chartType === 'DX' ? '#0284C7' : '#4F46E5',
        fg: '#FFFFFF',
      });
    }

    for (const b of leftBadges) {
      ctx.font = `800 12px ${b.mono ? FONT_MONO : FONT_SANS}`;
      const needed = Math.ceil(ctx.measureText(b.label).width + 16);
      if (bx + needed > leftBadgeLimit) break;
      bx +=
        drawBadge(ctx, bx, y + 16, b.label, b.bg, b.fg, {
          fontSize: 12,
          height: 24,
          padX: 8,
          fontFamily: b.mono ? FONT_MONO : FONT_SANS,
        }) + 6;
    }

    // Row 2: Song title
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 22px ${FONT_SANS}`;
    ctx.fillText(fitText(ctx, rec.title, rightEdge - tx - 6), tx, y + 68);

    // Row 3: Achievement % + Score Badges inline + Right-aligned DX Rating
    const achText = `${rec.achievement.toFixed(4)}%`;
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 30px ${FONT_MONO}`;
    const achW = ctx.measureText(achText).width;
    ctx.fillText(achText, tx, y + 108);

    const ratingText = isUtage ? '—' : String(rec.rating);
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 10px ${FONT_SANS}`;
    ctx.fillText('DX RATING', rightEdge, y + 81);
    ctx.fillStyle = isUtage ? pal.textMuted : pal.accent;
    ctx.font = `800 26px ${FONT_MONO}`;
    const ratingW = ctx.measureText(ratingText).width;
    ctx.fillText(ratingText, rightEdge, y + 108);
    ctx.textAlign = 'left';

    const badgeStart = tx + Math.ceil(achW) + 12;
    const badgeMaxRight = rightEdge - Math.max(Math.ceil(ratingW), 62) - 10;
    drawScoreBadgesInline(ctx, badgeStart, y + 86, badgeMaxRight, pal, rec);

    // Row 4: Compact DX Score Progress Bar
    if (rec.dxScoreMax > 0) {
      drawInlineDxScoreBar(
        ctx,
        leftX,
        y + 137,
        rightEdge - leftX,
        rec.dxScore,
        rec.dxScoreMax,
        pal,
        diffColor
      );
    }

    y += cardH;
  });

  // Footer
  const fy = y + 22;
  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 12.5px ${FONT_SANS}`;
  ctx.fillText('Generated by Maiterial Net', pad + 4, fy);
  ctx.textAlign = 'right';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillText(credit.dateLabel, width - pad - 4, fy);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
  const dataUrl = URL.createObjectURL(blob);

  return { blob, dataUrl, width, height };
}
