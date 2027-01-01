import type {
  NewsArticleItem,
  NewsFeedResponse,
  NewsRegion,
  NewsSourceKind,
} from '../types/maimai.js';

export const INTL_NEWS_FEED_URL = 'https://maimai.sega.com/assets/data/index.json';
export const INTL_NEWS_SITE_URL = 'https://maimai.sega.com/download/';
export const INTL_SOCIAL_URL = 'https://www.facebook.com/maimaiDX';
export const INTL_FB_REPO_FEED_URL =
  'https://raw.githubusercontent.com/betaindo45/maiterial-net/news-feed/intl-facebook.json';
export const INTL_PORTAL_STATUS_URL = 'https://maimaidx-eng.com/maimai-mobile/';

export const JP_NEWS_FEED_URL = 'https://info-maimai.sega.jp/feed/';
export const JP_NEWS_SITE_URL = 'https://info-maimai.sega.jp/';
export const JP_SOCIAL_URL = 'https://x.com/maimai_official';

const ALLOWED_NEWS_HOSTS = new Set([
  'maimai.sega.com',
  'info-maimai.sega.jp',
  'maimai.sega.jp',
  'maimaidx-eng.com',
]);

const MAX_ITEMS = 36;
const MAX_FACEBOOK_ITEMS = 100;
const MAX_MERGED_INTL_ITEMS = 140;
const MAX_PARAGRAPHS = 60;
const MAX_IMAGES = 16;

const MAINTENANCE_KEYWORDS_RE =
  /\b(?:maintenance|emergency|outage|downtime|server\s+(?:issue|error|problem|status)|temporarily\s+(?:unavailable|suspended))\b|メンテナンス|緊急|障害|不具合/i;

export function normalizeNewsRegion(raw?: string | null): NewsRegion {
  return String(raw || '').toLowerCase() === 'jp' ? 'jp' : 'intl';
}

function isDisallowedBridgeHost(rawHostname: string): boolean {
  const h = rawHostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase().trim();
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.lan') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  // Reject IPv4 and IPv6 literals for custom bridge URLs
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) || h.includes(':')) return true;
  return false;
}

export function isAllowedNewsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== '443') return false;
    const host = u.hostname.toLowerCase();
    if (ALLOWED_NEWS_HOSTS.has(host)) return true;
    if (
      host === 'raw.githubusercontent.com' &&
      u.pathname.startsWith('/betaindo45/maiterial-net/')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeCustomBridgeUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== '443') return false;
    return !isDisallowedBridgeHost(u.hostname);
  } catch {
    return false;
  }
}

function isSafeHttpsPublicUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const u = new URL(normalized);
    if (u.protocol !== 'https:') return undefined;
    if (u.username || u.password) return undefined;
    if (u.port && u.port !== '443') return undefined;
    if (isDisallowedBridgeHost(u.hostname)) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export function isMaintenanceAnnouncement(text: string): boolean {
  return MAINTENANCE_KEYWORDS_RE.test(text);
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
      sourceKind: 'notice',
      isMaintenance: isMaintenanceAnnouncement(`${title} ${rawDesc}`),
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

function decodeHtmlEntitiesDeep(input: string): string {
  const once = decodeHtmlEntities(input);
  return once.includes('&') ? decodeHtmlEntities(once) : once;
}

function stripHtmlToPlainText(raw: string): string {
  return decodeHtmlEntitiesDeep(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
}

const BOILERPLATE_PREAMBLE_RE =
  /^[(\[（【]?\s*(?:請注意|请注意|please\s+note|note)\s*[:：]?\s*(?:中文|繁體|简体|english|日本語)[^)\]）】]{0,36}(?:下方|below|follow|如下)[^)\]）】]*[)\]）】]?$/i;

function extractSafeImagesFromHtml(html: string): string[] {
  const decodedHtml = decodeHtmlEntitiesDeep(html);
  const seen = new Set<string>();
  const images: string[] = [];
  const imgRegex = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let match: RegExpExecArray | null;
  while ((match = imgRegex.exec(decodedHtml)) !== null && images.length < MAX_IMAGES) {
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
  const lines = stripHtmlToPlainText(html)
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

    const isMaint = isMaintenanceAnnouncement(`${title} ${category} ${summaryText}`);
    items.push({
      id: `jp-${idSlug}`,
      region: 'jp',
      title,
      publishedAt,
      dateLabel: isoDate || 'Recent',
      category: category && category !== '未分類' ? category : isMaint ? 'Maintenance' : 'News',
      sourceKind: isMaint ? 'maintenance' : 'portal',
      isMaintenance: isMaint,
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

function extractPublicImagesFromHtml(html: string): string[] {
  const decodedHtml = decodeHtmlEntitiesDeep(html);
  const seen = new Set<string>();
  const images: string[] = [];
  const patterns = [
    /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
    /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
  ];
  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(decodedHtml)) !== null && images.length < MAX_IMAGES) {
      const rawSrc = decodeHtmlEntities((match[1] || match[2] || '').trim());
      const safe = isSafeHttpsPublicUrl(rawSrc);
      if (safe && !seen.has(safe)) {
        seen.add(safe);
        images.push(safe);
      }
    }
  }
  return images;
}

function normalizeBridgeDate(raw?: unknown): { publishedAt: string; dateLabel: string } {
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    const d = new Date(trimmed);
    if (!Number.isNaN(d.getTime())) {
      return {
        publishedAt: d.toISOString(),
        dateLabel: d.toISOString().slice(0, 10),
      };
    }
    const ymd = trimmed.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymd) {
      const iso = formatIsoDateFromParts(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
      return { publishedAt: `${iso}T00:00:00.000Z`, dateLabel: iso };
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  return { publishedAt: `${today}T00:00:00.000Z`, dateLabel: today };
}

function buildBridgeItem(raw: {
  idSeed: string;
  title: string;
  publishedAtRaw?: unknown;
  paragraphs: string[];
  summary?: string;
  images: string[];
  articleUrl?: string;
  category?: string;
  sourceLabel: string;
}): NewsArticleItem | null {
  const cleanParagraphs = raw.paragraphs
    .flatMap((p) => extractPlainParagraphsFromHtml(p))
    .slice(0, MAX_PARAGRAPHS);
  const rawCleanTitle = stripHtmlToPlainText(raw.title).replace(/\s+/g, ' ').trim();
  const substantiveParagraphs = cleanParagraphs.filter((p) => !BOILERPLATE_PREAMBLE_RE.test(p));
  const title =
    rawCleanTitle && !BOILERPLATE_PREAMBLE_RE.test(rawCleanTitle)
      ? rawCleanTitle
      : (substantiveParagraphs[0] || cleanParagraphs[0] || rawCleanTitle).slice(0, 110);
  if (!title) return null;

  const { publishedAt, dateLabel } = normalizeBridgeDate(raw.publishedAtRaw);
  const cleanSummaryInput = raw.summary
    ? extractPlainParagraphsFromHtml(raw.summary)
        .filter((p) => !BOILERPLATE_PREAMBLE_RE.test(p))
        .join(' ')
    : '';
  const bodyText = `${title} ${cleanSummaryInput} ${cleanParagraphs.join(' ')}`;
  const isMaint = isMaintenanceAnnouncement(bodyText);
  const sourceKind: NewsSourceKind = isMaint ? 'maintenance' : 'facebook';
  const category =
    raw.category && raw.category.trim()
      ? raw.category.trim()
      : isMaint
        ? 'Maintenance'
        : 'Facebook';

  const summaryCandidates = substantiveParagraphs.filter((p) => p !== title);
  const summaryBase = (
    (cleanSummaryInput && cleanSummaryInput !== title ? cleanSummaryInput : '') ||
    summaryCandidates.slice(0, 2).join(' ') ||
    substantiveParagraphs[0] ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const summary =
    summaryBase && summaryBase !== title
      ? summaryBase.length > 220
        ? `${summaryBase.slice(0, 217).trimEnd()}...`
        : summaryBase
      : undefined;

  const safeLink = isSafeHttpsPublicUrl(raw.articleUrl) || INTL_SOCIAL_URL;
  const idSlug =
    raw.idSeed.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(-48) ||
    `${dateLabel}-${title.length}`;

  return {
    id: `fb-${idSlug}`,
    region: 'intl',
    title,
    publishedAt,
    dateLabel,
    category,
    sourceKind,
    isMaintenance: isMaint,
    summary,
    imageUrl: raw.images[0],
    images: raw.images.slice(0, MAX_IMAGES),
    paragraphs: cleanParagraphs.length > 0 ? cleanParagraphs : [title],
    articleUrl: safeLink,
    sourceLabel: raw.sourceLabel,
  };
}

/**
 * Parse a Facebook bridge feed in JSON (repo schema or JSON Feed 1.1), RSS 2.0, or Atom format.
 */
export function parseIntlFacebookBridgeFeed(
  rawText: string,
  sourceLabel = 'Official Facebook'
): NewsArticleItem[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  // 1. JSON / JSON Feed 1.1 / Repo JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
          ? ((parsed as { items: unknown[] }).items)
          : [];
      const items: NewsArticleItem[] = [];
      for (let i = 0; i < list.length && items.length < MAX_FACEBOOK_ITEMS; i++) {
        const entry = list[i] as Record<string, unknown>;
        if (!entry || typeof entry !== 'object') continue;
        const htmlBody = typeof entry.content_html === 'string' ? entry.content_html : '';
        const textBody = typeof entry.content_text === 'string' ? entry.content_text : '';
        const rawParagraphs = Array.isArray(entry.paragraphs)
          ? entry.paragraphs.filter((p): p is string => typeof p === 'string')
          : textBody
            ? extractPlainParagraphsFromHtml(textBody)
            : htmlBody
              ? extractPlainParagraphsFromHtml(htmlBody)
              : [];

        const imgSet = new Set<string>();
        const addImg = (u?: unknown) => {
          const safe = typeof u === 'string' ? isSafeHttpsPublicUrl(u) : undefined;
          if (safe && imgSet.size < MAX_IMAGES) imgSet.add(safe);
        };
        addImg(entry.imageUrl);
        addImg(entry.image);
        if (Array.isArray(entry.images)) entry.images.forEach(addImg);
        if (Array.isArray(entry.attachments)) {
          for (const att of entry.attachments) {
            if (att && typeof att === 'object') addImg((att as Record<string, unknown>).url);
          }
        }
        if (htmlBody) extractPublicImagesFromHtml(htmlBody).forEach(addImg);

        const built = buildBridgeItem({
          idSeed: String(entry.id || entry.url || entry.articleUrl || i),
          title: typeof entry.title === 'string' ? entry.title : '',
          publishedAtRaw: entry.publishedAt || entry.date_published || entry.date || entry.dateLabel,
          paragraphs: rawParagraphs,
          summary: typeof entry.summary === 'string' ? entry.summary : undefined,
          images: Array.from(imgSet),
          articleUrl:
            typeof entry.articleUrl === 'string'
              ? entry.articleUrl
              : typeof entry.url === 'string'
                ? entry.url
                : undefined,
          category: typeof entry.category === 'string' ? entry.category : undefined,
          sourceLabel,
        });
        if (built) items.push(built);
      }
      return items;
    } catch {
      return [];
    }
  }

  // 2. RSS 2.0 XML
  if (trimmed.includes('<item')) {
    const items: NewsArticleItem[] = [];
    const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(trimmed)) !== null && items.length < MAX_FACEBOOK_ITEMS) {
      const block = match[1];
      const title = decodeHtmlEntities(extractXmlTag(block, 'title'));
      const link = decodeHtmlEntities(extractXmlTag(block, 'link'));
      const guid = decodeHtmlEntities(extractXmlTag(block, 'guid'));
      const pubDate = extractXmlTag(block, 'pubDate') || extractXmlTag(block, 'dc:date');
      const desc = extractXmlTag(block, 'description');
      const encoded = extractXmlTag(block, 'content:encoded') || desc;

      const built = buildBridgeItem({
        idSeed: guid || link || `${pubDate}-${items.length}`,
        title,
        publishedAtRaw: pubDate,
        paragraphs: extractPlainParagraphsFromHtml(encoded),
        summary: extractPlainParagraphsFromHtml(desc).join(' '),
        images: extractPublicImagesFromHtml(`${block}\n${encoded}`),
        articleUrl: link,
        sourceLabel,
      });
      if (built) items.push(built);
    }
    return items;
  }

  // 3. Atom XML
  if (trimmed.includes('<entry')) {
    const items: NewsArticleItem[] = [];
    const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
    let match: RegExpExecArray | null;
    while ((match = entryRegex.exec(trimmed)) !== null && items.length < MAX_FACEBOOK_ITEMS) {
      const block = match[1];
      const title = decodeHtmlEntities(extractXmlTag(block, 'title'));
      const linkMatch = block.match(/<link\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const link = decodeHtmlEntities((linkMatch?.[1] || linkMatch?.[2] || '').trim());
      const id = decodeHtmlEntities(extractXmlTag(block, 'id'));
      const published = extractXmlTag(block, 'published') || extractXmlTag(block, 'updated');
      const summaryHtml = extractXmlTag(block, 'summary');
      const contentHtml = extractXmlTag(block, 'content') || summaryHtml;

      const built = buildBridgeItem({
        idSeed: id || link || `${published}-${items.length}`,
        title,
        publishedAtRaw: published,
        paragraphs: extractPlainParagraphsFromHtml(contentHtml),
        summary: extractPlainParagraphsFromHtml(summaryHtml).join(' '),
        images: extractPublicImagesFromHtml(`${block}\n${contentHtml}`),
        articleUrl: link,
        sourceLabel,
      });
      if (built) items.push(built);
    }
    return items;
  }

  return [];
}

/**
 * Extract active maintenance or emergency notices from maimaidx-eng.com HTML when SEGA displays one.
 * Ignores normal login redirects and standard session-expired error screens.
 */
export function parsePortalMaintenanceHtml(
  html: string,
  pageUrl = INTL_PORTAL_STATUS_URL
): NewsArticleItem[] {
  if (!html || typeof html !== 'string') return [];
  const lower = html.toLowerCase();
  if (lower.includes('am-all.net/common_auth') || lower.includes('error code')) return [];
  if (!isMaintenanceAnnouncement(html)) return [];

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const paragraphs = extractPlainParagraphsFromHtml(bodyMatch ? bodyMatch[1] : html).filter(
    (line) =>
      line.length >= 12 &&
      !/^(?:©|copyright|sega|login|home|back|close|top|ok|menu)$/i.test(line)
  );
  const relevant = paragraphs.filter((line) => isMaintenanceAnnouncement(line));
  if (relevant.length === 0) return [];

  const today = new Date().toISOString().slice(0, 10);
  const title = relevant[0].length > 110 ? `${relevant[0].slice(0, 107).trimEnd()}...` : relevant[0];
  return [
    {
      id: `maint-${today}-${title.slice(0, 24).replace(/[^a-zA-Z0-9]+/g, '')}`,
      region: 'intl',
      title,
      publishedAt: new Date().toISOString(),
      dateLabel: today,
      category: 'Maintenance',
      sourceKind: 'maintenance',
      isMaintenance: true,
      summary: paragraphs.slice(0, 3).join(' ').slice(0, 220),
      paragraphs: paragraphs.slice(0, 12),
      articleUrl: isAllowedNewsUrl(pageUrl) ? pageUrl : INTL_PORTAL_STATUS_URL,
      sourceLabel: 'Official NET Portal Notice',
    },
  ];
}

export type NewsSortKey = 'newest' | 'oldest' | 'title' | 'source';

function newsTimestampMs(item: Pick<NewsArticleItem, 'publishedAt' | 'dateLabel'>): number {
  const raw = item.publishedAt || item.dateLabel || '';
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortNewsItems(
  items: NewsArticleItem[],
  sortBy: NewsSortKey = 'newest'
): NewsArticleItem[] {
  const tieSourceOrder = (kind?: NewsSourceKind): number => {
    if (kind === 'facebook') return 3;
    if (kind === 'maintenance') return 2;
    if (kind === 'portal') return 1;
    return 0;
  };
  const groupRank = (item: NewsArticleItem): number => {
    if (item.sourceKind === 'facebook') return 0;
    if (item.sourceKind === 'maintenance' || item.isMaintenance) return 1;
    if (item.sourceKind === 'notice') return 2;
    return 3;
  };

  return [...items].sort((a, b) => {
    if (sortBy === 'oldest') {
      const diff = newsTimestampMs(a) - newsTimestampMs(b);
      if (diff !== 0) return diff;
      return a.title.localeCompare(b.title);
    }
    if (sortBy === 'title') {
      const cmp = a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      return newsTimestampMs(b) - newsTimestampMs(a);
    }
    if (sortBy === 'source') {
      const gDiff = groupRank(a) - groupRank(b);
      if (gDiff !== 0) return gDiff;
      const catDiff = (a.category || '').localeCompare(b.category || '');
      if (catDiff !== 0) return catDiff;
      return newsTimestampMs(b) - newsTimestampMs(a);
    }
    // Default: strictly newest date first regardless of news type (including maintenance notices)
    const tDiff = newsTimestampMs(b) - newsTimestampMs(a);
    if (tDiff !== 0) return tDiff;
    return tieSourceOrder(b.sourceKind) - tieSourceOrder(a.sourceKind);
  });
}

export function mergeIntlNewsItems(sources: {
  facebook: NewsArticleItem[];
  maintenance: NewsArticleItem[];
  notices: NewsArticleItem[];
}): NewsArticleItem[] {
  const combined = [...sources.maintenance, ...sources.facebook, ...sources.notices];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const deduped: NewsArticleItem[] = [];

  for (const item of combined) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    const looseKey = `${item.dateLabel}::${item.title.toLowerCase().replace(/\s+/g, '')}`;
    if (seenKeys.has(looseKey)) continue;
    seenIds.add(item.id);
    seenKeys.add(looseKey);
    deduped.push(item);
  }

  return sortNewsItems(deduped, 'newest').slice(0, MAX_MERGED_INTL_ITEMS);
}
