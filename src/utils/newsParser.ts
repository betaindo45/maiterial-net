import type { NewsArticleItem, NewsFeedResponse, NewsRegion } from '../types/maimai.js';

export const INTL_NEWS_FEED_URL = 'https://maimai.sega.com/assets/data/index.json';
export const INTL_NEWS_SITE_URL = 'https://maimai.sega.com/download/';
export const INTL_SOCIAL_URL = 'https://www.facebook.com/maimaiDX';

export const JP_NEWS_FEED_URL = 'https://info-maimai.sega.jp/feed/';
export const JP_NEWS_SITE_URL = 'https://info-maimai.sega.jp/';
export const JP_SOCIAL_URL = 'https://x.com/maimai_official';

const ALLOWED_NEWS_HOSTS = new Set([
  'maimai.sega.com',
  'info-maimai.sega.jp',
  'maimai.sega.jp',
]);

const MAX_ITEMS = 36;
const MAX_PARAGRAPHS = 60;
const MAX_IMAGES = 16;

export function normalizeNewsRegion(raw?: string | null): NewsRegion {
  return String(raw || '').toLowerCase() === 'jp' ? 'jp' : 'intl';
}

export function isAllowedNewsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== '443') return false;
    return ALLOWED_NEWS_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function getNewsRegionMeta(region: NewsRegion): Pick<
  NewsFeedResponse,
  'sourceName' | 'sourceUrl' | 'socialUrl' | 'socialLabel'
> {
  if (region === 'jp') {
    return {
      sourceName: 'Official Japan Portal (info-maimai.sega.jp)',
      sourceUrl: JP_NEWS_SITE_URL,
      socialUrl: JP_SOCIAL_URL,
      socialLabel: 'Official X (@maimai_official)',
    };
  }
  return {
    sourceName: 'Official International Notices (maimai.sega.com)',
    sourceUrl: INTL_NEWS_SITE_URL,
    socialUrl: INTL_SOCIAL_URL,
    socialLabel: 'Official Facebook',
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
}

function stripCdata(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<![CDATA[') && trimmed.endsWith(']]>')) {
    return trimmed.slice(9, -3);
  }
  return trimmed;
}

function extractXmlTag(block: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return m ? stripCdata(m[1]) : '';
}

function formatIsoDateFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface RawIntlNoticeEntry {
  date?: unknown;
  title?: unknown;
  desc?: unknown;
  thumb?: unknown;
}

export function parseIntlNoticesJson(rawJson: string): NewsArticleItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const items: NewsArticleItem[] = [];
  for (let i = 0; i < parsed.length && items.length < MAX_ITEMS; i++) {
    const entry = parsed[i] as RawIntlNoticeEntry;
    if (!entry || !Array.isArray(entry.date) || entry.date.length < 3) continue;

    const nums = entry.date.map((n) => Number(n));
    if (nums.some((n) => !Number.isInteger(n) || n < 0)) continue;

    const [year, month, day, seq] = nums;
    if (year < 2018 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) continue;

    // Matches SEGA's dl.js zero_padding: pad month & day (indices 1 & 2), keep year & optional sequence unpadded.
    const slugParts = [
      String(year),
      String(month).padStart(2, '0'),
      String(day).padStart(2, '0'),
      ...(seq !== undefined ? [String(seq)] : []),
    ];
    const slug = slugParts.join('-');
    if (!/^\d{4}-\d{2}-\d{2}(?:-\d+)?$/.test(slug)) continue;

    const isoDate = formatIsoDateFromParts(year, month, day);
    const rawTitle = typeof entry.title === 'string' ? entry.title.trim() : '';
    const rawDesc = typeof entry.desc === 'string' ? entry.desc.trim() : '';
    const genericUp = /^\d{4}[./-]\d{1,2}[./-]\d{1,2}\s*UP$/i.test(rawTitle);

    const title =
      rawTitle && !genericUp
        ? rawTitle
        : seq !== undefined
          ? `Official Notice ${isoDate} (#${seq})`
          : `Official Notice ${isoDate}`;

    const imageUrl = `https://maimai.sega.com/assets/img/download/pop/download/${slug}/pop.jpg`;
    const pdfUrl = `https://maimai.sega.com/assets/img/download/pop/download/${slug}/${slug}.pdf`;

    items.push({
      id: `intl-${slug}`,
      region: 'intl',
      title,
      publishedAt: isoDate,
      dateLabel: isoDate,
      category: 'Notice POP',
      summary: rawDesc && rawDesc !== rawTitle ? rawDesc : `Official announcement poster published ${isoDate}.`,
      imageUrl,
      images: [imageUrl],
      paragraphs: [
        `Official international announcement poster published on ${isoDate}.`,
        'Tap the poster to inspect full resolution, open the PDF, or check the official Facebook page for full post details.',
      ],
      articleUrl: INTL_NEWS_SITE_URL,
      pdfUrl,
      sourceLabel: 'Official International Notices',
    });
  }

  return items;
}

function extractSafeImagesFromHtml(html: string): string[] {
  const seen = new Set<string>();
  const images: string[] = [];
  const imgRegex = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let match: RegExpExecArray | null;
  while ((match = imgRegex.exec(html)) !== null && images.length < MAX_IMAGES) {
    const rawSrc = decodeHtmlEntities((match[1] || match[2] || '').trim());
    if (!rawSrc) continue;
    const normalized = rawSrc.startsWith('//') ? `https:${rawSrc}` : rawSrc;
    if (!isAllowedNewsUrl(normalized)) continue;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      images.push(normalized);
    }
  }
  return images;
}

function extractPlainParagraphsFromHtml(html: string): string[] {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeHtmlEntities(cleaned);
  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);

  return lines.slice(0, MAX_PARAGRAPHS);
}

export function parseJpNewsRss(rawXml: string): NewsArticleItem[] {
  if (!rawXml || !rawXml.includes('<item')) return [];

  const items: NewsArticleItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(rawXml)) !== null && items.length < MAX_ITEMS) {
    const block = match[1];
    const title = decodeHtmlEntities(extractXmlTag(block, 'title')).replace(/\s+/g, ' ').trim();
    const rawLink = decodeHtmlEntities(extractXmlTag(block, 'link')).trim();
    const guid = decodeHtmlEntities(extractXmlTag(block, 'guid')).trim();
    const pubDateRaw = extractXmlTag(block, 'pubDate').trim();
    const category = decodeHtmlEntities(extractXmlTag(block, 'category')).trim();
    const descRaw = extractXmlTag(block, 'description');
    const contentRaw = extractXmlTag(block, 'content:encoded') || descRaw;

    if (!title) continue;

    const articleUrl = isAllowedNewsUrl(rawLink) ? rawLink : JP_NEWS_SITE_URL;
    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : null;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
    const isoDate = validDate ? validDate.toISOString().slice(0, 10) : '';
    const publishedAt = validDate ? validDate.toISOString() : pubDateRaw || '';

    const images = extractSafeImagesFromHtml(contentRaw);
    const paragraphs = extractPlainParagraphsFromHtml(contentRaw);
    const descLines = extractPlainParagraphsFromHtml(descRaw);
    const summaryText = (descLines.join(' ') || paragraphs[0] || '').trim();
    const summary = summaryText.length > 220 ? `${summaryText.slice(0, 217).trimEnd()}...` : summaryText;

    const idSeed = guid || rawLink || `${isoDate}-${items.length}`;
    const idSlug = idSeed.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(-48) || String(items.length);

    items.push({
      id: `jp-${idSlug}`,
      region: 'jp',
      title,
      publishedAt,
      dateLabel: isoDate || 'Recent',
      category: category && category !== '未分類' ? category : 'News',
      summary: summary || undefined,
      imageUrl: images[0],
      images,
      paragraphs,
      articleUrl,
      sourceLabel: 'Official Japan Portal',
    });
  }

  return items;
}
