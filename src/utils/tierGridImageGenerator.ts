import type { ClearRank, FcStatus, PlayerProfile, SongScore } from '../types/maimai';
import { DIFFICULTY_META } from './rating';
import type { TierGridChartType, TierGridData } from './tierGrid';
import {
  CARD_FONT_NUM,
  CARD_FONT_SANS,
  preloadCanvasCardFonts,
  preloadImages,
  toCanvasSafeImageUrl,
  type B50ThemeId,
} from './b50ImageGenerator';

export interface TierGridRenderResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  jacketsLoaded: number;
  jacketsTotal: number;
}

const PALETTES: Record<
  B50ThemeId,
  {
    bgTop: string;
    bgBottom: string;
    panelBg: string;
    rowBg: string;
    tileEmptyBg: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    pillBg: string;
  }
> = {
  midnight: {
    bgTop: '#0A1020',
    bgBottom: '#131D34',
    panelBg: 'rgba(18, 28, 50, 0.92)',
    rowBg: 'rgba(22, 34, 60, 0.88)',
    tileEmptyBg: '#162038',
    border: 'rgba(148, 163, 184, 0.22)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#38BDF8',
    pillBg: 'rgba(30, 41, 59, 0.9)',
  },
  daybreak: {
    bgTop: '#EEF4FC',
    bgBottom: '#E6F0FD',
    panelBg: 'rgba(255, 255, 255, 0.95)',
    rowBg: 'rgba(255, 255, 255, 0.92)',
    tileEmptyBg: '#DCE6F5',
    border: 'rgba(148, 163, 184, 0.34)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    accent: '#0284C7',
    pillBg: 'rgba(241, 245, 249, 0.96)',
  },
  neon: {
    bgTop: '#090616',
    bgBottom: '#150B2C',
    panelBg: 'rgba(24, 15, 48, 0.92)',
    rowBg: 'rgba(30, 19, 58, 0.88)',
    tileEmptyBg: '#1C1236',
    border: 'rgba(192, 132, 252, 0.3)',
    textPrimary: '#FAF5FF',
    textSecondary: '#E9D5FF',
    textMuted: '#A78BFA',
    accent: '#F472B6',
    pillBg: 'rgba(42, 26, 78, 0.92)',
  },
};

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
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function rankFill(
  ctx: CanvasRenderingContext2D,
  rank: ClearRank,
  x: number,
  y: number,
  w: number
): { bg: string | CanvasGradient; text: string } {
  if (rank === 'SSS+') {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(0.5, '#EC4899');
    g.addColorStop(1, '#6366F1');
    return { bg: g, text: '#FFFFFF' };
  }
  if (rank === 'SSS') {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, '#F59E0B');
    g.addColorStop(1, '#F97316');
    return { bg: g, text: '#FFFFFF' };
  }
  if (rank === 'SS+' || rank === 'SS') {
    return { bg: '#EAB308', text: '#241400' };
  }
  if (rank === 'S+' || rank === 'S') {
    return { bg: '#F97316', text: '#FFFFFF' };
  }
  if (rank === 'AAA' || rank === 'AA' || rank === 'A') {
    return { bg: '#EF4444', text: '#FFFFFF' };
  }
  return { bg: '#64748B', text: '#FFFFFF' };
}

function fcColor(fc: FcStatus): string | null {
  if (!fc) return null;
  if (fc === 'AP+' || fc === 'AP') return '#F59E0B';
  return '#16A34A';
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  song: SongScore,
  x: number,
  y: number,
  size: number,
  img: HTMLImageElement | undefined,
  tileEmptyBg: string,
  showTypeTag: boolean
) {
  const radius = size >= 90 ? 10 : 8;
  const diffMeta = DIFFICULTY_META[song.difficulty];

  ctx.save();
  roundRect(ctx, x, y, size, size, radius);
  ctx.clip();

  // Base background
  ctx.fillStyle = tileEmptyBg;
  ctx.fillRect(x, y, size, size);

  if (img) {
    ctx.save();
    if (song.isUnplayed) {
      ctx.globalAlpha = 0.32;
    }
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = song.isUnplayed ? 'rgba(148,163,184,0.45)' : 'rgba(226,232,240,0.85)';
    ctx.font = `700 ${Math.max(10, Math.round(size * 0.14))}px ${CARD_FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, song.title, size - 10), x + size / 2, y + size * 0.44);
  }

  // Top difficulty accent bar
  ctx.fillStyle = diffMeta.color;
  ctx.fillRect(x, y, size, 3);

  // Top-left micro difficulty badge
  const tagH = size >= 90 ? 16 : 14;
  const tagFont = size >= 90 ? 9 : 8;
  const diffLabel = showTypeTag && song.chartType === 'STD' ? `${diffMeta.short} S` : diffMeta.short;
  const isReMaster = song.difficulty === 'Re:MASTER';
  ctx.font = `800 ${tagFont}px ${CARD_FONT_NUM}`;
  const diffW = Math.min(size - 8, Math.ceil(ctx.measureText(diffLabel).width) + 8);
  ctx.fillStyle = song.isUnplayed
    ? 'rgba(15, 23, 42, 0.72)'
    : isReMaster
      ? 'rgba(255, 255, 255, 0.94)'
      : diffMeta.color;
  roundRect(ctx, x + 4, y + 5, diffW, tagH, 4);
  ctx.fill();
  ctx.fillStyle = !song.isUnplayed && isReMaster ? '#7E22CE' : '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(diffLabel, x + 4 + diffW / 2, y + 5 + tagH / 2 + 0.5);

  // Top-right FC/AP badge
  if (!song.isUnplayed && song.fc) {
    const fcBg = fcColor(song.fc);
    if (fcBg) {
      ctx.font = `800 ${tagFont}px ${CARD_FONT_NUM}`;
      const fcW = Math.ceil(ctx.measureText(song.fc).width) + 8;
      ctx.fillStyle = fcBg;
      roundRect(ctx, x + size - fcW - 4, y + 5, fcW, tagH, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(song.fc, x + size - fcW / 2 - 4, y + 5 + tagH / 2 + 0.5);
    }
  }

  // Bottom overlay band
  const bandH = size >= 90 ? 28 : 23;
  const grad = ctx.createLinearGradient(x, y + size - bandH - 12, x, y + size);
  grad.addColorStop(0, 'rgba(7, 11, 22, 0)');
  grad.addColorStop(0.42, 'rgba(7, 11, 22, 0.78)');
  grad.addColorStop(1, 'rgba(7, 11, 22, 0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y + size - bandH - 12, size, bandH + 12);

  if (song.isUnplayed) {
    ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
    ctx.font = `700 ${size >= 90 ? 10 : 9}px ${CARD_FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, song.title, size - 8), x + size / 2, y + size - bandH / 2);
  } else {
    const pillW = Math.min(size - 8, size >= 90 ? 56 : 48);
    const pillH = size >= 90 ? 19 : 16;
    const pillX = x + (size - pillW) / 2;
    const pillY = y + size - pillH - 4;
    const style = rankFill(ctx, song.rank, pillX, pillY, pillW);
    ctx.fillStyle = style.bg;
    roundRect(ctx, pillX, pillY, pillW, pillH, 5);
    ctx.fill();

    ctx.fillStyle = style.text;
    ctx.font = `900 ${size >= 90 ? 11 : 10}px ${CARD_FONT_NUM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(song.rank === 'None' ? '-' : song.rank, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  }

  ctx.restore();

  // Crisp outer tile border
  ctx.save();
  roundRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = song.isUnplayed
    ? 'rgba(148, 163, 184, 0.28)'
    : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export async function generateTierGridImage(
  grid: TierGridData,
  options: {
    profile?: PlayerProfile | null;
    chartType: TierGridChartType;
    includeUnplayed: boolean;
    theme: B50ThemeId;
  }
): Promise<TierGridRenderResult> {
  const pal = PALETTES[options.theme];
  const allCharts = grid.rows.flatMap((r) => r.charts);
  const sampleTitles = allCharts
    .slice(0, 60)
    .map((c) => c.title)
    .join('');

  await preloadCanvasCardFonts(`${options.profile?.name || ''}${sampleTitles}SSS+0123456789.`);

  const safeUrls = allCharts
    .map((c) => toCanvasSafeImageUrl(c.jacketUrl))
    .filter((u): u is string => Boolean(u));
  const uniqueUrls = Array.from(new Set(safeUrls));
  const imageMap = await preloadImages(uniqueUrls, 10);

  const width = 1280;
  const pad = 40;
  const headerH = 104;
  const railW = 94;
  const rowPad = 14;
  const rowGap = 14;
  const contentW = width - pad * 2;
  const gridAreaW = contentW - railW - rowPad * 2 - 12;

  // Compact tile grid when exporting huge levels with unplayed charts enabled.
  const compact = allCharts.length > 120;
  const cols = compact ? 12 : 10;
  const tileGap = compact ? 8 : 10;
  const tileSize = Math.floor((gridAreaW - tileGap * (cols - 1)) / cols);

  const rowLayouts = grid.rows.map((row) => {
    const subRows = Math.max(1, Math.ceil(row.charts.length / cols));
    const innerH = subRows * tileSize + (subRows - 1) * tileGap;
    const height = Math.max(tileSize, innerH) + rowPad * 2;
    return { row, subRows, height };
  });

  const rowsTotalH =
    rowLayouts.reduce((sum, item) => sum + item.height, 0) +
    Math.max(0, rowLayouts.length - 1) * rowGap;
  const footerH = 34;
  const height = pad + headerH + 20 + Math.max(120, rowsTotalH) + 22 + footerH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Header panel
  const headerY = pad;
  ctx.fillStyle = pal.panelBg;
  roundRect(ctx, pad, headerY, contentW, headerH, 20);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Level badge on header left
  const badgeW = 92;
  const badgeH = 64;
  const badgeX = pad + 20;
  const badgeY = headerY + (headerH - badgeH) / 2;
  ctx.fillStyle = pal.accent;
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 16);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 12px ${CARD_FONT_NUM}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('LEVEL', badgeX + badgeW / 2, badgeY + 10);
  ctx.font = `900 30px ${CARD_FONT_NUM}`;
  ctx.textBaseline = 'bottom';
  ctx.fillText(grid.level, badgeX + badgeW / 2, badgeY + badgeH - 7);

  // Title + subtitle
  const titleX = badgeX + badgeW + 20;
  const filterSuffix = options.chartType === 'ALL' ? 'All Charts' : `${options.chartType} Only`;
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 28px ${CARD_FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const heading = `Lv ${grid.level} Tier Grid`;
  ctx.fillText(fitText(ctx, heading, 560), titleX, headerY + 20);

  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 15px ${CARD_FONT_SANS}`;
  const subParts = [
    filterSuffix,
    options.includeUnplayed ? 'With Unplayed' : 'Played Only',
  ];
  if (options.profile?.rating) {
    subParts.unshift(`Rating ${options.profile.rating.toLocaleString()}`);
  }
  if (options.profile?.name) {
    subParts.unshift(options.profile.name);
  }
  ctx.fillText(fitText(ctx, subParts.join('  |  '), 560), titleX, headerY + 58);

  // Right header summary stat pills
  const stats = [
    { label: 'PLAYED', value: `${grid.summary.played}/${grid.summary.total}` },
    { label: 'SSS+', value: String(grid.summary.sssPlus) },
    { label: 'SSS', value: String(grid.summary.sss) },
    { label: 'AP', value: String(grid.summary.ap) },
  ];
  const statW = 92;
  const statH = 58;
  const statGap = 10;
  let statX = pad + contentW - 20 - (stats.length * statW + (stats.length - 1) * statGap);
  const statY = headerY + (headerH - statH) / 2;

  for (const st of stats) {
    ctx.fillStyle = pal.pillBg;
    roundRect(ctx, statX, statY, statW, statH, 12);
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 10px ${CARD_FONT_NUM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(st.label, statX + statW / 2, statY + 10);

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 20px ${CARD_FONT_NUM}`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(st.value, statX + statW / 2, statY + statH - 8);

    statX += statW + statGap;
  }

  // Constant rows
  let cursorY = headerY + headerH + 20;
  const showTypeTag = options.chartType === 'ALL';

  for (const item of rowLayouts) {
    const { row, height: rowH } = item;

    ctx.fillStyle = pal.rowBg;
    roundRect(ctx, pad, cursorY, contentW, rowH, 16);
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left constant badge rail
    const railX = pad + rowPad;
    const railCenterY = cursorY + rowH / 2;
    ctx.fillStyle = pal.pillBg;
    roundRect(ctx, railX, cursorY + rowPad, railW - 12, rowH - rowPad * 2, 12);
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = pal.accent;
    ctx.font = `900 24px ${CARD_FONT_NUM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.constantLabel, railX + (railW - 12) / 2, railCenterY - 9);

    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 11px ${CARD_FONT_NUM}`;
    const countLabel = options.includeUnplayed
      ? `${row.playedCount}/${row.charts.length}`
      : `${row.charts.length} ${row.charts.length === 1 ? 'chart' : 'charts'}`;
    ctx.fillText(countLabel, railX + (railW - 12) / 2, railCenterY + 14);

    // Tiles
    const startX = pad + rowPad + railW;
    const startY = cursorY + rowPad;
    for (let i = 0; i < row.charts.length; i += 1) {
      const song = row.charts[i];
      const col = i % cols;
      const subRow = Math.floor(i / cols);
      const tx = startX + col * (tileSize + tileGap);
      const ty = startY + subRow * (tileSize + tileGap);
      const safeUrl = toCanvasSafeImageUrl(song.jacketUrl);
      const img = safeUrl ? imageMap.get(safeUrl) : undefined;
      drawTile(ctx, song, tx, ty, tileSize, img, pal.tileEmptyBg, showTypeTag);
    }

    cursorY += rowH + rowGap;
  }

  // Footer
  const footerY = height - pad - 8;
  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 13px ${CARD_FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Generated by Maiterial Net', pad + 4, footerY);

  ctx.textAlign = 'right';
  ctx.font = `600 13px ${CARD_FONT_NUM}`;
  const avgLabel =
    grid.summary.played > 0 ? `Avg ${grid.summary.avgAchievement.toFixed(2)}%  |  ` : '';
  ctx.fillText(`${avgLabel}${dateStr}`, width - pad - 4, footerY);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode Tier Grid PNG'))),
      'image/png'
    );
  });
  const dataUrl = URL.createObjectURL(blob);

  return {
    blob,
    dataUrl,
    width,
    height,
    jacketsLoaded: imageMap.size,
    jacketsTotal: uniqueUrls.length,
  };
}
