import type {
  ClearRank,
  Difficulty,
  FcStatus,
  FsStatus,
  PlayerProfile,
  PlayRecord,
  SongScore,
} from '../types/maimai';
import { DIFFICULTY_META, getDxStarRatio } from './rating';
import { computeJudgementLosses, formatLossCell } from './chartMath';
import {
  computeTotalSongPlays,
  formatPlayCountBadge,
  formatTotalPlaysBadge,
  isPlayedDifficultyRow,
  resolvePlayCardLastPlayed,
  type PlayCardDifficultyRow,
  type PlayCardPlayCount,
} from './playCardStats';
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
  const fontSize = opts?.fontSize ?? 13;
  const h = opts?.height ?? 26;
  const padX = opts?.padX ?? 9;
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
    ctx.font = `800 13px ${FONT_SANS}`;
    const rw = Math.ceil(ctx.measureText(stats.rank).width + 18);
    const rc = getRankColors(ctx, stats.rank, sx, y, rw, pal.accent);
    badges.push({ label: stats.rank, bg: rc.bg, fg: rc.fg });
  }
  const fcC = getFcColor(stats.fc);
  if (fcC && stats.fc) {
    badges.push({ label: stats.fc, bg: fcC.bg, fg: fcC.fg });
  }
  const fsC = getFsColor(stats.fs);
  if (fsC && stats.fs) {
    badges.push({ label: stats.fs, bg: fsC.bg, fg: fsC.fg });
  }
  if (stats.dxStars > 0) {
    badges.push({ label: `★${stats.dxStars}`, bg: '#CA8A04', fg: '#FFFFFF' });
  }
  for (const badge of badges) {
    ctx.font = `800 13px ${FONT_SANS}`;
    const needed = Math.ceil(ctx.measureText(badge.label).width + 18);
    if (sx + needed > maxRight) break;
    sx += drawBadge(ctx, sx, y, badge.label, badge.bg, badge.fg) + 6;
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
  fillColor?: string
) {
  const dxPct = getDxStarRatio(dxScore, dxScoreMax);
  const barH = 9;

  ctx.fillStyle = pal.textSecondary;
  ctx.font = `700 12.5px ${FONT_MONO}`;
  ctx.fillText(`DX SCORE (${dxPct.toFixed(1)}%)`, x, barY - 8);
  ctx.textAlign = 'right';
  ctx.fillText(
    `${dxScore.toLocaleString()} / ${dxScoreMax.toLocaleString()}`,
    x + w,
    barY - 8
  );
  ctx.textAlign = 'left';

  roundRect(ctx, x, barY, w, barH, 4.5);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();
  if (dxPct > 0) {
    roundRect(ctx, x, barY, Math.max(8, (dxPct / 100) * w), barH, 4.5);
    ctx.fillStyle = fillColor || pal.accent;
    ctx.fill();
  }
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  y: number,
  width: number,
  pad: number,
  pal: CardPalette
) {
  const fy = y + 22;
  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 12.5px ${FONT_SANS}`;
  ctx.fillText('Generated by Maiterial Net', pad + 4, fy);
  ctx.textAlign = 'right';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillText(new Date().toISOString().slice(0, 10), width - pad - 4, fy);
  ctx.textAlign = 'left';
}

function collectNotesDesigners(
  rows: PlayCardDifficultyRow[],
  fallbackDesigner?: string
): Array<{ difficulty: Difficulty; color: string; designer: string }> {
  const list: Array<{ difficulty: Difficulty; color: string; designer: string }> = [];
  const preferredOrder: Difficulty[] = ['Expert', 'Master', 'Re:MASTER', 'Advanced', 'Basic'];
  for (const diff of preferredOrder) {
    const row = rows.find((r) => r.difficulty === diff);
    const designer = (row?.noteDesigner || '').trim();
    if (!designer || designer === '-' || designer === '—') continue;
    list.push({
      difficulty: diff,
      color: DIFFICULTY_META[diff]?.color || '#9333EA',
      designer,
    });
    if (list.length >= 2) break;
  }
  if (
    list.length === 0 &&
    fallbackDesigner &&
    fallbackDesigner.trim() &&
    fallbackDesigner.trim() !== '-'
  ) {
    const masterRow = rows.find((r) => r.difficulty === 'Master') || rows[rows.length - 1];
    const diff = masterRow?.difficulty || 'Master';
    list.push({
      difficulty: diff,
      color: DIFFICULTY_META[diff]?.color || '#9333EA',
      designer: fallbackDesigner.trim(),
    });
  }
  return list;
}

async function generateAllDifficultiesPlayCard(
  data: SongScore | PlayRecord,
  options: {
    profile?: PlayerProfile | null;
    theme: B50ThemeId;
    allDifficulties: PlayCardDifficultyRow[];
    totalPlayCount?: number;
    showPlayCount: boolean;
    showLastPlayed: boolean;
  }
): Promise<PlayCardRenderResult> {
  const pal = PALETTES[options.theme];
  const rows = options.allDifficulties;
  const profile = options.profile || null;
  const designers = collectNotesDesigners(rows, data.noteDesigner);
  const totalPlays = computeTotalSongPlays(rows, options.totalPlayCount ?? 0);

  await preloadCanvasCardFonts(
    `${data.title || ''}${data.artist || ''}${profile?.name || ''}${profile?.title || ''}${designers.map((d) => d.designer).join('')}`
  );
  const jacketSrc = toCanvasSafeImageUrl(data.jacketFullUrl || data.jacketUrl);
  const imgMap = jacketSrc ? await preloadImages([jacketSrc], 2) : new Map<string, HTMLImageElement>();
  const jacketImg = jacketSrc ? imgMap.get(jacketSrc) || null : null;

  const width = 920;
  const pad = 24;
  const panelW = width - pad * 2;
  const cardGap = 12;
  const diffGap = 10;

  const jSize = 148;
  const heroBodyBottom = 18 + jSize; // 166
  const hasProfileStrip = Boolean(profile?.name);
  const heroH = hasProfileStrip ? heroBodyBottom + 44 : heroBodyBottom + 18;

  const rowHeights = rows.map((r) => (r.dxScoreMax > 0 ? 148 : 108));
  const rowsTotalH =
    rowHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows.length - 1) * diffGap;

  const footerSpace = 34;
  const height =
    pad +
    heroH +
    (rows.length > 0 ? cardGap + rowsTotalH : 0) +
    footerSpace;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  drawAmbientBackground(ctx, width, height, pal);

  const leftX = pad + 20;
  const rightEdge = pad + panelW - 20;
  let y = pad;

  // Top Panel: Song Info Hero Card (same visual language as single-chart Hero)
  const heroAccent = data.chartType === 'DX' ? '#0284C7' : '#F97316';
  roundRect(ctx, pad, y, panelW, heroH, 20);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  roundRect(ctx, pad, y + 18, 6, heroH - 36, 3);
  ctx.fillStyle = heroAccent;
  ctx.fill();

  const jx = leftX;
  const jy = y + 18;
  ctx.save();
  roundRect(ctx, jx, jy, jSize, jSize, 14);
  ctx.clip();
  if (jacketImg) {
    ctx.drawImage(jacketImg, jx, jy, jSize, jSize);
  } else {
    ctx.fillStyle = heroAccent;
    ctx.fillRect(jx, jy, jSize, jSize);
  }
  ctx.restore();
  roundRect(ctx, jx, jy, jSize, jSize, 14);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const tx = jx + jSize + 20;
  const maxTextW = rightEdge - tx;

  // Row 1: Chart Type + Version on left; Total Song Plays pill anchored top-right
  let topRightLimit = rightEdge;
  if (options.showPlayCount && totalPlays > 0) {
    const totalLabel = formatTotalPlaysBadge(totalPlays, false);
    if (totalLabel) {
      ctx.font = `800 13px ${FONT_SANS}`;
      const badgeW = Math.ceil(ctx.measureText(totalLabel).width + 18);
      const pillX = rightEdge - badgeW;
      drawBadge(ctx, pillX, y + 18, totalLabel, pal.cardBg, pal.textPrimary);
      topRightLimit = pillX - 8;
    }
  }

  let bx = tx;
  bx += drawBadge(ctx, bx, y + 18, data.chartType, heroAccent, '#FFFFFF') + 8;
  if (data.version) {
    ctx.font = `800 13px ${FONT_SANS}`;
    const vText = fitText(ctx, data.version, Math.max(0, topRightLimit - bx - 18));
    if (vText) {
      drawBadge(ctx, bx, y + 18, vText, pal.cardBg, pal.textSecondary);
    }
  }

  // Row 2: Song Title
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 28px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, data.title, maxTextW), tx, y + 78);

  // Row 3: Artist • BPM • Genre
  const subParts = [data.artist || ('genre' in data ? data.genre : '')];
  if (data.bpm) subParts.push(`${data.bpm} BPM`);
  if ('genre' in data && data.genre && data.genre !== data.artist) subParts.push(data.genre);
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 15px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, subParts.filter(Boolean).join('  •  '), maxTextW), tx, y + 104);

  // Row 4: Compact color-coded Notes Designers (aligned with jacket bottom)
  if (designers.length > 0) {
    let dx = tx;
    const dy = y + 144;
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CHARTER', tx, dy - 16);

    for (let i = 0; i < designers.length; i++) {
      const d = designers[i];
      const tag = `${d.difficulty === 'Re:MASTER' ? 'Re:M' : d.difficulty.slice(0, 3).toUpperCase()} `;
      ctx.font = `800 12.5px ${FONT_SANS}`;
      const tagW = ctx.measureText(tag).width;
      const remain = rightEdge - dx - tagW - (i < designers.length - 1 ? 16 : 0);
      if (remain < 40) break;

      ctx.fillStyle = d.color;
      ctx.fillText(tag, dx, dy);
      dx += tagW;

      ctx.fillStyle = pal.textPrimary;
      ctx.font = `600 13px ${FONT_SANS}`;
      const slotMax =
        i < designers.length - 1 ? Math.min(remain, Math.floor(maxTextW * 0.48)) : remain;
      const nameStr = fitText(ctx, d.designer, slotMax);
      ctx.fillText(nameStr, dx, dy);
      dx += ctx.measureText(nameStr).width;

      if (i < designers.length - 1) {
        ctx.fillStyle = pal.textMuted;
        ctx.fillText('  •  ', dx, dy);
        dx += ctx.measureText('  •  ').width;
      }
    }
  }

  // Bottom hairline player strip inside Song Info card (matches single-chart metadata strip)
  if (hasProfileStrip && profile) {
    const divY = y + heroBodyBottom + 12;
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, divY);
    ctx.lineTo(rightEdge, divY);
    ctx.stroke();

    const metaY = divY + 21;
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

  y += heroH;

  // Stacked Difficulty Score Cards (exact same score style as Single-Difficulty card)
  rows.forEach((row, idx) => {
    y += idx === 0 ? cardGap : diffGap;
    const cardH = rowHeights[idx];
    const diffMeta = DIFFICULTY_META[row.difficulty] || DIFFICULTY_META.Master;
    const diffColor = diffMeta.color;

    roundRect(ctx, pad, y, panelW, cardH, 18);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Left vertical difficulty accent bar (matching Single-Difficulty card)
    roundRect(ctx, pad, y + 15, 6, cardH - 30, 3);
    ctx.fillStyle = diffColor;
    ctx.fill();

    // Row 1: Difficulty + Level + CC on left; Last Played + Play Count pill anchored right
    let rbx = leftX;
    const diffLabel = `${row.difficulty.toUpperCase()} ${row.level}`;
    rbx += drawBadge(ctx, rbx, y + 16, diffLabel, diffColor, '#FFFFFF') + 8;
    if (row.levelValue > 0) {
      rbx +=
        drawBadge(
          ctx,
          rbx,
          y + 16,
          `CC ${row.levelValue.toFixed(1)}`,
          pal.cardBg,
          pal.textSecondary
        ) + 8;
    }

    let rightCursor = rightEdge;
    if (options.showPlayCount && typeof row.playCount === 'number' && row.playCount > 0) {
      const playLabel = formatPlayCountBadge({ chart: row.playCount }, false);
      if (playLabel) {
        ctx.font = `800 13px ${FONT_SANS}`;
        const pw = Math.ceil(ctx.measureText(playLabel).width + 18);
        const px = rightEdge - pw;
        drawBadge(ctx, px, y + 16, playLabel, pal.cardBg, pal.textPrimary);
        rightCursor = px - 12;
      }
    }

    if (options.showLastPlayed && row.lastPlayedAt) {
      const lpText = `Last played ${row.lastPlayedAt}`;
      const lpAvail = rightCursor - rbx - 8;
      if (lpAvail > 80) {
        ctx.textAlign = 'right';
        ctx.fillStyle = pal.textMuted;
        ctx.font = `600 13px ${FONT_MONO}`;
        ctx.fillText(fitText(ctx, lpText, lpAvail), rightCursor, y + 33);
        ctx.textAlign = 'left';
      }
    }

    // Row 2: Achievement % + Rank/FC/FS/DX Stars inline + DX Rating right-aligned
    const achText = `${row.achievement.toFixed(4)}%`;
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 36px ${FONT_MONO}`;
    const achW = ctx.measureText(achText).width;
    ctx.fillText(achText, leftX, y + 88);

    const ratingText = `${row.rating}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 10.5px ${FONT_SANS}`;
    ctx.fillText('DX RATING', rightEdge, y + 58);
    ctx.fillStyle = pal.accent;
    ctx.font = `800 32px ${FONT_MONO}`;
    const ratingW = ctx.measureText(ratingText).width;
    ctx.fillText(ratingText, rightEdge, y + 88);
    ctx.textAlign = 'left';

    const badgeStart = leftX + Math.ceil(achW) + 14;
    const badgeMaxRight = rightEdge - Math.max(Math.ceil(ratingW), 68) - 12;
    drawScoreBadgesInline(ctx, badgeStart, y + 62, badgeMaxRight, pal, row);

    // Row 3: Inline DX Score progress bar (identical to Single-Difficulty card)
    if (row.dxScoreMax > 0) {
      drawInlineDxScoreBar(
        ctx,
        leftX,
        y + 123,
        rightEdge - leftX,
        row.dxScore,
        row.dxScoreMax,
        pal,
        diffColor
      );
    }

    y += cardH;
  });

  drawFooter(ctx, y, width, pad, pal);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
  const dataUrl = URL.createObjectURL(blob);

  return { blob, dataUrl, width, height };
}

export async function generatePlayCardImage(
  data: SongScore | PlayRecord,
  options: {
    record?: PlayRecord | null;
    profile?: PlayerProfile | null;
    theme: B50ThemeId;
    mode?: 'single' | 'all-difficulties';
    playCount?: PlayCardPlayCount | null;
    lastPlayedAt?: string;
    allDifficulties?: PlayCardDifficultyRow[];
    totalPlayCount?: number;
    showPlayCount?: boolean;
    showLastPlayed?: boolean;
  }
): Promise<PlayCardRenderResult> {
  const playedAllDifficulties =
    options.allDifficulties ? options.allDifficulties.filter(isPlayedDifficultyRow) : [];
  if (
    options.mode === 'all-difficulties' &&
    data.chartType !== 'UTAGE' &&
    playedAllDifficulties.length > 0
  ) {
    return generateAllDifficultiesPlayCard(data, {
      profile: options.profile,
      theme: options.theme,
      allDifficulties: playedAllDifficulties,
      totalPlayCount: options.totalPlayCount,
      showPlayCount: options.showPlayCount ?? true,
      showLastPlayed: options.showLastPlayed ?? true,
    });
  }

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
  const hasDxBar = data.dxScoreMax > 0;

  // Assemble bottom metadata strip up front so canvas height matches exact rendered content
  const metaLeftParts: string[] = [];
  if (options.profile?.name) metaLeftParts.push(options.profile.name);
  if (record?.playedAt) metaLeftParts.push(`Track ${record.trackNumber} • ${record.playedAt}`);
  const resolvedLastPlayed = resolvePlayCardLastPlayed({
    recordPlayedAt: record?.playedAt,
    lastPlayedAt: options.lastPlayedAt,
  });
  if (resolvedLastPlayed) metaLeftParts.push(`Last played ${resolvedLastPlayed}`);

  const metaRightParts: string[] = [];
  if (record?.maxCombo) metaRightParts.push(`COMBO ${record.maxCombo.replace(/\s+/g, '')}`);
  if (record?.maxSync) metaRightParts.push(`SYNC ${record.maxSync.replace(/\s+/g, '')}`);
  const hasMetaStrip = metaLeftParts.length > 0 || metaRightParts.length > 0;

  await preloadCanvasCardFonts(
    `${data.title || ''}${data.artist || ''}${options.profile?.name || ''}${data.utageType || ''}`
  );
  const jacketSrc = toCanvasSafeImageUrl(data.jacketFullUrl || data.jacketUrl);
  const imgMap = jacketSrc ? await preloadImages([jacketSrc], 2) : new Map<string, HTMLImageElement>();
  const jacketImg = jacketSrc ? imgMap.get(jacketSrc) || null : null;

  const width = 920;
  const pad = 24;
  const panelW = width - pad * 2;
  const cardGap = 12;

  const jSize = hasDxBar ? 204 : 172;
  const heroBodyBottom = 20 + jSize;
  const heroH = hasMetaStrip ? heroBodyBottom + 44 : heroBodyBottom + 20;

  const hasBreakdown = Boolean(judgements || hasTiming);
  const rowH = 42;
  const judgeHeaderH = 60;
  const timingSectionH = 64;
  let breakdownH = 0;
  if (judgements && hasTiming) {
    breakdownH = judgeHeaderH + judgements.length * rowH + 10 + timingSectionH;
  } else if (judgements) {
    breakdownH = judgeHeaderH + judgements.length * rowH + 12;
  } else if (hasTiming) {
    breakdownH = timingSectionH + 8;
  }

  const footerSpace = 34;
  const height =
    pad +
    heroH +
    (hasBreakdown ? cardGap + breakdownH : 0) +
    footerSpace;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  drawAmbientBackground(ctx, width, height, pal);

  const diffColor =
    data.chartType === 'UTAGE' ? '#EC4899' : DIFFICULTY_META[data.difficulty]?.color || '#9333EA';

  let y = pad;

  // Unified Hero + Score card
  roundRect(ctx, pad, y, panelW, heroH, 20);
  ctx.fillStyle = pal.panelBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Left difficulty accent bar
  roundRect(ctx, pad, y + 18, 6, heroH - 36, 3);
  ctx.fillStyle = diffColor;
  ctx.fill();

  // Jacket artwork
  const jx = pad + 20;
  const jy = y + 20;
  ctx.save();
  roundRect(ctx, jx, jy, jSize, jSize, 14);
  ctx.clip();
  if (jacketImg) {
    ctx.drawImage(jacketImg, jx, jy, jSize, jSize);
  } else {
    ctx.fillStyle = diffColor;
    ctx.fillRect(jx, jy, jSize, jSize);
  }
  ctx.restore();
  roundRect(ctx, jx, jy, jSize, jSize, 14);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const tx = jx + jSize + 20;
  const rightEdge = pad + panelW - 20;
  const maxTextW = rightEdge - tx;

  // Row 1: Diff + ChartType + CC on left; Play Count pill anchored top-right
  let bx = tx;
  const diffLabel =
    data.chartType === 'UTAGE'
      ? `UTAGE ${data.level}`
      : `${data.difficulty.toUpperCase()} ${data.level}`;
  bx += drawBadge(ctx, bx, y + 20, diffLabel, diffColor, '#FFFFFF') + 8;
  bx +=
    drawBadge(
      ctx,
      bx,
      y + 20,
      data.chartType,
      data.chartType === 'DX' ? '#0284C7' : data.chartType === 'STD' ? '#F97316' : '#EC4899',
      '#FFFFFF'
    ) + 8;
  if (data.chartType !== 'UTAGE' && data.levelValue > 0) {
    bx +=
      drawBadge(ctx, bx, y + 20, `CC ${data.levelValue.toFixed(1)}`, pal.cardBg, pal.textSecondary) +
      8;
  }

  const fullPlayBadge = formatPlayCountBadge(options.playCount, false);
  if (fullPlayBadge) {
    const availW = rightEdge - bx;
    ctx.font = `800 13px ${FONT_SANS}`;
    let playBadge = fullPlayBadge;
    if (ctx.measureText(playBadge).width + 18 > availW) {
      playBadge = formatPlayCountBadge(options.playCount, true) || fullPlayBadge;
    }
    const badgeW = Math.ceil(ctx.measureText(playBadge).width + 18);
    if (badgeW <= availW) {
      drawBadge(ctx, rightEdge - badgeW, y + 20, playBadge, pal.cardBg, pal.textPrimary);
    }
  }

  // Row 2: Song Title
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 28px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, data.title, maxTextW), tx, y + 80);

  // Row 3: Artist • BPM • Version
  const subParts = [data.artist || ('genre' in data ? data.genre : '')];
  if (data.bpm) subParts.push(`${data.bpm} BPM`);
  if (data.version) subParts.push(data.version);
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 15px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, subParts.filter(Boolean).join('  •  '), maxTextW), tx, y + 104);

  // Subtle horizontal divider separating title from score block
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tx, y + 118);
  ctx.lineTo(rightEdge, y + 118);
  ctx.stroke();

  // Row 4: Achievement % + optional NEW RECORD pill beside label + Rank/FC/FS/Stars + DX Rating
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 11px ${FONT_SANS}`;
  const achLabel = 'ACHIEVEMENT';
  ctx.fillText(achLabel, tx, y + 137);
  if (record?.isNewRecord) {
    const nrX = tx + Math.ceil(ctx.measureText(achLabel).width) + 10;
    const nrLabel = 'NEW RECORD';
    ctx.font = `800 10px ${FONT_SANS}`;
    const nrW = Math.ceil(ctx.measureText(nrLabel).width + 14);
    const nrGrad = ctx.createLinearGradient(nrX, y + 124, nrX + nrW, y + 142);
    nrGrad.addColorStop(0, '#F59E0B');
    nrGrad.addColorStop(1, '#EF4444');
    drawBadge(ctx, nrX, y + 124, nrLabel, nrGrad, '#FFFFFF', {
      fontSize: 10,
      height: 18,
      padX: 7,
    });
  }

  const achText = `${data.achievement.toFixed(4)}%`;
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 40px ${FONT_MONO}`;
  const achW = ctx.measureText(achText).width;
  ctx.fillText(achText, tx, y + 178);

  // DX Rating right-aligned
  const ratingText = data.chartType === 'UTAGE' ? '—' : `${data.rating}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillText('DX RATING', rightEdge, y + 137);
  ctx.fillStyle = pal.accent;
  ctx.font = `800 36px ${FONT_MONO}`;
  const ratingW = ctx.measureText(ratingText).width;
  ctx.fillText(ratingText, rightEdge, y + 176);
  ctx.textAlign = 'left';

  // Rank / FC / FS / DX Stars anchored directly after Achievement %
  const sx = tx + Math.ceil(achW) + 14;
  const badgeMaxRight = rightEdge - Math.max(Math.ceil(ratingW), 70) - 12;
  drawScoreBadgesInline(ctx, sx, y + 150, badgeMaxRight, pal, data);

  // Row 5: Inline DX Score progress bar (aligned with jacket bottom)
  if (hasDxBar) {
    drawInlineDxScoreBar(ctx, tx, y + 213, maxTextW, data.dxScore, data.dxScoreMax, pal);
  }

  // Row 6: Full-width bottom metadata strip inside the unified card
  if (hasMetaStrip) {
    const divY = y + heroBodyBottom + 12;
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(jx, divY);
    ctx.lineTo(rightEdge, divY);
    ctx.stroke();

    const metaY = divY + 21;
    const rightMetaText = metaRightParts.join('  •  ');
    let rightMetaW = 0;
    if (rightMetaText) {
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `700 12.5px ${FONT_MONO}`;
      rightMetaW = Math.ceil(ctx.measureText(rightMetaText).width);
      ctx.fillText(rightMetaText, rightEdge, metaY);
      ctx.textAlign = 'left';
    }

    const leftMetaText = metaLeftParts.join('  •  ');
    if (leftMetaText) {
      const leftAvailW = rightMetaW > 0 ? rightEdge - jx - rightMetaW - 16 : rightEdge - jx;
      ctx.fillStyle = pal.textMuted;
      ctx.font = `600 13px ${FONT_MONO}`;
      ctx.fillText(fitText(ctx, leftMetaText, leftAvailW), jx, metaY);
    }
  }

  y += heroH;

  // Compact unified Breakdown Card (Judgements + integrated Fast/Late Timing Balance)
  if (hasBreakdown) {
    y += cardGap;
    roundRect(ctx, pad, y, panelW, breakdownH, 18);
    ctx.fillStyle = pal.panelBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    let innerY = y;

    if (judgements) {
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 14.5px ${FONT_SANS}`;
      ctx.fillText('NOTE JUDGEMENT BREAKDOWN', jx, innerY + 28);
      if (lossBreakdown) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#EF4444';
        ctx.font = `800 13.5px ${FONT_MONO}`;
        ctx.fillText(
          `TOTAL LOST -${lossBreakdown.totalLost.toFixed(4)}%`,
          rightEdge,
          innerY + 28
        );
        ctx.textAlign = 'left';
      }

      const colX = [jx, 265, 395, 525, 640, 745, rightEdge];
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
        ctx.font = `800 12.5px ${FONT_SANS}`;
        ctx.fillText(h.label, colX[i], innerY + 51);
      });

      judgements.forEach((row, idx) => {
        const rowTop = innerY + judgeHeaderH + idx * rowH;
        const ry = rowTop + 19;
        const rl = lossBreakdown?.rows[row.type];

        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(jx, rowTop);
        ctx.lineTo(rightEdge, rowTop);
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 15.5px ${FONT_SANS}`;
        ctx.fillText(row.type, colX[0], ry);
        if (rl) {
          ctx.fillStyle = pal.textMuted;
          ctx.font = `600 11px ${FONT_MONO}`;
          ctx.fillText(`(${rl.weightPct.toFixed(2)}%)`, colX[0], ry + 14);
        }

        const drawCell = (ci: number, val: number, sub?: string, subColor = '#EF4444') => {
          ctx.textAlign = 'right';
          ctx.fillStyle = pal.textPrimary;
          ctx.font = `700 16px ${FONT_MONO}`;
          ctx.fillText(String(val), colX[ci], ry);
          if (sub) {
            ctx.fillStyle = subColor;
            ctx.font = `700 11px ${FONT_MONO}`;
            ctx.fillText(sub, colX[ci], ry + 14);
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
        ctx.font = `800 14.5px ${FONT_MONO}`;
        ctx.fillText(rowLost || '0%', colX[6], ry);
      });

      ctx.textAlign = 'left';
      innerY += judgeHeaderH + judgements.length * rowH;
    }

    if (hasTiming && record) {
      if (judgements) {
        innerY += 8;
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(jx, innerY);
        ctx.lineTo(rightEdge, innerY);
        ctx.stroke();
      } else {
        innerY += 4;
      }

      const fast = record.fastCount || 0;
      const late = record.lateCount || 0;
      const fastPct = (fast / (fast + late)) * 100;

      ctx.fillStyle = '#0EA5E9';
      ctx.font = `800 14.5px ${FONT_MONO}`;
      ctx.fillText(`FAST ${fast}`, jx, innerY + 25);

      ctx.textAlign = 'center';
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `700 13.5px ${FONT_SANS}`;
      ctx.fillText(
        `Timing Balance (${Math.round(fastPct)}% Fast / ${Math.round(100 - fastPct)}% Late)`,
        width / 2,
        innerY + 25
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#F43F5E';
      ctx.font = `800 14.5px ${FONT_MONO}`;
      ctx.fillText(`LATE ${late}`, rightEdge, innerY + 25);
      ctx.textAlign = 'left';

      const barY = innerY + 38;
      const barW = rightEdge - jx;
      const barH = 10;
      const fastW = Math.max(4, Math.min(barW - 4, (fastPct / 100) * barW));
      ctx.save();
      roundRect(ctx, jx, barY, barW, barH, 5);
      ctx.clip();
      ctx.fillStyle = '#0EA5E9';
      ctx.fillRect(jx, barY, fastW, barH);
      ctx.fillStyle = '#F43F5E';
      ctx.fillRect(jx + fastW, barY, barW - fastW, barH);
      ctx.restore();
    }

    y += breakdownH;
  }

  drawFooter(ctx, y, width, pad, pal);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
  const dataUrl = URL.createObjectURL(blob);

  return { blob, dataUrl, width, height };
}
