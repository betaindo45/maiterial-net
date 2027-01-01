import assert from 'node:assert/strict';
import {
  INTL_FB_REPO_FEED_URL,
  isAllowedNewsUrl,
  mergeIntlNewsItems,
  parseIntlFacebookBridgeFeed,
} from '../src/utils/newsParser';
// @ts-expect-error ESM script module without .d.ts declaration
import { mergeArchivedFacebookItems } from './sync-intl-fb-news.mjs';

function makeFbPost(idx: number, overrides: Record<string, unknown> = {}) {
  const day = String(((idx - 1) % 28) + 1).padStart(2, '0');
  const month = String(Math.floor((idx - 1) / 28) + 1).padStart(2, '0');
  return {
    id: `fb-post-${idx}`,
    title: `maimai DX Post #${idx}`,
    publishedAt: `2026-${month}-${day}T12:00:00.000Z`,
    dateLabel: `2026-${month}-${day}`,
    category: 'Facebook',
    isMaintenance: false,
    summary: `Summary for post ${idx}`,
    images: [`https://example.com/img-${idx}.jpg`],
    imageUrl: `https://example.com/img-${idx}.jpg`,
    paragraphs: [`Body for post ${idx}`],
    articleUrl: `https://www.facebook.com/maimaiDX/posts/pfbid${idx}`,
    ...overrides,
  };
}

// 1. Repo feed URL targets news-feed branch and passes allowlist
assert.equal(
  INTL_FB_REPO_FEED_URL,
  'https://raw.githubusercontent.com/betaindo45/maiterial-net/news-feed/intl-facebook.json'
);
assert.equal(isAllowedNewsUrl(INTL_FB_REPO_FEED_URL), true);

// 2. Archive merge keeps older posts, lets fresh posts override matching entries, and deduplicates URL tracking params
const existing = [
  makeFbPost(2, { summary: 'Old summary 2' }),
  makeFbPost(1, { summary: 'Old summary 1' }),
];
const fresh = [
  makeFbPost(3, { summary: 'Fresh summary 3' }),
  makeFbPost(2, {
    id: 'fb-different-seed-2',
    summary: 'Updated summary 2',
    articleUrl: 'https://www.facebook.com/maimaiDX/posts/pfbid2/?fbclid=abc123&utm_source=rss',
  }),
];
const merged = mergeArchivedFacebookItems(fresh, existing, 100);
assert.equal(merged.length, 3);
assert.equal(merged[0].id, 'fb-post-3');
assert.equal(merged[1].summary, 'Updated summary 2');
assert.equal(merged[2].id, 'fb-post-1');

// 3. Generic fallback Facebook page URL does NOT collapse unrelated posts
const genericA = makeFbPost(10, { articleUrl: 'https://www.facebook.com/maimaiDX' });
const genericB = makeFbPost(11, { articleUrl: 'https://www.facebook.com/maimaiDX' });
assert.equal(mergeArchivedFacebookItems([genericA, genericB], [], 100).length, 2);

// 4. Archive cap trims oldest posts beyond 100
const many = Array.from({ length: 120 }, (_, i) => makeFbPost(i + 1));
const capped = mergeArchivedFacebookItems(many.slice(60), many.slice(0, 60), 100);
assert.equal(capped.length, 100);
assert.equal(capped[0].id, 'fb-post-120');
assert.equal(capped[99].id, 'fb-post-21');

// 5. newsParser parses up to 100 Facebook posts and merges up to 140 INTL items
const parsedFb = parseIntlFacebookBridgeFeed(
  JSON.stringify({ items: capped }),
  'Official Facebook (Synced)'
);
assert.equal(parsedFb.length, 100);

const notices = Array.from({ length: 50 }, (_, i) => ({
  id: `notice-${i + 1}`,
  region: 'intl' as const,
  title: `Official Notice ${i + 1}`,
  publishedAt: `2025-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
  dateLabel: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`,
  category: 'Notice',
  sourceKind: 'notice' as const,
  paragraphs: [`Notice body ${i + 1}`],
  articleUrl: 'https://maimai.sega.com/download/',
}));
const mergedIntl = mergeIntlNewsItems({ facebook: parsedFb, maintenance: [], notices });
assert.equal(mergedIntl.length, 140);

console.log('All news archive & parser assertions passed!');
