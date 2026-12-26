import type { PlayerProfile, PlayRecord } from '../types/maimai';
import type { ArcadeSessionGroup } from './levelFilter';
import type { SessionTimingSummary } from './sessionTimingCache';
import { DIFFICULTY_META } from './rating';
import {
  CARD_FONT_NUM,
  CARD_FONT_SANS,
  preloadCanvasCardFonts,
  preloadImages,
  toCanvasSafeImageUrl,
  type B50ThemeId,
} from './b50ImageGenerator';

export interface SessionRecapRenderResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

const PALETTES: Record<
  B50ThemeId,
  {
    bgTop: string;
    bgBottom: string;
    panelBg: string;
    cardBg: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
  }
> = {
  midnight: {
    bgTop: '#0B1120',
    bgBottom: '#131D34',
    panelBg: 'rgba(18, 28, 50, 0.92)',
    cardBg: 'rgba(26, 38, 66, 0.94)',
    border: 'rgba(148, 163, 184, 0.22)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#38BDF8',
  },
  daybreak: {
    bgTop: '#EEF4FC',
    bgBottom: '#E7F0FD',
    panelBg: 'rgba(255, 255, 255, 0.95)',
    cardBg: 'rgba(248, 250, 255, 0.98)',
    border: 'rgba(148, 163, 184, 0.3)',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    accent: '#0284C7',
  },
  neon: {
    bgTop: '#090616',
    bgBottom: '#140B2A',
    panelBg: 'rgba(24, 15, 48, 0.92)',
    cardBg: 'rgba(33, 21, 64, 0.94)',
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
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function pickSessionHighlights(records: PlayRecord[], limit = 10): PlayRecord[] {
  return [...records]
    .sort((a, b) => {
      if (a.isNewRecord !== b.isNewRecord) return a.isNewRecord ? -1 : 1;
      return b.achievement - a.achievement;
    })
    .slice(0, limit);
}

export async function generateSessionRecapImage(
  session: ArcadeSessionGroup,
  options: {
    profile?: PlayerProfile | null;
    timingSummary?: SessionTimingSummary | null;
    theme: B50ThemeId;
  }
): Promise<SessionRecapRenderResult> {
  const pal = PALETTES[options.theme];
  const highlights = pickSessionHighlights(session.records, 10);
  const hasTiming = Boolean(
    options.timingSummary &&
      options.timingSummary.loadedCount > 0 &&
      options.timingSummary.totalFast + options.timingSummary.totalLate > 0
  );

  await preloadCanvasCardFonts(
    `${options.profile?.name || ''}${highlights.map((r) => r.title).join('')}`
  );
  const jacketUrls = highlights
    .map((r) => toCanvasSafeImageUrl(r.jacketUrl))
    .filter((u): u is string => Boolean(u));
  const imageMap = await preloadImages(jacketUrls, 8);

  const width = 1200;
  const pad = 44;
  const headerH = 124;
  const statsH = 98;
  const timingH = hasTiming ? 86 : 0;
  const rowCount = Math.ceil(highlights.length / 2);
  const cardH = 102;
  const cardGap = 14;
  const gridH = rowCount > 0 ? rowCount * cardH + (rowCount - 1) * cardGap : 0;
  const footerH = 44;
  const height =
    pad +
    headerH +
    20 +
    statsH +
    (hasTiming ? 18 + timingH : 0) +
    46 +
    gridH +
    26 +
    footerH +
    pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  let y = pad;

  // Header panel
  roundRect(ctx, pad, y, width - pad * 2, headerH, 22);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = pal.accent;
  ctx.font = `800 15px ${FONT_MONO}`;
  ctx.fillText('ARCADE SESSION RECAP', pad + 28, y + 36);

  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 34px ${FONT_SANS}`;
  ctx.fillText(session.label, pad + 28, y + 78);

  const subParts = [`${session.playCount} track${session.playCount === 1 ? '' : 's'}`];
  if (session.newRecordCount > 0) subParts.push(`${session.newRecordCount} New Record`);
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 16px ${FONT_SANS}`;
  ctx.fillText(subParts.join('  •  '), pad + 28, y + 105);

  if (options.profile) {
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 24px ${FONT_SANS}`;
    ctx.fillText(options.profile.name, width - pad - 28, y + 58);

    ctx.fillStyle = pal.accent;
    ctx.font = `800 20px ${FONT_MONO}`;
    ctx.fillText(`${options.profile.rating.toLocaleString()} RT`, width - pad - 28, y + 92);
    ctx.textAlign = 'left';
  }

  y += headerH + 20;

  // 4 KPI Cards
  const kpiGap = 16;
  const kpiW = (width - pad * 2 - kpiGap * 3) / 4;
  const sssPlusCount = session.records.filter((r) => r.achievement >= 100.5).length;
  const kpis = [
    { label: 'AVG ACHIEVEMENT', value: `${session.avgAchievement.toFixed(4)}%`, accent: pal.accent },
    { label: 'SSS / SSS+', value: `${session.sssCount} / ${sssPlusCount}`, accent: '#F59E0B' },
    { label: 'FC / AP', value: `${session.fcCount} / ${session.apCount}`, accent: '#22C55E' },
    { label: 'NEW RECORDS', value: String(session.newRecordCount), accent: '#EF4444' },
  ];

  kpis.forEach((k, idx) => {
    const x = pad + idx * (kpiW + kpiGap);
    roundRect(ctx, x, y, kpiW, statsH, 18);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(k.label, x + 20, y + 34);

    ctx.fillStyle = k.accent;
    ctx.font = `800 28px ${FONT_MONO}`;
    ctx.fillText(k.value, x + 20, y + 74);
  });

  y += statsH;

  // Optional Fast/Late Timing Panel
  if (hasTiming && options.timingSummary) {
    y += 18;
    const t = options.timingSummary;
    roundRect(ctx, pad, y, width - pad * 2, timingH, 18);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.fillStyle = '#0EA5E9';
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.fillText(`FAST ${t.totalFast}`, pad + 24, y + 34);

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `700 16px ${FONT_SANS}`;
    ctx.fillText(`Timing Balance • ${t.biasLabel} (${t.loadedCount}/${t.totalCount} tracks)`, width / 2, y + 34);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F43F5E';
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.fillText(`LATE ${t.totalLate}`, width - pad - 24, y + 34);
    ctx.textAlign = 'left';

    const barX = pad + 24;
    const barY = y + 52;
    const barW = width - pad * 2 - 48;
    const barH = 14;
    const fastW = Math.max(4, Math.min(barW - 4, (t.fastPct / 100) * barW));

    ctx.save();
    roundRect(ctx, barX, barY, barW, barH, 7);
    ctx.clip();
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(barX, barY, fastW, barH);
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(barX + fastW, barY, barW - fastW, barH);
    ctx.restore();

    y += timingH;
  }

  // Highlights section title
  y += 32;
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `800 16px ${FONT_SANS}`;
  ctx.fillText(
    highlights.length < session.records.length
      ? `TOP HIGHLIGHTS (${highlights.length} OF ${session.records.length} TRACKS)`
      : `SESSION TRACKS (${highlights.length})`,
    pad,
    y
  );
  y += 14;

  // 2-column track highlight cards
  const colW = (width - pad * 2 - cardGap) / 2;
  highlights.forEach((rec, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = pad + col * (colW + cardGap);
    const cy = y + row * (cardH + cardGap);

    roundRect(ctx, x, cy, colW, cardH, 16);
    ctx.fillStyle = pal.cardBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    const diffColor =
      rec.chartType === 'UTAGE' ? '#EC4899' : DIFFICULTY_META[rec.difficulty]?.color || '#9333EA';

    // Left difficulty accent bar
    roundRect(ctx, x, cy + 12, 5, cardH - 24, 3);
    ctx.fillStyle = diffColor;
    ctx.fill();

    // Jacket artwork
    const jx = x + 16;
    const jy = cy + 15;
    const jSize = 72;
    const assetUrl = toCanvasSafeImageUrl(rec.jacketUrl);
    const img = assetUrl ? imageMap.get(assetUrl) : null;
    ctx.save();
    roundRect(ctx, jx, jy, jSize, jSize, 12);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, jx, jy, jSize, jSize);
    } else {
      ctx.fillStyle = diffColor;
      ctx.fillRect(jx, jy, jSize, jSize);
    }
    ctx.restore();

    // Song title + badges
    const tx = jx + jSize + 14;
    const rightColW = 148;
    const titleMaxW = colW - (tx - x) - rightColW - 12;

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 18px ${FONT_SANS}`;
    ctx.fillText(fitText(ctx, rec.title, titleMaxW), tx, cy + 34);

    // Difficulty + chart type pill text
    const diffShort = rec.chartType === 'UTAGE' ? 'UTAGE' : DIFFICULTY_META[rec.difficulty]?.short || rec.difficulty;
    const metaLine = `${diffShort} ${rec.level}  •  ${rec.chartType}${rec.fc ? `  •  ${rec.fc}` : ''}`;
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillText(fitText(ctx, metaLine, titleMaxW), tx, cy + 60);

    if (rec.isNewRecord) {
      roundRect(ctx, tx, cy + 70, 88, 20, 10);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 11px ${FONT_SANS}`;
      ctx.fillText('NEW RECORD', tx + 8, cy + 84);
    } else {
      ctx.fillStyle = pal.textMuted;
      ctx.font = `600 12px ${FONT_MONO}`;
      ctx.fillText(`DX ${rec.dxScore.toLocaleString()}`, tx, cy + 84);
    }

    // Right side: achievement + rank
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 22px ${FONT_MONO}`;
    ctx.fillText(`${rec.achievement.toFixed(4)}%`, x + colW - 16, cy + 44);

    ctx.fillStyle = rec.rank === 'SSS+' || rec.rank === 'SSS' ? '#F59E0B' : pal.accent;
    ctx.font = `800 16px ${FONT_SANS}`;
    ctx.fillText(rec.rank, x + colW - 16, cy + 74);
    ctx.textAlign = 'left';
  });

  // Footer
  const fy = height - pad - 8;
  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 14px ${FONT_SANS}`;
  ctx.fillText('Generated by Maiterial Net', pad, fy);
  ctx.textAlign = 'right';
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText(new Date().toISOString().slice(0, 10), width - pad, fy);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
  const dataUrl = URL.createObjectURL(blob);

  return { blob, dataUrl, width, height };
}
