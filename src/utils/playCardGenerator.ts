import type { PlayerProfile, PlayRecord, SongScore } from '../types/maimai';
import { DIFFICULTY_META, getDxStarRatio } from './rating';
import { computeJudgementLosses, formatLossCell } from './chartMath';
import {
  CARD_FONT_NUM,
  CARD_FONT_SANS,
  preloadCanvasCardFonts,
  preloadImages,
  toCanvasSafeImageUrl,
  type B50ThemeId,
} from './b50ImageGenerator';

export interface PlayCardRenderResult {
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
  bg: string,
  fg: string
): number {
  ctx.font = `800 15px ${FONT_SANS}`;
  const tw = ctx.measureText(text).width;
  const w = tw + 22;
  const h = 30;
  roundRect(ctx, x, y, w, h, 15);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(text, x + 11, y + 20);
  return w;
}

export async function generatePlayCardImage(
  data: SongScore | PlayRecord,
  options: {
    record?: PlayRecord | null;
    profile?: PlayerProfile | null;
    theme: B50ThemeId;
  }
): Promise<PlayCardRenderResult> {
  const pal = PALETTES[options.theme];
  const record = options.record || null;
  const judgements = record?.judgements && record.judgements.length > 0 ? record.judgements : null;
  const lossBreakdown = judgements ? computeJudgementLosses(judgements, data.achievement) : null;
  const hasTiming = Boolean(
    record &&
      typeof record.fastCount === 'number' &&
      typeof record.lateCount === 'number' &&
      record.fastCount + record.lateCount > 0
  );

  await preloadCanvasCardFonts(
    `${data.title || ''}${data.artist || ''}${options.profile?.name || ''}${data.utageType || ''}`
  );
  const jacketSrc = toCanvasSafeImageUrl(data.jacketFullUrl || data.jacketUrl);
  const imgMap = jacketSrc ? await preloadImages([jacketSrc], 2) : new Map<string, HTMLImageElement>();
  const jacketImg = jacketSrc ? imgMap.get(jacketSrc) || null : null;

  const width = 1080;
  const pad = 42;
  const heroH = 248;
  const scoreH = data.dxScoreMax > 0 ? 182 : 132;
  const judgeH = judgements ? 96 + judgements.length * 52 : 0;
  const timingH = hasTiming ? 86 : 0;
  const footerH = 40;
  const height =
    pad +
    heroH +
    18 +
    scoreH +
    (judgements ? 18 + judgeH : 0) +
    (hasTiming ? 18 + timingH : 0) +
    22 +
    footerH +
    pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const diffColor =
    data.chartType === 'UTAGE' ? '#EC4899' : DIFFICULTY_META[data.difficulty]?.color || '#9333EA';

  let y = pad;

  // Hero card
  roundRect(ctx, pad, y, width - pad * 2, heroH, 24);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left accent bar
  roundRect(ctx, pad, y + 22, 7, heroH - 44, 4);
  ctx.fillStyle = diffColor;
  ctx.fill();

  // Jacket
  const jx = pad + 28;
  const jy = y + 24;
  const jSize = 200;
  ctx.save();
  roundRect(ctx, jx, jy, jSize, jSize, 18);
  ctx.clip();
  if (jacketImg) {
    ctx.drawImage(jacketImg, jx, jy, jSize, jSize);
  } else {
    ctx.fillStyle = diffColor;
    ctx.fillRect(jx, jy, jSize, jSize);
  }
  ctx.restore();

  const tx = jx + jSize + 28;
  const maxTextW = width - pad - 28 - tx;

  // Diff + chartType + CC badges
  let bx = tx;
  const diffLabel =
    data.chartType === 'UTAGE'
      ? `UTAGE ${data.level}`
      : `${data.difficulty.toUpperCase()} ${data.level}`;
  bx += drawBadge(ctx, bx, y + 28, diffLabel, diffColor, '#FFFFFF') + 10;
  bx +=
    drawBadge(
      ctx,
      bx,
      y + 28,
      data.chartType,
      data.chartType === 'DX' ? '#0284C7' : data.chartType === 'STD' ? '#F97316' : '#EC4899',
      '#FFFFFF'
    ) + 10;
  if (data.chartType !== 'UTAGE' && data.levelValue > 0) {
    drawBadge(ctx, bx, y + 28, `CC ${data.levelValue.toFixed(1)}`, pal.cardBg, pal.textSecondary);
  }

  // Song title
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 34px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, data.title, maxTextW), tx, y + 106);

  // Artist & metadata
  const subParts = [data.artist || ('genre' in data ? data.genre : '')];
  if (data.bpm) subParts.push(`${data.bpm} BPM`);
  if (data.version) subParts.push(data.version);
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, subParts.filter(Boolean).join('  •  '), maxTextW), tx, y + 142);

  // Player / timestamp footer inside hero
  const metaRight: string[] = [];
  if (options.profile?.name) metaRight.push(options.profile.name);
  if (record?.playedAt) metaRight.push(`Track ${record.trackNumber} • ${record.playedAt}`);
  if (metaRight.length > 0) {
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.fillText(fitText(ctx, metaRight.join('  •  '), maxTextW), tx, y + 206);
  }

  y += heroH + 18;

  // Score summary card
  roundRect(ctx, pad, y, width - pad * 2, scoreH, 22);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();

  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 14px ${FONT_SANS}`;
  ctx.fillText('ACHIEVEMENT', pad + 28, y + 34);

  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 54px ${FONT_MONO}`;
  ctx.fillText(`${data.achievement.toFixed(4)}%`, pad + 28, y + 92);

  // Rank / FC / FS / DX Stars badges
  let sx = pad + 420;
  sx += drawBadge(
    ctx,
    sx,
    y + 58,
    data.rank,
    data.rank === 'SSS+' || data.rank === 'SSS' ? '#F59E0B' : pal.accent,
    '#FFFFFF'
  ) + 10;
  if (data.fc) {
    sx +=
      drawBadge(
        ctx,
        sx,
        y + 58,
        data.fc,
        data.fc === 'AP' || data.fc === 'AP+' ? '#F59E0B' : '#16A34A',
        '#FFFFFF'
      ) + 10;
  }
  if (data.fs) {
    sx += drawBadge(ctx, sx, y + 58, data.fs, '#0284C7', '#FFFFFF') + 10;
  }
  if (data.dxStars > 0) {
    drawBadge(ctx, sx, y + 58, `★${data.dxStars}`, '#CA8A04', '#FFFFFF');
  }

  // DX Rating on right
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 14px ${FONT_SANS}`;
  ctx.fillText('DX RATING', width - pad - 28, y + 34);
  ctx.fillStyle = pal.accent;
  ctx.font = `800 42px ${FONT_MONO}`;
  ctx.fillText(data.chartType === 'UTAGE' ? '—' : `${data.rating}`, width - pad - 28, y + 86);
  ctx.textAlign = 'left';

  if (data.dxScoreMax > 0) {
    const dxPct = getDxStarRatio(data.dxScore, data.dxScoreMax);
    const barX = pad + 28;
    const barY = y + 138;
    const barW = width - pad * 2 - 56;
    const barH = 12;

    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.fillText(`DX SCORE (${dxPct.toFixed(1)}%)`, barX, barY - 10);
    ctx.textAlign = 'right';
    ctx.fillText(
      `${data.dxScore.toLocaleString()} / ${data.dxScoreMax.toLocaleString()}`,
      barX + barW,
      barY - 10
    );
    ctx.textAlign = 'left';

    roundRect(ctx, barX, barY, barW, barH, 6);
    ctx.fillStyle = pal.cardBg;
    ctx.fill();
    roundRect(ctx, barX, barY, Math.max(8, (dxPct / 100) * barW), barH, 6);
    ctx.fillStyle = pal.accent;
    ctx.fill();
  }

  y += scoreH;

  // Judgement table (for recent plays)
  if (judgements) {
    y += 18;
    roundRect(ctx, pad, y, width - pad * 2, judgeH, 22);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 18px ${FONT_SANS}`;
    ctx.fillText('NOTE JUDGEMENT BREAKDOWN', pad + 28, y + 36);
    if (lossBreakdown) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#EF4444';
      ctx.font = `800 15px ${FONT_MONO}`;
      ctx.fillText(
        `TOTAL LOST -${lossBreakdown.totalLost.toFixed(4)}%`,
        width - pad - 28,
        y + 36
      );
      ctx.textAlign = 'left';
    }

    const colX = [pad + 28, pad + 230, pad + 370, pad + 510, pad + 650, pad + 780, width - pad - 28];
    const headers = [
      { label: 'TYPE', color: pal.textMuted, align: 'left' as const },
      { label: 'CRIT', color: '#F59E0B', align: 'right' as const },
      { label: 'PERF', color: '#FB923C', align: 'right' as const },
      { label: 'GRT', color: '#EC4899', align: 'right' as const },
      { label: 'GOOD', color: '#22C55E', align: 'right' as const },
      { label: 'MISS', color: '#94A3B8', align: 'right' as const },
      { label: 'LOST', color: '#EF4444', align: 'right' as const },
    ];

    headers.forEach((h, i) => {
      ctx.textAlign = h.align;
      ctx.fillStyle = h.color;
      ctx.font = `800 14px ${FONT_SANS}`;
      ctx.fillText(h.label, colX[i], y + 68);
    });

    judgements.forEach((row, idx) => {
      const ry = y + 106 + idx * 52;
      const rl = lossBreakdown?.rows[row.type];

      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad + 24, ry - 26);
      ctx.lineTo(width - pad - 24, ry - 26);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `700 17px ${FONT_SANS}`;
      ctx.fillText(row.type, colX[0], ry);
      if (rl) {
        ctx.fillStyle = pal.textMuted;
        ctx.font = `600 12px ${FONT_MONO}`;
        ctx.fillText(`(${rl.weightPct.toFixed(2)}%)`, colX[0], ry + 16);
      }

      const drawCell = (
        ci: number,
        val: number,
        sub?: string,
        subColor = '#EF4444'
      ) => {
        ctx.textAlign = 'right';
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 18px ${FONT_MONO}`;
        ctx.fillText(String(val), colX[ci], ry);
        if (sub) {
          ctx.fillStyle = subColor;
          ctx.font = `700 12px ${FONT_MONO}`;
          ctx.fillText(sub, colX[ci], ry + 16);
        }
      };

      drawCell(1, row.critical);
      const perfSub = rl?.perfectSplit
        ? `(${rl.perfectSplit[0]}-${rl.perfectSplit[1]}) ${formatLossCell(rl.perfect, 2)}`
        : formatLossCell(rl?.perfect, 2);
      drawCell(2, row.perfect, perfSub || undefined);

      const greatSub = rl?.greatSplit
        ? `(${rl.greatSplit[0]}-${rl.greatSplit[1]}-${rl.greatSplit[2]}) ${formatLossCell(rl.great, 2)}`
        : formatLossCell(rl?.great, 2);
      drawCell(3, row.great, greatSub || undefined);

      drawCell(4, row.good, formatLossCell(rl?.good, 2) || undefined);
      drawCell(5, row.miss, formatLossCell(rl?.miss, 2) || undefined);

      ctx.textAlign = 'right';
      const rowLost = formatLossCell(rl?.rowTotal, 4);
      ctx.fillStyle = rowLost ? '#EF4444' : pal.textMuted;
      ctx.font = `800 16px ${FONT_MONO}`;
      ctx.fillText(rowLost || '0%', colX[6], ry);
    });

    ctx.textAlign = 'left';
    y += judgeH;
  }

  // Fast/Late bar
  if (hasTiming && record) {
    y += 18;
    const fast = record.fastCount || 0;
    const late = record.lateCount || 0;
    const fastPct = (fast / (fast + late)) * 100;

    roundRect(ctx, pad, y, width - pad * 2, timingH, 20);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.fillStyle = '#0EA5E9';
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.fillText(`FAST ${fast}`, pad + 28, y + 34);

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(
      `Timing Balance (${Math.round(fastPct)}% Fast / ${Math.round(100 - fastPct)}% Late)`,
      width / 2,
      y + 34
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F43F5E';
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.fillText(`LATE ${late}`, width - pad - 28, y + 34);
    ctx.textAlign = 'left';

    const barX = pad + 28;
    const barY = y + 52;
    const barW = width - pad * 2 - 56;
    const barH = 12;
    const fastW = Math.max(4, Math.min(barW - 4, (fastPct / 100) * barW));
    ctx.save();
    roundRect(ctx, barX, barY, barW, barH, 6);
    ctx.clip();
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(barX, barY, fastW, barH);
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(barX + fastW, barY, barW - fastW, barH);
    ctx.restore();

    y += timingH;
  }

  // Footer
  const fy = height - pad - 6;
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
