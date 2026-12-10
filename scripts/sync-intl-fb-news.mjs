/**
 * Syncs official International Facebook posts from a configured RSS 2.0 / Atom / JSON Feed bridge
 * (set via INTL_FB_FEED_URL env/secret, e.g. RSS.app or FetchRSS) into public/news/intl-facebook.json.
 * Only rewrites the file when post contents actually change.
 */
import fs from 'node:fs';
import path from 'node:path';

const OUTPUT_PATH = path.resolve('public/news/intl-facebook.json');
const FEED_URL = (process.env.INTL_FB_FEED_URL || '').trim();
const MAX_ITEMS = 30;
const MAX_BYTES = 2 * 1024 * 1024;
const INTL_SOCIAL_URL = 'https://www.facebook.com/maimaiDX';

const MAINTENANCE_RE =
  /\b(?:maintenance|emergency|outage|downtime|server\s+(?:issue|error|problem|status)|temporarily\s+(?:unavailable|suspended))\b|メンテナンス|緊急|障害|不具合/i;

function decodeEntities(input) {
  return String(input || '')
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
    .replace(/&#(\d+);/gi, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
}

function stripCdata(raw) {
  const t = String(raw || '').trim();
  return t.startsWith('<![CDATA[') && t.endsWith(']]>') ? t.slice(9, -3) : t;
}

function extractXmlTag(block, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return m ? stripCdata(m[1]) : '';
}

function toSafeHttpsUrl(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const u = new URL(normalized);
    if (u.protocol !== 'https:' || u.username || u.password) return undefined;
    if (u.port && u.port !== '443') return undefined;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) || h.includes(':')) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function decodeEntitiesDeep(input) {
  const once = decodeEntities(input);
  return once.includes('&') ? decodeEntities(once) : once;
}

const BOILERPLATE_PREAMBLE_RE =
  /^[(\[（【]?\s*(?:請注意|请注意|please\s+note|note)\s*[:：]?\s*(?:中文|繁體|简体|english|日本語)[^)\]）】]{0,36}(?:下方|below|follow|如下)[^)\]）】]*[)\]）】]?$/i;

function stripHtml(raw) {
  return decodeEntitiesDeep(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
}

function extractParagraphs(html) {
  return stripHtml(html)
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 40);
}

function extractImages(html) {
  const decoded = decodeEntitiesDeep(html);
  const seen = new Set();
  const patterns = [
    /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
    /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(decoded)) !== null && seen.size < 10) {
      const safe = toSafeHttpsUrl(decodeEntities(m[1] || m[2] || ''));
      if (safe) seen.add(safe);
    }
  }
  return Array.from(seen);
}

function normalizeDate(raw) {
  if (typeof raw === 'string' && raw.trim()) {
    const d = new Date(raw.trim());
    if (!Number.isNaN(d.getTime())) {
      return { publishedAt: d.toISOString(), dateLabel: d.toISOString().slice(0, 10) };
    }
  }
  const iso = new Date().toISOString();
  return { publishedAt: iso, dateLabel: iso.slice(0, 10) };
}

function normalizeItem({ idSeed, title, publishedAtRaw, paragraphs, summary, images, articleUrl }) {
  const cleanParagraphs = paragraphs.flatMap((p) => extractParagraphs(p)).slice(0, 40);
  const rawTitle = stripHtml(title || '').replace(/\s+/g, ' ').trim();
  const substantive = cleanParagraphs.filter((p) => !BOILERPLATE_PREAMBLE_RE.test(p));
  const cleanTitle =
    rawTitle && !BOILERPLATE_PREAMBLE_RE.test(rawTitle)
      ? rawTitle
      : (substantive[0] || cleanParagraphs[0] || rawTitle).slice(0, 110);
  if (!cleanTitle) return null;

  const { publishedAt, dateLabel } = normalizeDate(publishedAtRaw);
  const cleanSummaryInput = summary
    ? extractParagraphs(summary).filter((p) => !BOILERPLATE_PREAMBLE_RE.test(p)).join(' ')
    : '';
  const combinedText = `${cleanTitle} ${cleanSummaryInput} ${cleanParagraphs.join(' ')}`;
  const isMaintenance = MAINTENANCE_RE.test(combinedText);
  const summaryCandidates = substantive.filter((p) => p !== cleanTitle);
  const summaryText = String(
    (cleanSummaryInput && cleanSummaryInput !== cleanTitle ? cleanSummaryInput : '') ||
      summaryCandidates.slice(0, 2).join(' ') ||
      substantive[0] ||
      ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const trimmedSummary =
    summaryText && summaryText !== cleanTitle
      ? summaryText.length > 220
        ? `${summaryText.slice(0, 217).trimEnd()}...`
        : summaryText
      : undefined;

  const idSlug =
    String(idSeed || `${dateLabel}-${cleanTitle}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(-48) || dateLabel;

  return {
    id: `fb-${idSlug}`,
    title: cleanTitle,
    publishedAt,
    dateLabel,
    category: isMaintenance ? 'Maintenance' : 'Facebook',
    isMaintenance,
    ...(trimmedSummary ? { summary: trimmedSummary } : {}),
    ...(images[0] ? { imageUrl: images[0] } : {}),
    images: images.slice(0, 10),
    paragraphs: cleanParagraphs.length > 0 ? cleanParagraphs : [cleanTitle],
    articleUrl: toSafeHttpsUrl(articleUrl) || INTL_SOCIAL_URL,
  };
}

function parseFeed(rawText) {
  const trimmed = rawText.trim();
  const items = [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
    for (let i = 0; i < list.length && items.length < MAX_ITEMS; i++) {
      const e = list[i];
      if (!e || typeof e !== 'object') continue;
      const htmlBody = typeof e.content_html === 'string' ? e.content_html : '';
      const textBody = typeof e.content_text === 'string' ? e.content_text : '';
      const paragraphs = Array.isArray(e.paragraphs)
        ? e.paragraphs.filter((p) => typeof p === 'string')
        : textBody
          ? textBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
          : extractParagraphs(htmlBody);
      const imgSet = new Set();
      for (const u of [e.imageUrl, e.image, ...(Array.isArray(e.images) ? e.images : [])]) {
        const safe = toSafeHttpsUrl(u);
        if (safe) imgSet.add(safe);
      }
      if (Array.isArray(e.attachments)) {
        for (const a of e.attachments) {
          const safe = toSafeHttpsUrl(a?.url);
          if (safe) imgSet.add(safe);
        }
      }
      extractImages(htmlBody).forEach((u) => imgSet.add(u));

      const item = normalizeItem({
        idSeed: e.id || e.url || e.articleUrl || i,
        title: e.title,
        publishedAtRaw: e.publishedAt || e.date_published || e.date,
        paragraphs,
        summary: e.summary,
        images: Array.from(imgSet),
        articleUrl: e.articleUrl || e.url,
      });
      if (item) items.push(item);
    }
    return items;
  }

  if (trimmed.includes('<item')) {
    const re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = re.exec(trimmed)) !== null && items.length < MAX_ITEMS) {
      const block = m[1];
      const title = decodeEntities(extractXmlTag(block, 'title'));
      const link = decodeEntities(extractXmlTag(block, 'link'));
      const guid = decodeEntities(extractXmlTag(block, 'guid'));
      const pubDate = extractXmlTag(block, 'pubDate') || extractXmlTag(block, 'dc:date');
      const desc = extractXmlTag(block, 'description');
      const encoded = extractXmlTag(block, 'content:encoded') || desc;
      const item = normalizeItem({
        idSeed: guid || link || `${pubDate}-${items.length}`,
        title,
        publishedAtRaw: pubDate,
        paragraphs: extractParagraphs(encoded),
        summary: extractParagraphs(desc).join(' '),
        images: extractImages(`${block}\n${encoded}`),
        articleUrl: link,
      });
      if (item) items.push(item);
    }
    return items;
  }

  if (trimmed.includes('<entry')) {
    const re = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
    let m;
    while ((m = re.exec(trimmed)) !== null && items.length < MAX_ITEMS) {
      const block = m[1];
      const title = decodeEntities(extractXmlTag(block, 'title'));
      const linkMatch = block.match(/<link\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const link = decodeEntities(linkMatch?.[1] || linkMatch?.[2] || '');
      const id = decodeEntities(extractXmlTag(block, 'id'));
      const published = extractXmlTag(block, 'published') || extractXmlTag(block, 'updated');
      const summary = extractXmlTag(block, 'summary');
      const content = extractXmlTag(block, 'content') || summary;
      const item = normalizeItem({
        idSeed: id || link || `${published}-${items.length}`,
        title,
        publishedAtRaw: published,
        paragraphs: extractParagraphs(content),
        summary: extractParagraphs(summary).join(' '),
        images: extractImages(`${block}\n${content}`),
        articleUrl: link,
      });
      if (item) items.push(item);
    }
  }

  return items;
}

async function main() {
  if (!FEED_URL) {
    console.log('INTL_FB_FEED_URL secret is not set. Skipping Facebook news sync.');
    return;
  }
  const safeFeed = toSafeHttpsUrl(FEED_URL);
  if (!safeFeed) {
    console.error('INTL_FB_FEED_URL must be a valid public HTTPS URL.');
    process.exit(1);
  }

  const res = await fetch(safeFeed, {
    headers: {
      'User-Agent': 'MaiterialNet-NewsSync/1.0 (+https://github.com/betaindo45/maiterial-net)',
      Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error(`Bridge feed responded with HTTP ${res.status}.`);
    process.exit(1);
  }

  const rawText = await res.text();
  if (Buffer.byteLength(rawText, 'utf8') > MAX_BYTES) {
    console.error('Bridge feed exceeded 2MB size limit.');
    process.exit(1);
  }

  const items = parseFeed(rawText);
  if (items.length === 0) {
    console.log('Bridge feed returned 0 parseable items. Keeping existing file untouched.');
    return;
  }

  let prevItemsJson = '';
  if (fs.existsSync(OUTPUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
      prevItemsJson = JSON.stringify(prev.items || []);
    } catch {
      // overwrite malformed file
    }
  }

  if (prevItemsJson === JSON.stringify(items)) {
    console.log(`No new International Facebook posts (${items.length} items unchanged).`);
    return;
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    source: INTL_SOCIAL_URL,
    items,
  };
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`Updated ${OUTPUT_PATH} with ${items.length} items.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
