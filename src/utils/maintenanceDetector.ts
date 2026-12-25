import type { NewsArticleItem } from '../types/maimai.js';

export type MaintenanceRegion = 'intl' | 'jp';

export interface ActiveMaintenanceInfo {
  kind: 'portal' | 'news' | 'daily';
  title: string;
  detail: string;
  articleId?: string;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
// Official maimai DX International ver. schedule change effective 2026-09-01 00:00 JST
const INTL_NEW_SCHEDULE_START_MS = Date.UTC(2026, 8, 1, 0, 0, 0) - JST_OFFSET_MS;

const RESTORED_RE =
  /\b(?:service\s+(?:is\s+)?(?:restored|resumed)|maintenance\s+(?:has\s+)?(?:ended|completed|finished)|back\s+online|issue\s+(?:has\s+been\s+)?resolved)\b|復旧|メンテナンス終了|再開いたしました/i;

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function toJstParts(date: Date): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  hour: number;
  minute: number;
} {
  const j = new Date(date.getTime() + JST_OFFSET_MS);
  return {
    year: j.getUTCFullYear(),
    month: j.getUTCMonth() + 1,
    day: j.getUTCDate(),
    dayOfWeek: j.getUTCDay(),
    hour: j.getUTCHours(),
    minute: j.getUTCMinutes(),
  };
}

function isoDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isDailySegaMaintenanceWindow(
  now = new Date(),
  region: MaintenanceRegion = 'intl'
): {
  active: boolean;
  minutesRemaining: number;
  windowLabel: string;
} {
  const jst = toJstParts(now);
  const mins = jst.hour * 60 + jst.minute;

  let start = 4 * 60; // 04:00 JST
  let end = 7 * 60; // 07:00 JST
  let windowLabel = '04:00-07:00 JST';

  if (region === 'intl' && now.getTime() >= INTL_NEW_SCHEDULE_START_MS) {
    start = 1 * 60; // 01:00 JST
    if (jst.dayOfWeek === 3) {
      // Wednesday extended maintenance on INTL
      end = 4 * 60; // 04:00 JST
      windowLabel = 'Wed 01:00-04:00 JST';
    } else {
      end = 2 * 60; // 02:00 JST
      windowLabel = '01:00-02:00 JST';
    }
  }

  if (mins >= start && mins < end) {
    return { active: true, minutesRemaining: end - mins, windowLabel };
  }
  return { active: false, minutesRemaining: 0, windowLabel };
}

interface ParsedDateYMD {
  year: number;
  month: number;
  day: number;
}

function inferYear(month: number, ref: Date): number {
  const refJst = toJstParts(ref);
  if (refJst.month === 12 && month === 1) return refJst.year + 1;
  if (refJst.month === 1 && month === 12) return refJst.year - 1;
  return refJst.year;
}

function extractMentionedDates(text: string, refDate: Date): ParsedDateYMD[] {
  const found: ParsedDateYMD[] = [];
  const seen = new Set<string>();
  const add = (year: number, month: number, day: number) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return;
    const key = isoDateKey(year, month, day);
    if (!seen.has(key)) {
      seen.add(key);
      found.push({ year, month, day });
    }
  };

  // YYYY/MM/DD, YYYY-MM-DD, YYYY年MM月DD日
  for (const m of text.matchAll(/(20\d{2})\s*[\/\-年]\s*(\d{1,2})\s*[\/\-月]\s*(\d{1,2})日?/g)) {
    add(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // MM月DD日 (without year)
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    add(inferYear(month, refDate), month, day);
  }

  // English Month DD(, YYYY) e.g. Dec 17, 2026 / December 17th
  for (const m of text.matchAll(
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(20\d{2}))?\b/gi
  )) {
    const month = MONTH_MAP[m[1].slice(0, 3).toLowerCase()];
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : inferYear(month, refDate);
    if (month) add(year, month, day);
  }

  // DD Month (YYYY) e.g. 17 Dec 2026
  for (const m of text.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?(?:,?\s*(20\d{2}))?\b/gi
  )) {
    const day = Number(m[1]);
    const month = MONTH_MAP[m[2].slice(0, 3).toLowerCase()];
    const year = m[3] ? Number(m[3]) : inferYear(month, refDate);
    if (month) add(year, month, day);
  }

  // Standalone MM/DD (avoid matching YYYY/MM already matched)
  for (const m of text.matchAll(/(?<![\d\/\-])(\d{1,2})\/(\d{1,2})(?![\d\/\-])/g)) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    add(inferYear(month, refDate), month, day);
  }

  return found;
}

function parseOffsetHours(tzRaw?: string): number {
  if (!tzRaw) return 9; // default JST
  const upper = tzRaw.toUpperCase().replace(/\s+/g, '');
  if (upper === 'JST') return 9;
  if (upper === 'SGT' || upper === 'HKT' || upper === 'CST') return 8;
  if (upper === 'WIB') return 7;
  const m = upper.match(/(?:UTC|GMT)([+-]\d{1,2})/);
  if (m) return Number(m[1]);
  return 9;
}

function to24Hour(hour: number, ampm?: string): number {
  if (!ampm) return hour;
  const u = ampm.toUpperCase();
  if (u === 'AM') return hour === 12 ? 0 : hour;
  if (u === 'PM') return hour === 12 ? 12 : hour + 12;
  return hour;
}

interface ParsedTimeRange {
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
  offsetHours: number;
  label: string;
}

function extractTimeRange(text: string): ParsedTimeRange | null {
  const re =
    /(\d{1,2}):(\d{2})\s*(AM|PM)?\s*(?:[-–~〜～]|to)\s*(\d{1,2}):(\d{2})\s*(AM|PM)?(?:\s*\(?\s*(JST|SGT|HKT|WIB|(?:UTC|GMT)\s*[+-]\d{1,2})\s*\)?)?/i;
  const m = text.match(re);
  if (!m) return null;

  const sh = to24Hour(Number(m[1]), m[3]);
  const sm = Number(m[2]);
  const eh = to24Hour(Number(m[4]), m[6]);
  const em = Number(m[5]);
  if (sh > 23 || sm > 59 || eh > 29 || em > 59) return null;

  // Check nearby text for timezone hint if not directly after end time
  let tz: string | undefined = m[7];
  if (!tz) {
    const ctx = text.slice(Math.max(0, (m.index ?? 0) - 24), (m.index ?? 0) + m[0].length + 28);
    const tzMatch = ctx.match(/\b(JST|SGT|HKT|WIB|(?:UTC|GMT)\s*[+-]\d{1,2})\b/i);
    tz = tzMatch?.[1];
  }
  const offsetHours = parseOffsetHours(tz);
  const tzLabel = tz ? tz.toUpperCase().replace(/\s+/g, '') : 'JST';
  const label = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}–${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')} ${tzLabel}`;
  return { startHour: sh, startMin: sm, endHour: eh, endMin: em, offsetHours, label };
}

function parseItemTimeMs(item: NewsArticleItem): number {
  const t = Date.parse(item.publishedAt || item.dateLabel || '');
  return Number.isFinite(t) ? t : 0;
}

/**
 * Check if any live portal notice or recent news maintenance post applies to `now`.
 */
export function detectActiveNewsMaintenance(
  items: NewsArticleItem[],
  now = new Date()
): ActiveMaintenanceInfo | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  // 1. Live portal maintenance banner scraped directly from maimaidx-eng.com
  const portalNotice = items.find((i) => i.id.startsWith('maint-'));
  if (portalNotice) {
    return {
      kind: 'portal',
      title: 'Official SEGA NET Maintenance Notice',
      detail: portalNotice.title,
      articleId: portalNotice.id,
    };
  }

  const nowMs = now.getTime();
  const nowJst = toJstParts(now);
  const todayJstKey = isoDateKey(nowJst.year, nowJst.month, nowJst.day);
  const todayLocalKey = isoDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());

  // Track newest "Service Restored" post timestamp so old outages don't trigger after recovery
  let latestRestoredMs = 0;
  for (const item of items) {
    const fullText = `${item.title} ${item.summary || ''} ${(item.paragraphs || []).join(' ')}`;
    if (RESTORED_RE.test(fullText)) {
      const ts = parseItemTimeMs(item);
      if (ts > latestRestoredMs) latestRestoredMs = ts;
    }
  }

  const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
  for (const item of items) {
    if (!item.isMaintenance) continue;
    const itemMs = parseItemTimeMs(item);
    if (itemMs > 0 && nowMs - itemMs > maxAgeMs) continue;
    if (itemMs > 0 && latestRestoredMs > itemMs) continue;

    const fullText = `${item.title}\n${item.summary || ''}\n${(item.paragraphs || []).join('\n')}`;
    if (RESTORED_RE.test(fullText)) continue;

    const refDate = itemMs > 0 ? new Date(itemMs) : now;
    const dates = extractMentionedDates(fullText, refDate);
    const timeRange = extractTimeRange(fullText);

    if (dates.length > 0 && timeRange) {
      const tzOffsetMs = timeRange.offsetHours * 60 * 60 * 1000;
      for (const d of dates) {
        const dayUtcBase = Date.UTC(d.year, d.month - 1, d.day, 0, 0, 0) - tzOffsetMs;
        const startMs = dayUtcBase + (timeRange.startHour * 60 + timeRange.startMin) * 60 * 1000;
        let endMs = dayUtcBase + (timeRange.endHour * 60 + timeRange.endMin) * 60 * 1000;
        if (endMs <= startMs) endMs += 24 * 60 * 60 * 1000;

        // 15m pre-buffer and 30m post-buffer to catch early cutoff or slight extension
        if (nowMs >= startMs - 15 * 60 * 1000 && nowMs <= endMs + 30 * 60 * 1000) {
          return {
            kind: 'news',
            title: 'Scheduled Maintenance Detected from News',
            detail: `${item.title} (${isoDateKey(d.year, d.month, d.day)} ${timeRange.label})`,
            articleId: item.id,
          };
        }
      }
      continue;
    }

    if (dates.length > 0) {
      const matchesToday = dates.some((d) => {
        const key = isoDateKey(d.year, d.month, d.day);
        return key === todayJstKey || key === todayLocalKey;
      });
      if (matchesToday) {
        return {
          kind: 'news',
          title: 'Maintenance Announced Today in News',
          detail: item.title,
          articleId: item.id,
        };
      }
      continue;
    }

    // Undated emergency notice published within the last 24h
    if (itemMs > 0 && nowMs - itemMs >= -60 * 60 * 1000 && nowMs - itemMs <= 24 * 60 * 60 * 1000) {
      return {
        kind: 'news',
        title: 'Maintenance Notice Detected in News',
        detail: item.title,
        articleId: item.id,
      };
    }
  }

  return null;
}

/**
 * Determine whether a Live Mode sync failure is explained by SEGA NET maintenance
 * (live portal notice, dated News maintenance post, or region-specific daily window).
 */
export function detectMaintenanceCause(
  newsItems: NewsArticleItem[],
  now = new Date(),
  region: MaintenanceRegion = 'intl'
): ActiveMaintenanceInfo | null {
  const fromNews = detectActiveNewsMaintenance(newsItems, now);
  if (fromNews) return fromNews;

  const daily = isDailySegaMaintenanceWindow(now, region);
  if (daily.active) {
    const hrs = Math.floor(daily.minutesRemaining / 60);
    const mins = daily.minutesRemaining % 60;
    const remText = hrs > 0 ? `~${hrs}h ${mins}m remaining` : `~${mins}m remaining`;
    return {
      kind: 'daily',
      title: `SEGA NET Daily Maintenance (${daily.windowLabel})`,
      detail: `maimai DX NET is offline for daily maintenance (${remText}).`,
    };
  }

  return null;
}
