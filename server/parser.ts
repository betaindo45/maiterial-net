import * as cheerio from 'cheerio';
import type { GamerchChihoEntry } from './chihoCatalog.js';
import { getCachedChihoSync } from './chihoCatalog.js';
import type {
  AlbumData,
  AlbumPhotoItem,
  ChartType,
  CircleData,
  CircleMember,
  CircleRankingRow,
  CircleReward,
  ClearRank,
  CollectionItem,
  Difficulty,
  DifficultyIndex,
  EventMapDetail,
  EventMapItem,
  EventMapMilestone,
  EventsData,
  FavoriteSongItem,
  FcStatus,
  FestaHistoryItem,
  FestaRankingRow,
  FestaTeam,
  FriendItem,
  FsStatus,
  GameOptionItem,
  GameOptionsData,
  LiveProxyPageResult,
  MissionItem,
  NoteJudgementRow,
  PlayerProfile,
  PlayRecord,
  RankingEntry,
  RatingBreakdown,
  RivalComparisonEntry,
  ShopData,
  ShopItem,
  SongDetailInfo,
  SongScore,
  StampCardItem,
  TitleRarity,
  TourMemberFormationData,
  TourMemberPreset,
} from '../src/types/maimai.js';

const DIFF_MAP: Record<DifficultyIndex, Difficulty> = {
  0: 'Basic',
  1: 'Advanced',
  2: 'Expert',
  3: 'Master',
  4: 'Re:MASTER',
};

const ALLOWED_PARSER_IMAGE_HOSTS = new Set([
  'maimaidx-eng.com',
  'maimaidx.jp',
  'dp4p6x0xfi5o9.cloudfront.net',
]);

function proxyImage(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) return undefined;
  try {
    const parsed = new URL(trimmed, 'https://maimaidx-eng.com');
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    if (parsed.port && parsed.port !== '443') return undefined;
    if (!ALLOWED_PARSER_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return undefined;
    return `/api/asset?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return undefined;
  }
}

function sanitizeMaimaiFormAction(rawAction: string | undefined, requiredPrefix: string): string | undefined {
  if (!rawAction || typeof rawAction !== 'string') return undefined;
  const trimmed = rawAction.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed, 'https://maimaidx-eng.com');
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.hostname.toLowerCase() !== 'maimaidx-eng.com' && parsed.hostname.toLowerCase() !== 'maimaidx.jp') {
      return undefined;
    }
    if (!parsed.pathname.startsWith(requiredPrefix)) return undefined;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return undefined;
  }
}

function parseLevelValue(lvStr: string): number {
  const cleaned = lvStr.replace(/[^0-9.+]/g, '');
  if (!cleaned) return 0;
  const plus = cleaned.endsWith('+');
  const base = parseFloat(cleaned.replace('+', ''));
  if (Number.isNaN(base)) return 0;
  return plus ? base + 0.6 : base;
}

function parseAchievement(str: string): number {
  const match = str.match(/(\d{1,3}\.\d{1,4})/);
  return match ? parseFloat(match[1]) : 0;
}

function rankFromAchievement(ach: number): ClearRank {
  if (ach >= 100.5) return 'SSS+';
  if (ach >= 100.0) return 'SSS';
  if (ach >= 99.5) return 'SS+';
  if (ach >= 99.0) return 'SS';
  if (ach >= 98.0) return 'S+';
  if (ach >= 97.0) return 'S';
  if (ach >= 94.0) return 'AAA';
  if (ach >= 90.0) return 'AA';
  if (ach >= 80.0) return 'A';
  if (ach >= 75.0) return 'BBB';
  if (ach >= 70.0) return 'BB';
  if (ach >= 60.0) return 'B';
  if (ach >= 50.0) return 'C';
  if (ach > 0) return 'D';
  return 'None';
}

function calcRating(levelValue: number, ach: number, fc?: FcStatus): number {
  if (levelValue <= 0 || ach <= 0) return 0;
  const capped = Math.min(ach, 100.5);
  let factor = 5.0;
  if (ach >= 100.5) factor = 22.4;
  else if (ach >= 100.0) factor = 21.6;
  else if (ach >= 99.5) factor = 21.1;
  else if (ach >= 99.0) factor = 20.8;
  else if (ach >= 98.0) factor = 20.3;
  else if (ach >= 97.0) factor = 20.0;
  else if (ach >= 94.0) factor = 16.8;
  else if (ach >= 90.0) factor = 15.2;
  else if (ach >= 80.0) factor = 13.6;
  else if (ach >= 75.0) factor = 12.0;
  else if (ach >= 70.0) factor = 11.2;
  else if (ach >= 60.0) factor = 9.6;
  else if (ach >= 50.0) factor = 8.0;
  const base = Math.floor((levelValue * factor * capped) / 100);
  const apBonus = fc === 'AP' || fc === 'AP+' ? 1 : 0;
  return base > 0 ? base + apBonus : 0;
}

function detectTitleRarity(classAttr = ''): TitleRarity {
  const lower = classAttr.toLowerCase();
  if (lower.includes('rainbow')) return 'Rainbow';
  if (lower.includes('gold')) return 'Gold';
  if (lower.includes('silver')) return 'Silver';
  if (lower.includes('bronze')) return 'Bronze';
  return 'Normal';
}

const OTOMODACHI_CLASSES: readonly string[] = [
  'B5', 'B4', 'B3', 'B2', 'B1',
  'A5', 'A4', 'A3', 'A2', 'A1',
  'S5', 'S4', 'S3', 'S2', 'S1',
  'SS5', 'SS4', 'SS3', 'SS2', 'SS1',
  'SSS5', 'SSS4', 'SSS3', 'SSS2', 'SSS1',
  'LEGEND',
];

export function formatOtomodachiClass(rawCode: string | number): string {
  const n = typeof rawCode === 'number' ? rawCode : parseInt(String(rawCode), 10);
  if (Number.isNaN(n) || n < 0) return 'N/A';
  if (n < OTOMODACHI_CLASSES.length) return OTOMODACHI_CLASSES[n];
  return 'LEGEND';
}

function detectDiffFromClass(classAttr = ''): DifficultyIndex {
  const lower = classAttr.toLowerCase();
  if (lower.includes('remaster')) return 4;
  if (lower.includes('master')) return 3;
  if (lower.includes('expert')) return 2;
  if (lower.includes('advanced')) return 1;
  return 0;
}

function normalizeImgPath(src: string): string {
  return src.split('?')[0].split('#')[0].toLowerCase();
}

function detectFcFromImgs(srcs: string[]): FcStatus {
  const paths = srcs
    .map(normalizeImgPath)
    .filter((p) => Boolean(p) && !p.includes('dummy') && !p.includes('_back'));
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?(?:app|applus)\.png$/.test(p)) return 'AP+';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?ap\.png$/.test(p)) return 'AP';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?(?:fcp|fcplus)\.png$/.test(p)) return 'FC+';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?fc\.png$/.test(p)) return 'FC';
  }
  return '';
}

function detectFsFromImgs(srcs: string[]): FsStatus {
  const paths = srcs
    .map(normalizeImgPath)
    .filter((p) => Boolean(p) && !p.includes('dummy') && !p.includes('_back'));
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?(?:fsdp|fsdplus|fdxp|fdxplus)\.png$/.test(p)) return 'FDX+';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?(?:fsd|fdx)\.png$/.test(p)) return 'FDX';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?(?:fsp|fsplus)\.png$/.test(p)) return 'FS+';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?fs\.png$/.test(p)) return 'FS';
  }
  for (const p of paths) {
    if (/(?:^|[/_-])(?:music_icon_)?sync\.png$/.test(p)) return 'SYNC';
  }
  return '';
}

function detectChartTypeFromNode(
  $: cheerio.CheerioAPI,
  $card: cheerio.Cheerio<any>,
  $wrapper?: cheerio.Cheerio<any>
): ChartType | undefined {
  // SEGA renders img.music_kind_icon (music_standard.png / music_dx.png) as a sibling of
  // .music_*_score_back.pointer inside the single-card .w_450.p_r wrapper, not inside .pointer.
  const candidates: cheerio.Cheerio<any>[] = [$card];
  const cardHasSingleSong = $card.find('.music_name_block').length === 1;
  const $parent = $card.parent();
  if (cardHasSingleSong && $parent.length && $parent.find('.music_name_block').length === 1) {
    candidates.push($parent);
  }
  if (
    cardHasSingleSong &&
    $wrapper &&
    $wrapper.length &&
    $wrapper.get(0) !== $card.get(0) &&
    $wrapper.get(0) !== $parent.get(0) &&
    $wrapper.find('.music_name_block').length === 1
  ) {
    candidates.push($wrapper);
  }

  const classifyIcon = (src: string, cls: string): ChartType | undefined => {
    if (
      src.includes('music_utage') ||
      src.includes('diff_utage') ||
      /(?:^|[/_-])utage\.png(?:$|[?#])/.test(src) ||
      cls.includes('music_kind_icon_utage') ||
      cls.includes('playlog_music_kind_icon_utage')
    ) {
      return 'UTAGE';
    }
    if (
      src.includes('music_standard') ||
      /(?:^|[/_-])standard\.png(?:$|[?#])/.test(src) ||
      cls.includes('music_kind_icon_standard')
    ) {
      return 'STD';
    }
    if (
      src.includes('music_dx') ||
      /(?:^|[/_-])dx\.png(?:$|[?#])/.test(src) ||
      cls.includes('music_kind_icon_dx')
    ) {
      return 'DX';
    }
    return undefined;
  };

  for (const $scope of candidates) {
    const scopeCls = ($scope.attr('class') || '').toLowerCase();
    if (scopeCls.includes('music_utage_score_back')) return 'UTAGE';
    if ($scope.find('.music_utage_score_back, .music_kind_icon_utage_text, .music_kind_icon_utage_text_photo, .playlog_music_kind_icon_utage').length > 0) {
      return 'UTAGE';
    }
    const $icons = $scope.find(
      'img.music_kind_icon, img.playlog_music_kind_icon, img[class*="music_kind_icon"]'
    );
    for (const node of $icons.toArray()) {
      const $node = $(node);
      const hit = classifyIcon(
        ($node.attr('src') || '').toLowerCase(),
        ($node.attr('class') || '').toLowerCase()
      );
      if (hit) return hit;
    }
  }

  for (const $scope of candidates) {
    for (const img of $scope.find('img').toArray()) {
      const src = ($(img).attr('src') || '').toLowerCase();
      if (src.includes('music_utage') || src.includes('diff_utage')) return 'UTAGE';
      if (src.includes('music_standard')) return 'STD';
      if (src.includes('music_dx')) return 'DX';
    }
  }

  for (const $sib of [$card.prev('img'), $card.next('img')]) {
    if (!$sib.length) continue;
    const hit = classifyIcon(
      ($sib.attr('src') || '').toLowerCase(),
      ($sib.attr('class') || '').toLowerCase()
    );
    if (hit) return hit;
  }

  return undefined;
}

function extractUtageType(
  $scope: cheerio.Cheerio<any>,
  title: string
): string | undefined {
  const badgeText = $scope
    .find(
      '.music_kind_icon_utage_text, .music_kind_icon_utage_text_photo, .playlog_music_kind_icon_utage_text, .music_kind_icon_utage_text_all'
    )
    .first()
    .text()
    .replace(/[\[\]【】\s]/g, '')
    .trim();
  if (badgeText && badgeText.length <= 4) return badgeText;

  const titleMatch = title.trim().match(/^(?:\[|【)([^\[\]【】\s]{1,3})(?:\]|】)/);
  if (titleMatch) return titleMatch[1];
  return undefined;
}

function detectDxStarsFromImgs(srcs: string[]): number {
  let maxStars = 0;
  for (const raw of srcs) {
    const p = normalizeImgPath(raw);
    const m = p.match(/dx_?star_?(\d)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= 5 && n > maxStars) maxStars = n;
    }
  }
  return maxStars;
}

function parseDxScorePair(text: string): { dxScore: number; dxScoreMax: number; dxStars: number } {
  const cleaned = text.replace(/,/g, '');
  const match = cleaned.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) {
    const single = cleaned.match(/\b(\d{2,5})\b/);
    return {
      dxScore: single ? parseInt(single[1], 10) || 0 : 0,
      dxScoreMax: 0,
      dxStars: 0,
    };
  }
  const dxScore = parseInt(match[1], 10) || 0;
  const dxScoreMax = parseInt(match[2], 10) || 0;
  const pct = dxScoreMax > 0 ? (dxScore / dxScoreMax) * 100 : 0;
  let dxStars = 0;
  if (pct >= 97) dxStars = 5;
  else if (pct >= 95) dxStars = 4;
  else if (pct >= 93) dxStars = 3;
  else if (pct >= 90) dxStars = 2;
  else if (pct >= 85) dxStars = 1;
  return { dxScore, dxScoreMax, dxStars };
}

function extractHiddenFields($: cheerio.CheerioAPI, $form: cheerio.Cheerio<any>): Record<string, string> {
  const fields: Record<string, string> = Object.create(null);
  $form.find('input[type="hidden"]').each((_, inp) => {
    const k = $(inp).attr('name');
    const v = $(inp).attr('value') ?? '';
    if (k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype') {
      fields[k] = v;
    }
  });
  return fields;
}

export function parseHomeAndPlayerData(
  homeHtml: string,
  playerDataHtml?: string,
  friendCodeHtml?: string
): PlayerProfile {
  const $ = cheerio.load(homeHtml);
  const name = $('.name_block').first().text().trim() || 'maimai Player';
  const rating = parseInt($('.rating_block').first().text().replace(/[^0-9]/g, ''), 10) || 0;
  const titleEl = $('.trophy_block').first();
  const title = $('.trophy_inner_block').first().text().trim() || 'Maiterial Net Player';
  const titleRarity = detectTitleRarity(titleEl.attr('class'));
  const starCount = parseInt($('.p_l_10.f_l.f_14').first().text().replace(/[^0-9]/g, ''), 10) || 0;
  const iconSrc = $('.basic_block img.w_112').first().attr('src');

  let playCount = 0;
  let currentVersionPlays = 0;
  let courseRank = 'N/A';
  let classRank = 'N/A';
  let friendCode = '—';

  const clearSummary = {
    sssPlus: 0,
    sss: 0,
    ssPlus: 0,
    ss: 0,
    sPlus: 0,
    s: 0,
    apPlus: 0,
    ap: 0,
    fcPlus: 0,
    fc: 0,
    fdxPlus: 0,
    fdx: 0,
    fsPlus: 0,
    fs: 0,
    totalCharts: 0,
  };

  const courseImg = $('img[src*="course_rank"]').first().attr('src') || '';
  const courseMatch = courseImg.match(/course_rank_(\d+)/);
  if (courseMatch) courseRank = `Dan ${courseMatch[1]}`;

  const classImg = $('img[src*="class_rank"]').first().attr('src') || '';
  const classMatch = classImg.match(/class_rank_s_(\d+)/i) || classImg.match(/class_rank_(\d+)/i);
  if (classMatch) classRank = formatOtomodachiClass(classMatch[1]);

  if (playerDataHtml) {
    const $p = cheerio.load(playerDataHtml);
    const fullText = $p('.main_wrapper, body').text().replace(/\s+/g, ' ');

    // Parse BOTH "play count of current version" AND "maimaiDX total play count" accurately
    const curVerMatch =
      fullText.match(/play\s*count\s*of\s*current\s*version\s*[:：]?\s*([0-9,]+)/i) ||
      fullText.match(/current\s*version[^0-9]{0,20}([0-9,]+)/i) ||
      fullText.match(/今バージョン[^0-9]{0,15}([0-9,]+)/);
    if (curVerMatch) {
      currentVersionPlays = parseInt(curVerMatch[1].replace(/,/g, ''), 10) || 0;
    }

    const totalMatch =
      fullText.match(/maimai\s*dx\s*total\s*play\s*count\s*[:：]?\s*([0-9,]+)/i) ||
      fullText.match(/total\s*play\s*count\s*[:：]?\s*([0-9,]+)/i) ||
      fullText.match(/通算(?:プレイ)?回数[^0-9]{0,15}([0-9,]+)/);
    if (totalMatch) {
      playCount = parseInt(totalMatch[1].replace(/,/g, ''), 10) || 0;
    }

    // Fallback: if the `.m_5.m_t_10.t_r.f_12` block contains two numbers (current ver first, total second)
    if (playCount === 0 || currentVersionPlays === 0) {
      const playBlockText = $p('.m_5.m_t_10.t_r.f_12').text();
      const allNums = [...playBlockText.matchAll(/([0-9,]+)/g)]
        .map((m) => parseInt(m[1].replace(/,/g, ''), 10))
        .filter((n) => !Number.isNaN(n));
      if (allNums.length >= 2) {
        if (currentVersionPlays === 0) currentVersionPlays = Math.min(allNums[0], allNums[1]);
        if (playCount === 0) playCount = Math.max(allNums[0], allNums[1]);
      } else if (allNums.length === 1 && playCount === 0) {
        playCount = allNums[0];
      }
    }

    // FIXED: Match each Clear & Medal counter by its paired icon filename (NOT fragile index positions!)
    let matchedByIcon = false;
    $p('.musiccount_counter_block').each((_, counterEl) => {
      const $counter = $p(counterEl);
      const $cell = $counter.parent();
      const imgSrc = (
        $cell.find('img').first().attr('src') ||
        $counter.prevAll('img, div').find('img').first().attr('src') ||
        $cell.parent().find('img').first().attr('src') ||
        ''
      ).toLowerCase();

      const counterParts = $counter.text().split('/');
      const countStr = counterParts[0]?.replace(/[^0-9]/g, '') || '0';
      const val = parseInt(countStr, 10) || 0;
      if (counterParts[1]) {
        const denom = parseInt(counterParts[1].replace(/[^0-9]/g, ''), 10) || 0;
        if (denom > clearSummary.totalCharts) {
          clearSummary.totalCharts = denom;
        }
      }

      if (!imgSrc) return;
      if (imgSrc.includes('sssp')) {
        clearSummary.sssPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_sss.') || imgSrc.includes('icon_sss.')) {
        clearSummary.sss = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('ssp')) {
        clearSummary.ssPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_ss.') || imgSrc.includes('icon_ss.')) {
        clearSummary.ss = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_sp.') || imgSrc.includes('icon_sp.')) {
        clearSummary.sPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_s.') || imgSrc.includes('icon_s.')) {
        clearSummary.s = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('app')) {
        clearSummary.apPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_ap.') || imgSrc.includes('icon_ap.')) {
        clearSummary.ap = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('fcp')) {
        clearSummary.fcPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_fc.') || imgSrc.includes('icon_fc.')) {
        clearSummary.fc = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('fsdp') || imgSrc.includes('fdxp')) {
        clearSummary.fdxPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('fsd') || imgSrc.includes('fdx')) {
        clearSummary.fdx = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('fsp')) {
        clearSummary.fsPlus = val;
        matchedByIcon = true;
      } else if (imgSrc.includes('_fs.') || imgSrc.includes('icon_fs.')) {
        clearSummary.fs = val;
        matchedByIcon = true;
      }
    });

    // Fallback only if SEGA removes icon filenames
    if (!matchedByIcon) {
      const nums = $p('.musiccount_counter_block')
        .map((_, el) => {
          const txt = $p(el).text().split('/')[0]?.replace(/[^0-9]/g, '') || '0';
          return parseInt(txt, 10) || 0;
        })
        .get();
      if (nums.length >= 10) {
        clearSummary.sssPlus = nums[0] ?? 0;
        clearSummary.sss = nums[1] ?? 0;
        clearSummary.ssPlus = nums[2] ?? 0;
        clearSummary.ss = nums[3] ?? 0;
        clearSummary.sPlus = nums[4] ?? 0;
        clearSummary.s = nums[5] ?? 0;
        clearSummary.apPlus = nums[6] ?? 0;
        clearSummary.ap = nums[7] ?? 0;
        clearSummary.fcPlus = nums[8] ?? 0;
        clearSummary.fc = nums[9] ?? 0;
        clearSummary.fdxPlus = nums[10] ?? 0;
        clearSummary.fdx = nums[11] ?? 0;
        clearSummary.fsPlus = nums[12] ?? 0;
        clearSummary.fs = nums[13] ?? 0;
      }
    }
  }

  if (friendCodeHtml) {
    const $f = cheerio.load(friendCodeHtml);
    $f('script, style, noscript').remove();

    const extractFriendDigits = (raw: string): string => {
      const normalized = raw.replace(/[\u3000\s-]+/g, '');
      const m = normalized.match(/(?<!\d)(\d{12,16})(?!\d)/);
      return m ? m[1] : '';
    };

    const candidateSelectors = [
      '.see_through_block .f_15',
      '.see_through_block .f_14',
      '.see_through_block .f_13',
      '.see_through_block .p_10',
      '.see_through_block .m_t_10',
      '.m_t_10.f_15',
      '.friend_code',
      '.see_through_block',
      '.town_block',
      '.main_wrapper',
    ];

    for (const sel of candidateSelectors) {
      let found = '';
      $f(sel).each((_, el) => {
        if (found) return;
        const hit = extractFriendDigits($f(el).text());
        if (hit) found = hit;
      });
      if (found) {
        friendCode = found;
        break;
      }
    }

    if (friendCode === '—') {
      $f('input[value]').each((_, el) => {
        if (friendCode !== '—') return;
        const val = $f(el).attr('value') || '';
        const hit = extractFriendDigits(val);
        if (hit) friendCode = hit;
      });
    }

    if (friendCode === '—') {
      const bodyHit = extractFriendDigits($f('body').text());
      if (bodyHit) friendCode = bodyHit;
    }
  }

  return {
    name,
    rating,
    maxRating: rating,
    title,
    titleRarity,
    courseRank,
    classRank,
    starCount,
    playCount,
    currentVersionPlays,
    friendCode,
    iconUrl: proxyImage(iconSrc),
    source: 'live',
    clearSummary,
  };
}

// FIXED: Strictly separates the 4 `.screw_block` sections on /maimai-mobile/home/ratingTargetMusic/
// 1. Songs for Rating(New) -> Exact Best 15 New
// 2. Songs for Rating(Others) -> Exact Best 35 Old
// 3. Songs for Rating Selection(New) -> Candidates (NOT mixed into B50!)
// 4. Songs for Rating Selection(Others) -> Candidates (NOT mixed into B50!)
export function parseRatingTargetMusic(html: string): RatingBreakdown {
  const $ = cheerio.load(html);
  const newSongs: SongScore[] = [];
  const oldSongs: SongScore[] = [];
  const newCandidates: SongScore[] = [];
  const oldCandidates: SongScore[] = [];

  type SectionBucket = 'new' | 'old' | 'cand_new' | 'cand_old';
  let section: SectionBucket = 'new';

  const container = $('.wrapper.main_wrapper').first().length
    ? $('.wrapper.main_wrapper').first()
    : $('.main_wrapper').first();

  container.children().each((i, el) => {
    const $el = $(el);
    const text = $el.text().trim();

    if ($el.hasClass('screw_block') || $el.hasClass('screw_subhead')) {
      const lower = text.toLowerCase();
      const isSelection =
        lower.includes('selection') || lower.includes('candidate') || text.includes('候補');
      const isNew = lower.includes('new') || text.includes('新曲');

      if (isSelection && isNew) section = 'cand_new';
      else if (isSelection) section = 'cand_old';
      else if (isNew) section = 'new';
      else section = 'old';
      return;
    }

    const cards = $el.hasClass('pointer') ? $el : $el.find('div.pointer.w_450, div[class*="_score_back"].pointer');
    cards.each((j, card) => {
      const $card = $(card);
      const title = $card.find('.music_name_block').text().trim();
      if (!title) return;

      const diffIndex = detectDiffFromClass($card.attr('class'));
      const level = $card.find('.music_lv_block').text().trim() || '13';
      const levelValue = parseLevelValue(level);
      const achievement = parseAchievement($card.find('.music_score_block').first().text());
      const dxPair = parseDxScorePair($card.find('.music_score_block.w_190').text());
      const imgs = $card
        .find('img')
        .map((_, img) => $(img).attr('src') || '')
        .get();
      const detectedChartType = detectChartTypeFromNode($, $card, $el);
      const chartType: ChartType = detectedChartType ?? 'DX';
      const idx = $card.find('input[name="idx"]').attr('value');

      const isNewBucket = section === 'new' || section === 'cand_new';
      const isCandidate = section === 'cand_new' || section === 'cand_old';

      const fc = detectFcFromImgs(imgs);
      const item: SongScore = {
        id: `${section}-${i}-${j}-${title}`,
        title,
        genre: isNewBucket ? 'New Version' : 'Standard / Old',
        difficulty: DIFF_MAP[diffIndex],
        diffIndex,
        chartType,
        ...(detectedChartType ? {} : { chartTypeInferred: true }),
        level,
        levelValue,
        achievement,
        rank: rankFromAchievement(achievement),
        fc,
        fs: detectFsFromImgs(imgs),
        dxScore: dxPair.dxScore,
        dxScoreMax: dxPair.dxScoreMax,
        dxStars: dxPair.dxStars || detectDxStarsFromImgs(imgs),
        rating: calcRating(levelValue, achievement, fc),
        isNew: isNewBucket,
        isCandidate,
        idx,
      };

      if (section === 'new') newSongs.push(item);
      else if (section === 'old') oldSongs.push(item);
      else if (section === 'cand_new') newCandidates.push(item);
      else oldCandidates.push(item);
    });
  });

  // Enforce strict official B15 / B35 ceiling
  const trimmedNew = newSongs.slice(0, 15);
  const trimmedOld = oldSongs.slice(0, 35);

  const newTotal = trimmedNew.reduce((acc, s) => acc + s.rating, 0);
  const oldTotal = trimmedOld.reduce((acc, s) => acc + s.rating, 0);

  return {
    totalRating: newTotal + oldTotal,
    newTotal,
    oldTotal,
    newAvg: trimmedNew.length ? Math.round(newTotal / trimmedNew.length) : 0,
    oldAvg: trimmedOld.length ? Math.round(oldTotal / trimmedOld.length) : 0,
    newFloor: trimmedNew.length ? Math.min(...trimmedNew.map((s) => s.rating)) : 0,
    oldFloor: trimmedOld.length ? Math.min(...trimmedOld.map((s) => s.rating)) : 0,
    newSongs: trimmedNew,
    oldSongs: trimmedOld,
    newCandidates,
    oldCandidates,
    source: 'live',
  };
}

export function parseMusicList(html: string, diffIndex: DifficultyIndex | 10): SongScore[] {
  const $ = cheerio.load(html);
  const songs: SongScore[] = [];
  let currentGenre = 'maimai';
  const safeDiffIndex: DifficultyIndex = diffIndex === 10 ? 3 : diffIndex;

  $('.main_wrapper')
    .children()
    .each((i, el) => {
      const $el = $(el);
      if ($el.hasClass('screw_block')) {
        currentGenre = $el.text().trim() || currentGenre;
        return;
      }

      const $card = $el.find('.pointer').length ? $el.find('.pointer').first() : $el;
      const title = $card.find('.music_name_block').text().trim();
      if (!title) return;

      const level = $card.find('.music_lv_block').text().trim() || (diffIndex === 10 ? '?' : '12');
      const levelValue = parseLevelValue(level);
      const achievement = parseAchievement($card.find('.music_score_block').first().text());
      const dxPair = parseDxScorePair($card.find('.music_score_block.w_190').text());
      const imgs = $card
        .find('img')
        .map((_, img) => $(img).attr('src') || '')
        .get();
      const detectedChartType = detectChartTypeFromNode($, $card, $el);
      const isUtage =
        diffIndex === 10 ||
        detectedChartType === 'UTAGE' ||
        ($card.attr('class') || '').toLowerCase().includes('utage');
      const chartType: ChartType = isUtage ? 'UTAGE' : detectedChartType ?? 'DX';
      const utageType = isUtage ? extractUtageType($el, title) : undefined;
      const idx = $card.find('input[name="idx"]').attr('value');

      const fc = detectFcFromImgs(imgs);
      songs.push({
        id: `${diffIndex}-${i}-${title}`,
        title,
        genre: isUtage ? 'UTAGE' : currentGenre,
        difficulty: DIFF_MAP[safeDiffIndex],
        diffIndex: safeDiffIndex,
        chartType,
        ...(isUtage || detectedChartType ? {} : { chartTypeInferred: true }),
        ...(utageType ? { utageType } : {}),
        level,
        levelValue,
        achievement,
        rank: rankFromAchievement(achievement),
        fc,
        fs: detectFsFromImgs(imgs),
        dxScore: dxPair.dxScore,
        dxScoreMax: dxPair.dxScoreMax,
        dxStars: dxPair.dxStars || detectDxStarsFromImgs(imgs),
        rating: isUtage ? 0 : calcRating(levelValue, achievement, fc),
        idx,
      });
    });

  return songs;
}

const DIFF_CLASS_MAP: Array<[RegExp, Difficulty]> = [
  [/remaster|re_master|diff_remaster/i, 'Re:MASTER'],
  [/master|diff_master/i, 'Master'],
  [/expert|diff_expert/i, 'Expert'],
  [/advanced|diff_advanced/i, 'Advanced'],
  [/basic|diff_basic/i, 'Basic'],
];

function detectDiffFromBlock($: cheerio.CheerioAPI, $block: cheerio.Cheerio<any>): Difficulty | null {
  const cls = $block.attr('class') || '';
  for (const [re, diff] of DIFF_CLASS_MAP) {
    if (re.test(cls)) return diff;
  }
  const imgSrcs = $block
    .find('img')
    .map((_, img) => $(img).attr('src') || '')
    .get()
    .join(' ');
  for (const [re, diff] of DIFF_CLASS_MAP) {
    if (re.test(imgSrcs)) return diff;
  }
  return null;
}

function extractPlayCountFromText(text: string): number | null {
  if (!text) return null;
  const labeled = text.match(/(?:Play\s*Count|プレイ回数)\s*[:：]?\s*([0-9,]+)\s*(?:times?|回)?/i);
  if (labeled) {
    const n = parseInt(labeled[1].replace(/,/g, ''), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const suffixed = text.match(/(?:^|\s)([0-9,]+)\s*(?:times|回)(?:\s|$)/i);
  if (suffixed) {
    const n = parseInt(suffixed[1].replace(/,/g, ''), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

/**
 * Parse SEGA NET /maimai-mobile/record/musicDetail/?idx=<idx> for per-difficulty play counts,
 * total song play count, last played timestamp, and favorite toggle form.
 */
export function parseMusicDetail(html: string, idx: string): SongDetailInfo {
  const $ = cheerio.load(html || '');
  const title =
    $('.m_5.f_15.break, .music_name_block, .basic_block .f_15').first().text().trim() || undefined;
  const chartType = detectChartTypeFromNode($, $('.basic_block').first()) || undefined;

  const playCountsByDifficulty: Partial<Record<Difficulty, number>> = {};
  const lastPlayedByDifficulty: Partial<Record<Difficulty, string>> = {};
  const scoresByDifficulty: NonNullable<SongDetailInfo['scoresByDifficulty']> = {};
  const LAST_PLAYED_RE = /(20\d{2}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2})/;
  const parseTsMs = (raw: string): number => {
    const m = raw.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})/);
    if (!m) return 0;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  };
  const pickNewestTimestamp = (list: string[]): string | undefined => {
    let best: string | undefined;
    let bestMs = -1;
    for (const ts of list) {
      const clean = ts.replace(/\s+/g, ' ').trim();
      const ms = parseTsMs(clean);
      if (ms > bestMs) {
        bestMs = ms;
        best = clean;
      }
    }
    return best;
  };
  const diffSelectors = [
    '.music_basic_score_back',
    '.music_advanced_score_back',
    '.music_expert_score_back',
    '.music_master_score_back',
    '.music_remaster_score_back',
    '.music_box',
    '.music_detail_table tr',
  ].join(', ');

  $(diffSelectors).each((_, el) => {
    const $block = $(el);
    const diff = detectDiffFromBlock($, $block);
    if (!diff) return;
    const blockText = $block.text();
    if (playCountsByDifficulty[diff] === undefined) {
      const count = extractPlayCountFromText(blockText);
      if (count !== null) {
        playCountsByDifficulty[diff] = count;
      }
    }
    if (lastPlayedByDifficulty[diff] === undefined) {
      const tsMatch = blockText.match(LAST_PLAYED_RE);
      if (tsMatch) {
        lastPlayedByDifficulty[diff] = tsMatch[1].replace(/\s+/g, ' ').trim();
      }
    }
    if (!scoresByDifficulty[diff]) {
      const scoreText = $block.find('.music_score_block').first().text() || blockText;
      const achievement = parseAchievement(scoreText);
      if (achievement > 0 || (playCountsByDifficulty[diff] ?? 0) > 0) {
        const dxSource =
          $block.find('.music_score_block.w_190').text() ||
          $block.find('.music_score_block').text() ||
          blockText;
        const dxPair = parseDxScorePair(dxSource);
        const imgs = $block
          .find('img')
          .map((__, img) => $(img).attr('src') || '')
          .get();
        const fc = detectFcFromImgs(imgs);
        const fs = detectFsFromImgs(imgs);
        const dxStars = dxPair.dxStars || detectDxStarsFromImgs(imgs);
        const level = $block.find('.music_lv_block').first().text().trim() || undefined;
        scoresByDifficulty[diff] = {
          achievement,
          ...(dxPair.dxScoreMax > 0
            ? { dxScore: dxPair.dxScore, dxScoreMax: dxPair.dxScoreMax }
            : {}),
          ...(fc ? { fc } : {}),
          ...(fs ? { fs } : {}),
          ...(dxStars ? { dxStars } : {}),
          ...(level ? { level } : {}),
        };
      }
    }
  });

  // Fallback: scan parent cards around any "Play Count" / "プレイ回数" label
  if (Object.keys(playCountsByDifficulty).length === 0) {
    $('.musicdata_score_title, .play_musicdata_title, td, div').each((_, el) => {
      const $el = $(el);
      if ($el.children().length > 2) return;
      const txt = $el.text().trim();
      if (!/Play\s*Count|プレイ回数/i.test(txt)) return;
      const $container = $el.closest('[class*="score_back"], .music_box, tr, .basic_block');
      if (!$container.length) return;
      const diff = detectDiffFromBlock($, $container);
      const count = extractPlayCountFromText($container.text());
      if (diff && count !== null && playCountsByDifficulty[diff] === undefined) {
        playCountsByDifficulty[diff] = count;
      }
      if (diff && lastPlayedByDifficulty[diff] === undefined) {
        const tsMatch = $container.text().match(LAST_PLAYED_RE);
        if (tsMatch) {
          lastPlayedByDifficulty[diff] = tsMatch[1].replace(/\s+/g, ' ').trim();
        }
      }
    });
  }

  let totalPlayCount = Object.values(playCountsByDifficulty).reduce((sum, n) => sum + (n || 0), 0);
  if (totalPlayCount === 0) {
    const pageCount = extractPlayCountFromText($('body').text());
    if (pageCount !== null) totalPlayCount = pageCount;
  }

  const perDiffTimestamps = Object.values(lastPlayedByDifficulty).filter((v): v is string => Boolean(v));
  const bodyTimestamps = $('body').text().match(/20\d{2}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}/g) || [];
  const lastPlayedAt = pickNewestTimestamp(perDiffTimestamps.length > 0 ? perDiffTimestamps : bodyTimestamps);

  const $favForm = $('form[action*="favorite" i]').first();
  let isFavorite = false;
  let canToggleFavorite = false;
  let favoriteAction: string | undefined;
  let favoriteFields: Record<string, string> | undefined;

  if ($favForm.length > 0) {
    const rawAction = $favForm.attr('action') || '';
    favoriteAction = sanitizeMaimaiFormAction(rawAction, '/maimai-mobile/record/musicDetail/');
    const fields = extractHiddenFields($, $favForm);
    favoriteFields = Object.keys(fields).length > 0 ? fields : undefined;
    canToggleFavorite = Boolean(favoriteAction);

    const formHtml = ($favForm.html() || '').toLowerCase();
    const formText = $favForm.text().toLowerCase();
    isFavorite =
      /drop|remove|delete|favoriteoff/i.test(rawAction) ||
      formHtml.includes('favorite_on') ||
      formHtml.includes('btn_favorite_off') ||
      formText.includes('remove') ||
      formText.includes('解除') ||
      formText.includes('削除');
  }

  return {
    source: 'live',
    idx,
    title,
    chartType,
    playCountsByDifficulty,
    ...(Object.keys(lastPlayedByDifficulty).length > 0 ? { lastPlayedByDifficulty } : {}),
    ...(Object.keys(scoresByDifficulty).length > 0 ? { scoresByDifficulty } : {}),
    totalPlayCount,
    lastPlayedAt,
    isFavorite,
    canToggleFavorite,
    favoriteAction,
    favoriteFields,
  };
}

/**
 * Enrich B50 / candidate charts (whose upstream `/home/ratingTargetMusic/` HTML omits
 * FC/AP/Sync/DX-Star icons) by merging those badges from the player's Music Library scores.
 */
export function mergeScoreBadgesFromLibrary(
  targetSongs: SongScore[],
  librarySongs: SongScore[]
): SongScore[] {
  if (!librarySongs.length || !targetSongs.length) return targetSongs;

  const exactMap = new Map<string, SongScore>();
  const looseMap = new Map<string, SongScore>();
  const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase();

  for (const lib of librarySongs) {
    const exactKey = `${norm(lib.title)}::${lib.diffIndex}::${lib.chartType}`;
    const looseKey = `${norm(lib.title)}::${lib.diffIndex}`;
    const prevExact = exactMap.get(exactKey);
    if (!prevExact || lib.achievement >= prevExact.achievement) {
      exactMap.set(exactKey, lib);
    }
    const prevLoose = looseMap.get(looseKey);
    if (!prevLoose || lib.achievement >= prevLoose.achievement) {
      looseMap.set(looseKey, lib);
    }
  }

  return targetSongs.map((song) => {
    const match =
      exactMap.get(`${norm(song.title)}::${song.diffIndex}::${song.chartType}`) ||
      looseMap.get(`${norm(song.title)}::${song.diffIndex}`);
    if (!match) return song;
    const adoptLibraryChartType = Boolean(song.chartTypeInferred && !match.chartTypeInferred);
    const mergedFc = song.fc || match.fc;
    return {
      ...song,
      chartType: adoptLibraryChartType ? match.chartType : song.chartType,
      ...(adoptLibraryChartType ? { chartTypeInferred: undefined } : {}),
      fc: mergedFc,
      fs: song.fs || match.fs,
      dxScore: song.dxScore > 0 ? song.dxScore : match.dxScore,
      dxScoreMax: song.dxScoreMax > 0 ? song.dxScoreMax : match.dxScoreMax,
      dxStars: Math.max(song.dxStars || 0, match.dxStars || 0),
      rating:
        song.chartType === 'UTAGE'
          ? 0
          : calcRating(song.levelValue, song.achievement, mergedFc),
    };
  });
}

export function parseRecentRecords(html: string): PlayRecord[] {
  const $ = cheerio.load(html);
  const records: PlayRecord[] = [];

  $('.p_10.t_l.f_0.v_b').each((i, el) => {
    const $el = $(el);
    const $titleBlock = $el.find('.basic_block.m_5.p_5.p_l_10.f_13.break').first();
    // Extract explicit level badge if present inside the title block, then isolate clean song title!
    const embeddedLevel = $titleBlock
      .find('.playlog_level_icon, .music_lv_block, .f_r')
      .first()
      .text()
      .replace(/[^0-9+]/g, '')
      .trim();
    const title = $titleBlock
      .clone()
      .children()
      .remove()
      .end()
      .text()
      .replace(/\s+/g, ' ')
      .trim() || $titleBlock.text().replace(/\s+/g, ' ').trim();
    if (!title) return;

    const topSpans = $el.find('.sub_title span');
    const trackText = topSpans.eq(0).text().replace(/[^0-9]/g, '');
    const playedAt = topSpans.eq(1).text().trim() || 'Recent';

    const diffImg = ($el.find('.playlog_diff').attr('src') || '').toLowerCase();
    let diffIndex: DifficultyIndex = 3;
    if (diffImg.includes('remaster')) diffIndex = 4;
    else if (diffImg.includes('master')) diffIndex = 3;
    else if (diffImg.includes('expert')) diffIndex = 2;
    else if (diffImg.includes('advanced')) diffIndex = 1;
    else if (diffImg.includes('basic')) diffIndex = 0;

    const detectedChartType = detectChartTypeFromNode($, $el);
    const isUtage =
      diffImg.includes('utage') ||
      detectedChartType === 'UTAGE' ||
      $el.find('.playlog_music_kind_icon_utage, .music_kind_icon_utage_text').length > 0;
    const chartType: ChartType = isUtage ? 'UTAGE' : detectedChartType ?? 'DX';
    const utageType = isUtage ? extractUtageType($el, title) : undefined;

    const achievement = parseAchievement($el.find('.playlog_achievement_txt').text());
    const isNewRecord = $el.find('img[src*="newrecord"]').length > 0;
    const dxPair = parseDxScorePair($el.find('.playlog_score_block').text());
    const jacketSrc = $el.find('.music_img').attr('src');
    const idx = $el.find('input[name="idx"]').attr('value');

    const imgs = $el
      .find('img')
      .map((_, img) => $(img).attr('src') || '')
      .get();

    const parsedLvVal = embeddedLevel ? parseLevelValue(embeddedLevel) : 0;
    const dxStars = dxPair.dxStars || detectDxStarsFromImgs(imgs);

    const fc = detectFcFromImgs(imgs);
    records.push({
      id: `rec-${i}-${idx || title}`,
      idx,
      trackNumber: parseInt(trackText, 10) || (i % 4) + 1,
      playedAt,
      title,
      difficulty: DIFF_MAP[diffIndex],
      diffIndex,
      chartType,
      ...(isUtage || detectedChartType ? {} : { chartTypeInferred: true }),
      ...(utageType ? { utageType } : {}),
      level: embeddedLevel || '—',
      levelValue: isUtage ? parsedLvVal : parsedLvVal || 13.0,
      achievement,
      isNewRecord,
      rank: rankFromAchievement(achievement),
      fc,
      fs: detectFsFromImgs(imgs),
      dxScore: dxPair.dxScore,
      dxScoreMax: dxPair.dxScoreMax,
      dxStars,
      rating: isUtage ? 0 : calcRating(parsedLvVal || 13.0, achievement, fc),
      jacketUrl: proxyImage(jacketSrc),
    });
  });

  return records;
}

export function parsePlaylogDetail(html: string): Partial<PlayRecord> {
  const $ = cheerio.load(html);
  const judgements: NoteJudgementRow[] = [];
  const noteTypes: Array<NoteJudgementRow['type']> = ['Tap', 'Hold', 'Slide', 'Touch', 'Break'];

  $('.playlog_notes_detail tr').each((i, tr) => {
    if (i === 0 || i > noteTypes.length) return;
    const tds = $(tr)
      .find('td')
      .map((_, td) => parseInt($(td).text().replace(/[^0-9]/g, ''), 10) || 0)
      .get();
    if (tds.length >= 5) {
      judgements.push({
        type: noteTypes[i - 1],
        critical: tds[0],
        perfect: tds[1],
        great: tds[2],
        good: tds[3],
        miss: tds[4],
      });
    }
  });

  // SEGA NET renders FAST/LATE inside .playlog_fl_block as <img> icons (fast.png / late.png) paired with numbers,
  // not literal "FAST"/"LATE" text. Support icon-paired blocks, text labels, and ordered number pairs.
  let fastCount: number | undefined;
  let lateCount: number | undefined;

  let $flBlock = $('.playlog_fl_block').first();
  if (!$flBlock.length) {
    const $flImg = $('img[src*="playlog/fast"], img[src*="playlog/late"], img[src*="fast.png"], img[src*="late.png"]').first();
    if ($flImg.length) {
      $flBlock = $flImg.parent().parent();
    }
  }

  if ($flBlock.length) {
    $flBlock.find('img').each((_, img) => {
      const src = ($(img).attr('src') || '').toLowerCase();
      const isFast = src.includes('fast');
      const isLate = src.includes('late');
      if (!isFast && !isLate) return;

      const $next = $(img).next();
      const nextNum = $next.length ? $next.text().replace(/,/g, '').match(/\d+/) : null;
      const $parent = $(img).parent();
      const parentNum =
        !nextNum && $parent.find('img').length === 1
          ? $parent.text().replace(/,/g, '').match(/\d+/)
          : null;
      const matched = nextNum || parentNum;
      if (!matched) return;
      const val = parseInt(matched[0], 10);
      if (isFast && fastCount === undefined) fastCount = val;
      else if (isLate && lateCount === undefined) lateCount = val;
    });

    if (fastCount === undefined || lateCount === undefined) {
      const flText = $flBlock.text();
      const fastMatch = flText.match(/FAST\s*[:：]?\s*([0-9,]+)/i);
      const lateMatch = flText.match(/LATE\s*[:：]?\s*([0-9,]+)/i);
      if (fastMatch && fastCount === undefined) {
        fastCount = parseInt(fastMatch[1].replace(/,/g, ''), 10);
      }
      if (lateMatch && lateCount === undefined) {
        lateCount = parseInt(lateMatch[1].replace(/,/g, ''), 10);
      }
    }

    if (fastCount === undefined || lateCount === undefined) {
      const nums = ($flBlock.text().replace(/,/g, '').match(/\d+/g) || []).map((n) => parseInt(n, 10));
      if (nums.length >= 2) {
        if (fastCount === undefined) fastCount = nums[0];
        if (lateCount === undefined) lateCount = nums[1];
      }
    }
  }

  const combo = $('.playlog_score_block.f_14').first().text().trim() || undefined;
  const designer = $('.playlog_notes_desiner_block, .f_12.p_5').first().text().trim() || undefined;

  return {
    judgements: judgements.length ? judgements : undefined,
    fastCount,
    lateCount,
    maxCombo: combo,
    notesDesigner: designer,
  };
}

// FIXED: Parses ALL friends on a page (favorites + regulars) AND detects total pagination count!
export function parseFriendsPage(html: string): {
  friends: FriendItem[];
  currentPage: number;
  totalPages: number;
  totalFriendsCount?: number;
} {
  const $ = cheerio.load(html);
  const friends: FriendItem[] = [];

  $('.see_through_block.m_15.m_t_5.p_10').each((i, el) => {
    const $el = $(el);
    const name = $el.find('.name_block').first().text().trim();
    if (!name) return;

    const rating = parseInt($el.find('.rating_block').first().text().replace(/[^0-9]/g, ''), 10) || 0;
    const title = $el.find('.trophy_inner_block').first().text().trim() || 'maimai Player';
    const titleRarity = detectTitleRarity($el.find('.trophy_block').first().attr('class'));
    const iconSrc = $el.find('img.w_112, img.f_l').first().attr('src');
    const isFavorite =
      $el.find('img.friend_favorite_icon, img[src*="friend_favorite"]').length > 0 ||
      $el.find('form[action*="favoriteOff"]').length > 0;
    const comment = $el.find('.friend_comment_block').text().replace(/\s+/g, ' ').trim() || undefined;
    const idx = $el.find('input[name="idx"]').first().attr('value');

    const courseImg = $el.find('img[src*="course_rank"]').first().attr('src') || '';
    const courseMatch = courseImg.match(/course_rank_(\d+)/);
    const classImg = $el.find('img[src*="class_rank"]').first().attr('src') || '';
    const classMatch = classImg.match(/class_rank_s_(\d+)/i) || classImg.match(/class_rank_(\d+)/i);

    friends.push({
      id: idx ? `friend-${idx}` : `friend-${i}-${name}`,
      idx,
      name,
      rating,
      title,
      titleRarity,
      courseRank: courseMatch ? `Dan ${courseMatch[1]}` : '—',
      classRank: classMatch ? formatOtomodachiClass(classMatch[1]) : '—',
      isFavorite,
      lastLogin: comment ? comment.slice(0, 48) : 'NET Friend',
      comment,
      iconUrl: proxyImage(iconSrc),
    });
  });

  // Parse pagination form: <form action=".../friend/pages/"> <input class="pager" name="idx" value="1"> / 3
  const pagerForm = $('form[action*="/friend/pages/"]').first();
  const currentPage = parseInt(pagerForm.find('input[name="idx"]').attr('value') || '1', 10) || 1;
  const pagerText = pagerForm.text().replace(/\s+/g, '');
  const totalMatch = pagerText.match(/\/(\d+)/);
  const totalPages = totalMatch ? parseInt(totalMatch[1], 10) : 1;

  // Friend count from table.collapse.f_0 (e.g. FRIENDS 29/100)
  const countText = $('table.collapse').text();
  const totalFriendsMatch = countText.match(/FRIENDS\s*(\d+)\s*\//i);
  const totalFriendsCount = totalFriendsMatch ? parseInt(totalFriendsMatch[1], 10) : undefined;

  return { friends, currentPage, totalPages, totalFriendsCount };
}

export function parseFriends(html: string): FriendItem[] {
  return parseFriendsPage(html).friends;
}

function parseVsAchievementCell(raw: string): number | null {
  const cleaned = (raw || '').replace(/,/g, '').trim();
  if (!cleaned || cleaned === '0' || cleaned.includes('―') || cleaned === '-') return null;
  const m = cleaned.match(/(\d{1,3}\.\d{1,4})/);
  if (!m) return null;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Parse SEGA NET Friend VS page (/maimai-mobile/friend/friendGenreVs/battleStart/?scoreType=2&genre=99&diff=<0-4>&idx=<idx>).
 */
export function parseFriendVsPage(
  html: string,
  diffIndex: DifficultyIndex = 3
): RivalComparisonEntry[] {
  if (!html) return [];
  const $ = cheerio.load(html);
  const difficulty = DIFF_MAP[diffIndex] || 'Master';
  const entries: RivalComparisonEntry[] = [];
  let currentGenre = 'maimai';

  $('.main_wrapper.t_c .m_15, .screw_block, .w_450.m_15.p_3.f_0').each((idx, el) => {
    const $el = $(el);
    if ($el.hasClass('screw_block')) {
      const g = $el.text().trim();
      if (g) currentGenre = g;
      return;
    }
    const title = $el.find('.music_name_block').first().text().trim();
    if (!title) return;

    const scoreCells = $el.find('td.w_120.f_b');
    if (scoreCells.length < 2) return;

    const myAch = parseVsAchievementCell(scoreCells.first().text());
    const rivalAch = parseVsAchievementCell(scoreCells.last().text());
    if (myAch === null && rivalAch === null) return;

    const level = $el.find('.music_lv_block').first().text().trim() || '—';
    const levelValue = parseLevelValue(level);
    const chartType: ChartType = detectChartTypeFromNode($, $el) || 'DX';

    let outcome: RivalComparisonEntry['outcome'];
    let diff: number | null = null;
    if (myAch !== null && rivalAch !== null) {
      diff = Number((myAch - rivalAch).toFixed(4));
      if (Math.abs(diff) < 0.00005) outcome = 'draw';
      else outcome = diff > 0 ? 'win' : 'lose';
    } else if (myAch !== null) {
      outcome = 'only-me';
    } else {
      outcome = 'only-rival';
    }

    entries.push({
      id: `vs-${diffIndex}-${idx}-${title}-${chartType}`,
      title,
      genre: currentGenre,
      difficulty,
      chartType,
      level,
      levelValue,
      myAchievement: myAch,
      rivalAchievement: rivalAch,
      diff,
      outcome,
    });
  });

  return entries;
}

// FIXED: Matches exact live Collection DOM (.see_through_block.collection_setting_block, .trophyList, img.collection_setting_img, hidden idx+token)
export function parseCollections(
  html: string,
  category: CollectionItem['category'],
  rarityHint?: TitleRarity
): CollectionItem[] {
  if (!html) return [];
  const $ = cheerio.load(html);
  const items: CollectionItem[] = [];
  const seen = new Set<string>();

  if (category === 'Title') {
    const titleCards: cheerio.Cheerio<any>[] = [];
    const seenNodes = new Set<any>();

    const collectTitleCard = ($node: cheerio.Cheerio<any>) => {
      const dom = $node.get(0);
      if (!dom || seenNodes.has(dom)) return;
      seenNodes.add(dom);
      titleCards.push($node);
    };

    $(
      '.trophyList .see_through_block, .see_through_block.collection_setting_block, .see_through_block'
    ).each((_, el) => {
      const $el = $(el);
      if (
        $el.find('.trophy_inner_block, .collection_trophy_block, .trophy_block').length > 0 ||
        $el.closest('.trophyList').length > 0
      ) {
        // Avoid outer wrappers that contain multiple trophy cards
        if ($el.find('.trophy_inner_block').length > 1) return;
        collectTitleCard($el);
      }
    });

    // Fallback: any standalone .collection_trophy_block / .trophy_block not already captured
    $('.collection_trophy_block, .trophy_block').each((_, el) => {
      const $parent = $(el).closest('.see_through_block, .m_t_10, .p_10');
      const $target =
        $parent.length && $parent.find('.collection_trophy_block, .trophy_block').length === 1
          ? $parent
          : $(el);
      collectTitleCard($target);
    });

    titleCards.forEach(($card, i) => {
      const name =
        $card.find('.trophy_inner_block').first().text().replace(/\s+/g, ' ').trim() ||
        $card.find('.collection_trophy_block, .trophy_block').first().text().replace(/\s+/g, ' ').trim() ||
        $card.find('.f_14, .f_13').first().text().replace(/\s+/g, ' ').trim();
      if (!name || name.length < 1) return;

      // Prefer the exact /set/ form (never mistake favoriteOn/ for equip!)
      const $form =
        $card.find('form[action*="/set"]').first().length > 0
          ? $card.find('form[action*="/set"]').first()
          : $card.find('form[action*="set"]').not('[action*="favorite"]').first();
      const hidden = extractHiddenFields($, $form);
      const dedupeKey = hidden.idx ? `idx:${hidden.idx}` : `name:${name}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      const equipped =
        $card.hasClass('collection_setting_block') ||
        $card.find('.collection_setting_img, img.collection_setting_img, img[src*="collection_setting"]').length > 0;
      const unlocked =
        equipped ||
        $form.length > 0 ||
        !$card.hasClass('gray');
      const descEl = $card.find('.p_l_5.f_12.gray.break, .f_12.t_l, .f_12.gray, .f_12, .f_11, .collection_info').first();
      const desc =
        descEl
          .clone()
          .children('div.f_r, form')
          .remove()
          .end()
          .text()
          .replace(/\s+/g, ' ')
          .trim() || 'Obtained Title';

      const trophyBlockClass = $card.find('.collection_trophy_block, .trophy_block').first().attr('class') || '';
      const blockInfoText = $card.find('.block_info').first().text().trim();
      const listId = $card.closest('.trophyList').attr('id') || '';
      const trophyImg = $card.find('img[src*="trophy"]').first().attr('src') || '';
      const raritySource = `${trophyBlockClass} ${blockInfoText} ${listId} ${$card.attr('class') || ''} ${trophyImg}`;
      const detectedRarity = detectTitleRarity(raritySource);
      const rarity: TitleRarity =
        detectedRarity !== 'Normal'
          ? detectedRarity
          : /\bnormal\b/i.test(`${trophyBlockClass} ${blockInfoText} ${listId}`)
            ? 'Normal'
            : rarityHint || 'Normal';

      items.push({
        id: `Title-${hidden.idx || `${rarity}-${i}`}`,
        category: 'Title',
        name,
        description: desc,
        rarity,
        unlocked,
        equipped,
        idx: hidden.idx,
        token: hidden.token,
        formAction: sanitizeMaimaiFormAction($form.attr('action'), '/maimai-mobile/collection/'),
      });
    });

    return items.sort(
      (a, b) => Number(Boolean(b.equipped)) - Number(Boolean(a.equipped)) || Number(b.unlocked) - Number(a.unlocked)
    );
  }

  // Icon / Nameplate / Frame / Partner / Tour Member
  $('.see_through_block.p_r.m_t_10.p_10, .see_through_block.collection_setting_block').each(
    (i, el) => {
      const $card = $(el);
      const name =
        $card
          .find('.collection_name, .p_t_10.p_b_5.f_14, .f_14.break, .f_13.break, .f_14, .f_13')
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim() || '';
      if (!name || name.length < 2 || seen.has(`${category}:${name}`)) return;
      seen.add(`${category}:${name}`);

      const $form = $card.find('form[action*="set"]').first();
      const hidden = extractHiddenFields($, $form);
      const equipped =
        $card.find('img.collection_setting_img, img[src*="collection_setting"]').length > 0;
      const unlocked =
        equipped || $form.length > 0 || $card.hasClass('collection_setting_block');
      const desc =
        $card.find('.f_12.gray, .f_12, .f_11').first().text().replace(/\s+/g, ' ').trim() ||
        (unlocked ? `Unlocked ${category}` : 'Locked collection item');
      // Prioritize actual collection artwork (/Frame/, /Plate/, /Icon/, /Partner/, /Chara/)
      // and exclude decorative dividers (line_02.png, etc.) and UI button/status badges.
      const candidateImgs = $card
        .find('img')
        .map((_, img) => ({
          src: $(img).attr('src') || '',
          cls: ($(img).attr('class') || '').toLowerCase(),
        }))
        .get()
        .filter(({ src }) => {
          const s = src.toLowerCase();
          return (
            Boolean(src) &&
            !s.includes('collection_setting') &&
            !s.includes('btn_') &&
            !s.includes('favorite') &&
            !s.includes('line_') &&
            !s.includes('dot_') &&
            !s.includes('arrow') &&
            !s.includes('new_icon') &&
            !s.includes('lock') &&
            !s.includes('star') &&
            !s.includes('awaken') &&
            !s.includes('reborn') &&
            !s.includes('spacer')
          );
        });

      const categoryPathRegex: Record<CollectionItem['category'], RegExp> = {
        Frame: /\/frame\//i,
        Nameplate: /\/(plate|nameplate)\//i,
        Icon: /\/icon\//i,
        Partner: /\/partner\//i,
        'Tour Member': /\/chara\//i,
        Title: /\/trophy\//i,
      };
      const exactCatRe = categoryPathRegex[category];
      const bestImg =
        candidateImgs.find((x) => exactCatRe.test(x.src)) ||
        candidateImgs.find((x) => /\/(frame|plate|nameplate|icon|partner|chara)\//i.test(x.src)) ||
        candidateImgs.find((x) => /\b(w_396|w_250|w_180|w_112|w_80|collection_)\b/.test(x.cls)) ||
        candidateImgs[0];
      const imgSrc = bestImg?.src;

      items.push({
        id: `${category}-${hidden.idx || i}`,
        category,
        name,
        description: desc,
        rarity: detectTitleRarity($card.attr('class')),
        unlocked,
        equipped,
        imageUrl: proxyImage(imgSrc),
        idx: hidden.idx,
        token: hidden.token,
        formAction: sanitizeMaimaiFormAction($form.attr('action'), '/maimai-mobile/collection/'),
      });
    }
  );

  // Show equipped + unlocked items first
  return items.sort((a, b) => Number(Boolean(b.equipped)) - Number(Boolean(a.equipped)) || Number(b.unlocked) - Number(a.unlocked));
}

function extractCharaImageKey(rawUrl?: string): string {
  if (!rawUrl) return '';
  let decoded = rawUrl;
  try {
    const qIdx = rawUrl.indexOf('url=');
    if (qIdx >= 0) {
      decoded = decodeURIComponent(rawUrl.slice(qIdx + 4).split('&')[0]);
    }
  } catch {
    // keep original
  }
  const clean = decoded.split('?')[0].split('#')[0];
  const base = clean.slice(clean.lastIndexOf('/') + 1).toLowerCase();
  return base;
}

/**
 * Dedicated parser for Tour Members across SEGA's 3 pages:
 *  - `/maimai-mobile/collection/character/` (Area tour members)
 *  - `/maimai-mobile/collection/eventCharacter/` (Event Area tour members)
 *  - `/maimai-mobile/collection/editCharacter/` (Active Formation + Presets 1-3 with `editCharacter/set/` forms)
 */
export function parseTourMembersPage(
  charaHtml: string,
  eventCharaHtml = '',
  editCharaHtml = ''
): {
  obtained: CollectionItem[];
  formation: TourMemberFormationData;
} {
  if (!charaHtml && !eventCharaHtml && !editCharaHtml) {
    return { obtained: [], formation: { currentFormation: [], presets: [] } };
  }

  const obtainedMap = new Map<string, CollectionItem>();
  const obtainedByImgKey = new Map<string, CollectionItem>();

  const parseMemberListHtml = (html: string, areaGroup: 'Area' | 'Event Area') => {
    if (!html) return;
    const $ = cheerio.load(html);
    let idxCounter = 0;

    $('.see_through_block.p_r.m_t_10.p_10').each((_, el) => {
      const $card = $(el);
      // Skip the top "TOUR MEMBER'S FORMATION" active-formation summary card
      if (
        $card.hasClass('collection_setting_block') ||
        $card.find('.col5').length >= 2 ||
        $card.find('a[href*="editCharacter"]').length > 0
      ) {
        return;
      }

      const imgSrc =
        $card.find('img.chara_cycle_img').first().attr('src') ||
        $card
          .find('img')
          .map((__, im) => $(im).attr('src') || '')
          .get()
          .find((s) => /\/chara\//i.test(s) && !/frame|base|star|awaken|btn_|icon_|line_/i.test(s)) ||
        '';

      const name =
        $card.find('.w_300 .p_t_10.p_b_5.f_15.break, .f_15.break').first().text().replace(/\s+/g, ' ').trim() ||
        $card
          .find('.collection_chara_name, .collection_name, .p_t_10.p_b_5.f_14, .f_14.break, .f_13.break')
          .filter((__, node) => {
            const t = $(node).text().trim();
            return Boolean(t) && !/^Lv\.?\s*\d+$/i.test(t) && !/^\d+$/.test(t);
          })
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim();

      if (!name && !imgSrc) return;

      const lvText =
        $card.find('.collection_chara_lv_block').first().text().trim() || $card.text();
      const lvMatch = lvText.match(/Lv\.?\s*(\d+)/i);
      const level = lvMatch ? parseInt(lvMatch[1], 10) : undefined;

      const awakText = $card.find('.collection_chara_awakening_block').first().text().trim();
      const awakNum = /^\d+$/.test(awakText) ? parseInt(awakText, 10) : undefined;
      const awakening =
        awakNum !== undefined
          ? awakNum
          : $card.find('img[src*="awaken"], img[src*="star_on"]').length || undefined;

      const areaDesc =
        $card.find('.w_300 .p_t_5.f_12.gray.break, .f_12.gray.break').first().text().replace(/\s+/g, ' ').trim() ||
        '';
      const sectionHeading =
        $card.closest('.town_block').find('.screw_block, .f_14.t_c, .f_13.t_c').first().text().replace(/\s+/g, ' ').trim() ||
        '';

      const imgKey = extractCharaImageKey(imgSrc);
      const key = imgKey || `${areaGroup}:${name}`;
      const proxiedImg = proxyImage(imgSrc);
      const desc =
        areaDesc ||
        (sectionHeading ? `${sectionHeading}` : level ? `Lv.${level}${awakening ? ` • ★${awakening}` : ''}` : areaGroup);

      const item: CollectionItem = {
        id: `TourMember-${areaGroup === 'Event Area' ? 'ev' : 'ar'}-${imgKey ? imgKey.replace(/\.[^.]+$/, '') : idxCounter++}`,
        category: 'Tour Member',
        name: name || `Tour Member #${idxCounter}`,
        description: desc,
        rarity: 'Normal',
        unlocked: true,
        equipped: false,
        level,
        awakening,
        areaGroup,
        imageUrl: proxiedImg,
      };

      const existing = obtainedMap.get(key);
      if (!existing) {
        obtainedMap.set(key, item);
        if (imgKey) obtainedByImgKey.set(imgKey, item);
      } else {
        const merged: CollectionItem = {
          ...existing,
          name: existing.name.startsWith('Tour Member #') ? item.name : existing.name,
          level: existing.level ?? item.level,
          awakening: existing.awakening ?? item.awakening,
          imageUrl: existing.imageUrl || item.imageUrl,
          areaGroup: existing.areaGroup || item.areaGroup,
        };
        obtainedMap.set(key, merged);
        if (imgKey) obtainedByImgKey.set(imgKey, merged);
      }
    });
  };

  // 1. Parse obtained Tour Members from BOTH Area (/character/) and Event Area (/eventCharacter/)
  parseMemberListHtml(charaHtml, 'Area');
  parseMemberListHtml(eventCharaHtml, 'Event Area');

  // Helper to parse 5 slots inside a formation/preset container on /editCharacter/ or /character/
  const parseFormationSlots = ($: cheerio.CheerioAPI, $container: cheerio.Cheerio<any>, idPrefix: string): CollectionItem[] => {
    const members: CollectionItem[] = [];
    const slotNodes =
      $container.find('.p_r.col5.d_ib, .col5').length > 0
        ? $container.find('.p_r.col5.d_ib, .col5')
        : $container.find('.collection_chara_img_block');

    slotNodes.each((slotIdx, slotEl) => {
      if (members.length >= 5) return;
      const $slot = $(slotEl);
      const imgSrc =
        $slot.find('img.chara_cycle_img').first().attr('src') ||
        $slot
          .find('img')
          .map((__, im) => $(im).attr('src') || '')
          .get()
          .find((s) => /\/chara\//i.test(s) && !/frame|base|star|awaken|btn_|icon_|line_|leader|lock/i.test(s)) ||
        '';
      if (!imgSrc) return;

      const imgKey = extractCharaImageKey(imgSrc);
      const matched = imgKey ? obtainedByImgKey.get(imgKey) : undefined;
      const lvText = $slot.find('.collection_chara_lv_block').first().text().trim() || $slot.text();
      const lvMatch = lvText.match(/Lv\.?\s*(\d+)/i);
      const level = lvMatch ? parseInt(lvMatch[1], 10) : matched?.level;
      const awakText = $slot.find('.collection_chara_awakening_block').first().text().trim();
      const awakening = /^\d+$/.test(awakText) ? parseInt(awakText, 10) : matched?.awakening;

      members.push({
        id: matched?.id || `${idPrefix}-slot-${slotIdx}`,
        category: 'Tour Member',
        name: matched?.name || $slot.find('img.chara_cycle_img').first().attr('alt') || `Slot ${slotIdx + 1}`,
        description: matched?.description || (level ? `Lv.${level}` : `Slot ${slotIdx + 1}`),
        rarity: 'Normal',
        unlocked: true,
        equipped: idPrefix === 'active',
        level,
        awakening,
        areaGroup: matched?.areaGroup,
        imageUrl: matched?.imageUrl || proxyImage(imgSrc),
      });
    });

    return members;
  };

  // 2. Parse Active Formation + Presets 1-3 from /maimai-mobile/collection/editCharacter/
  let currentFormation: CollectionItem[] = [];
  const presetsByNum = new Map<number, TourMemberPreset>();

  if (editCharaHtml) {
    const $edit = cheerio.load(editCharaHtml);
    $edit('.town_block').each((_, blockEl) => {
      const $block = $edit(blockEl);
      const blockText = $block.text().replace(/\s+/g, ' ').trim();
      const $setForm = $block.find('form[action*="editCharacter/set"]').first();
      const presetHeadingMatch = blockText.match(/PRESET\s*([1-3])/i);

      if ($setForm.length > 0 || presetHeadingMatch) {
        const hidden = extractHiddenFields($edit, $setForm);
        const rawNum = hidden.num ? parseInt(hidden.num, 10) : NaN;
        const presetNum = presetHeadingMatch
          ? parseInt(presetHeadingMatch[1], 10)
          : !Number.isNaN(rawNum) && rawNum >= 1 && rawNum <= 3
            ? rawNum
            : presetsByNum.size + 1;

        if (presetNum >= 1 && presetNum <= 3 && !presetsByNum.has(presetNum)) {
          const $slotBox = $block.find('.see_through_block').first().length
            ? $block.find('.see_through_block').first()
            : $block;
          const members = parseFormationSlots($edit, $slotBox, `preset-${presetNum}`);
          presetsByNum.set(presetNum, {
            id: `preset-${presetNum}`,
            presetNumber: presetNum,
            label: `Preset ${presetNum}`,
            active: false,
            members,
            idx: hidden.num || String(presetNum),
            token: hidden.token,
            formAction: sanitizeMaimaiFormAction(
              $setForm.attr('action'),
              '/maimai-mobile/collection/'
            ),
          });
        }
      } else if (
        currentFormation.length === 0 &&
        ($block.find('.collection_setting_block').length > 0 || /FORMATION/i.test(blockText))
      ) {
        const $slotBox = $block.find('.see_through_block.collection_setting_block, .see_through_block').first();
        currentFormation = parseFormationSlots($edit, $slotBox.length ? $slotBox : $block, 'active');
      }
    });
  }

  // Fallback for Active Formation if editCharacter HTML was unavailable: parse summary on /character/ or /eventCharacter/
  if (currentFormation.length === 0 && (charaHtml || eventCharaHtml)) {
    const $fallback = cheerio.load(charaHtml || eventCharaHtml);
    const $activeWrap = $fallback('.see_through_block.collection_setting_block').first();
    if ($activeWrap.length) {
      currentFormation = parseFormationSlots($fallback, $activeWrap, 'active');
    }
  }

  // Mark obtained members currently in Active Formation as equipped
  const activeImgKeys = new Set(
    currentFormation.map((m) => extractCharaImageKey(m.imageUrl)).filter(Boolean)
  );
  for (const [key, item] of obtainedMap.entries()) {
    const imgKey = extractCharaImageKey(item.imageUrl);
    if (imgKey && activeImgKeys.has(imgKey)) {
      obtainedMap.set(key, { ...item, equipped: true });
    }
  }

  // Build ordered Presets 1-3 (never copy Active Formation into Preset 1!)
  const activeSignature = currentFormation
    .map((m) => extractCharaImageKey(m.imageUrl))
    .filter(Boolean)
    .join('|');

  const presets: TourMemberPreset[] = [1, 2, 3].map((n) => {
    const found = presetsByNum.get(n);
    if (found) {
      const presetSig = found.members
        .map((m) => extractCharaImageKey(m.imageUrl))
        .filter(Boolean)
        .join('|');
      return {
        ...found,
        active: Boolean(activeSignature && presetSig && presetSig === activeSignature),
      };
    }
    return {
      id: `preset-${n}`,
      presetNumber: n,
      label: `Preset ${n}`,
      active: false,
      members: [],
    };
  });

  const obtained = Array.from(obtainedMap.values()).sort(
    (a, b) =>
      Number(Boolean(b.equipped)) - Number(Boolean(a.equipped)) ||
      (b.level || 0) - (a.level || 0) ||
      a.name.localeCompare(b.name)
  );

  return {
    obtained,
    formation: {
      currentFormation: currentFormation.slice(0, 5),
      presets,
    },
  };
}

// Helper: verify a genuine visible COMPLETE stamp image on SEGA's map / mapDetail DOM
function hasVisibleCompleteStamp($root: cheerio.CheerioAPI | cheerio.Cheerio<any>): boolean {
  const selector =
    '.event_map_comp_img, .map_comp_img, img[src*="map_complete"], img[src*="event_map_comp"], img[src*="/Comp/"]';
  const nodes =
    typeof ($root as cheerio.CheerioAPI) === 'function'
      ? ($root as cheerio.CheerioAPI)(selector)
      : ($root as cheerio.Cheerio<any>).find(selector);
  let found = false;
  nodes.each((_, el) => {
    const attribs = (el as { attribs?: Record<string, string> }).attribs || {};
    const style = (attribs.style || '').toLowerCase().replace(/\s+/g, '');
    const src = (attribs.src || '').toLowerCase();
    const cls = (attribs.class || '').toLowerCase();
    if (style.includes('display:none') || style.includes('visibility:hidden')) return;
    if (src.includes('uncomp') || src.includes('incomplete') || src.includes('off') || src.includes('none')) return;
    if (
      cls.includes('event_map_comp_img') ||
      cls.includes('map_comp_img') ||
      src.includes('map_complete') ||
      src.includes('event_map_comp') ||
      src.includes('/comp/')
    ) {
      found = true;
    }
  });
  return found;
}

// Helper: parse distance text on SEGA's /map/, /map/eventMap/, and /mapDetail/ safely
// Distinguishes "A / B km" (only complete if B > 0 && A >= B), "Remaining X km" (never mistaken for traveled),
// and explicit "0 km" (never auto-completed).
function parseMapDistanceText(
  rawText: string,
  wikiTotalKm = 0
): {
  currentKm: number;
  totalKm: number;
  hasDistance: boolean;
  isRemainingOnly: boolean;
  pairCompleted: boolean;
  explicitZero: boolean;
} {
  const clean = rawText.replace(/,/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return {
      currentKm: 0,
      totalKm: wikiTotalKm,
      hasDistance: false,
      isRemainingOnly: false,
      pairCompleted: false,
      explicitZero: false,
    };
  }

  // 1. Explicit "A / B km" pair
  const pairMatch = clean.match(/(\d+)\s*(?:km)?\s*\/\s*(\d+)\s*km/i);
  if (pairMatch) {
    const cur = parseInt(pairMatch[1], 10);
    const tot = parseInt(pairMatch[2], 10);
    return {
      currentKm: cur,
      totalKm: tot > 0 ? tot : wikiTotalKm,
      hasDistance: true,
      isRemainingOnly: false,
      pairCompleted: tot > 0 && cur > 0 && cur >= tot,
      explicitZero: cur === 0,
    };
  }

  // 2. Remaining / next-reward distance (e.g. "Remaining 774 km", "774 km left", "Next 158 km", "あと 774 km", "残り 774 km")
  const isRemainingPhrase = /(?:remain|remaining|left|until|next|to\s+go|あと|残り|まで)/i.test(clean);
  const singleMatch = clean.match(/(\d+)\s*km/i);
  if (singleMatch) {
    const val = parseInt(singleMatch[1], 10);
    if (isRemainingPhrase) {
      const derivedCurrent = wikiTotalKm > 0 ? Math.max(0, wikiTotalKm - val) : 0;
      return {
        currentKm: derivedCurrent,
        totalKm: wikiTotalKm,
        hasDistance: wikiTotalKm > 0,
        isRemainingOnly: true,
        pairCompleted: false,
        explicitZero: derivedCurrent === 0,
      };
    }
    return {
      currentKm: val,
      totalKm: wikiTotalKm,
      hasDistance: true,
      isRemainingOnly: false,
      pairCompleted: false,
      explicitZero: val === 0,
    };
  }

  return {
    currentKm: 0,
    totalKm: wikiTotalKm,
    hasDistance: false,
    isRemainingOnly: false,
    pairCompleted: false,
    explicitZero: false,
  };
}

// FIXED: Parses real Events, Missions (on /playerData/), Chiho Maps (/map/), Event Maps (/map/eventMap/), Stamp Cards (/playerData/stampCard/), and Rankings (/ranking/deluxeRating/)
export function parseEventsData(params: {
  playerDataHtml?: string;
  mapHtml?: string;
  eventMapHtml?: string;
  stampHtml?: string;
  rankingHtml?: string;
  shopHtml?: string;
  upstreamRoutes: string[];
}): EventsData {
  const missions: MissionItem[] = [];
  let maiMiles = 0;
  let missionSummary: string | undefined;

  if (params.shopHtml) {
    const $s = cheerio.load(params.shopHtml);
    const m = parseInt($s('.mile_block').first().text().replace(/[^0-9]/g, ''), 10);
    if (!Number.isNaN(m)) maiMiles = m;
  }

  // Weekly Missions live inside /maimai-mobile/playerData/ -> .mission_block
  if (params.playerDataHtml) {
    const $ = cheerio.load(params.playerDataHtml);
    const $mBlock = $('.mission_block').first();
    if ($mBlock.length) {
      const period = $mBlock.find('.mission_block_text_date').clone().children().remove().end().text().trim() || 'Weekly Mission';
      missionSummary = $mBlock.find('.mission_block_text_clear').text().trim() || undefined;

      const blocks: Array<{ selector: string; category: MissionItem['category'] }> = [
        { selector: '.mission_login_block', category: 'Login' },
        { selector: '.mission_music_block', category: 'Music' },
        { selector: '.mission_buddie_block', category: 'Buddy' },
      ];

      let idx = 0;
      for (const b of blocks) {
        $mBlock.find(b.selector).each((_, el) => {
          const $row = $(el);
          const divs = $row
            .find('.mission_div, .mission_text, div')
            .map((__, d) => $(d).text().replace(/\s+/g, ' ').trim())
            .get()
            .filter((t) => t.length > 2);

          const fullText = $row.text().replace(/\s+/g, ' ').trim();
          const title = divs.find((t) => !/^\d+\s*\/\s*\d+$/.test(t) && !/^\d+\s*maimile/i.test(t)) || fullText;
          if (!title) return;

          const progMatch = fullText.match(/(\d+)\s*\/\s*(\d+)/);
          const progress = progMatch ? parseInt(progMatch[1], 10) : 0;
          const goal = progMatch ? parseInt(progMatch[2], 10) : 1;
          const mileMatch = fullText.replace(/,/g, '').match(/(\d+)\s*(?:maimile|mile)/i);
          const cleared =
            $row.find('img[src*="clear"], .mission_orverlay_img_1').length > 0 ||
            /clear/i.test(fullText) ||
            (goal > 0 && progress >= goal);

          missions.push({
            id: `mission-${idx++}`,
            category: b.category,
            title,
            progress,
            goal,
            rewardMiles: mileMatch ? parseInt(mileMatch[1], 10) : 100,
            cleared,
            period,
          });
        });
      }
    }
  }

  // Event Maps (/map/eventMap/) + Chiho Areas (/map/)
  const maps: EventMapItem[] = [];
  const seenMaps = new Set<string>();

  if (params.eventMapHtml) {
    const $ = cheerio.load(params.eventMapHtml);
    $('.eventmap_container').each((i, el) => {
      const $el = $(el);
      const name = $el.find('.map_name_block_inner, .map_name_block').first().text().trim();
      if (!name || seenMaps.has(name)) return;
      seenMaps.add(name);

      const endsAt = $el.find('.t_r.f_11.white').first().text().replace(/\s+/g, ' ').trim() || undefined;
      const kmText = $el.find('.basic_block').first().text();
      const rawRewardNote = $el.find('.t_r.p_5.p_r_10.f_11').first().text().replace(/\s+/g, ' ').trim();
      const hasNextRewardText = /(?:next\s*reward|first\s*time\s*play|あと|次の報酬)/i.test(rawRewardNote);
      const wikiHit = getCachedChihoSync(name);
      const wikiTotal = wikiHit && wikiHit.totalKm > 0 ? wikiHit.totalKm : 0;
      const dist = parseMapDistanceText(kmText, wikiTotal);
      const hasCompBadge = hasVisibleCompleteStamp($el) && !hasNextRewardText;
      const underWikiTotal = wikiTotal > 0 && dist.currentKm > 0 && dist.currentKm < wikiTotal;
      // Never mark complete if a "NEXT REWARD" hint is shown or traveled km is strictly below totalKm
      const completed = !hasNextRewardText && !underWikiTotal && (hasCompBadge || dist.pairCompleted);
      const currentKm = completed && dist.currentKm === 0 && wikiTotal > 0 ? wikiTotal : dist.currentKm;
      const totalKm = dist.totalKm > 0 ? dist.totalKm : completed && currentKm > 0 ? currentKm : 0;
      const rewardSummary =
        rawRewardNote ||
        (completed ? 'Event Area Completed' : currentKm === 0 ? 'Not started yet (0 km)' : 'Limited Event Area');
      const bannerSrc =
        $el
          .find('img')
          .filter((_, im) => {
            const s = ($(im).attr('src') || '').toLowerCase();
            return Boolean(s) && !s.includes('map_complete') && !s.includes('map_total_length') && !s.includes('btn_');
          })
          .first()
          .attr('src') || $el.find('img').first().attr('src');
      const $detailForm = $el.find('form[action*="eventMapDetail"]').first();
      const idx = $detailForm.find('input[name="idx"]').first().attr('value') || $el.find('input[name="idx"]').first().attr('value');
      const detailIdx = $detailForm.find('input[name="detailIdx"]').first().attr('value') || undefined;
      const detailQs = idx
        ? `idx=${encodeURIComponent(idx)}${detailIdx ? `&detailIdx=${encodeURIComponent(detailIdx)}` : ''}`
        : '';

      maps.push({
        id: `event-map-${detailIdx || idx || i}`,
        idx,
        detailIdx,
        detailPath: detailQs ? `/maimai-mobile/map/eventMapDetail/?${detailQs}` : undefined,
        name,
        type: 'Event',
        currentKm,
        totalKm,
        completed,
        endsAt,
        rewardSummary,
        bannerUrl: proxyImage(bannerSrc),
      });
    });
  }

  if (params.mapHtml) {
    const $ = cheerio.load(params.mapHtml);
    $('.m_10.m_t_0.f_0, .see_through_area > .f_0').each((i, el) => {
      const $el = $(el);
      // Skip outer wrappers that group multiple maps so completion badges never bleed across cards
      if ($el.find('.map_name_block').length !== 1) return;
      const name = $el.find('.map_name_block_inner, .map_name_block').first().text().trim();
      if (!name || seenMaps.has(name)) return;
      seenMaps.add(name);

      const kmText = $el.find('.basic_block').first().text();
      const wikiHit = getCachedChihoSync(name);
      const wikiTotal = wikiHit && wikiHit.totalKm > 0 ? wikiHit.totalKm : 0;
      const dist = parseMapDistanceText(kmText, wikiTotal);
      const hasCompBadge = hasVisibleCompleteStamp($el);
      const completed = hasCompBadge || dist.pairCompleted;
      const currentKm = completed && dist.currentKm === 0 && wikiTotal > 0 ? wikiTotal : dist.currentKm;
      const totalKm = dist.totalKm > 0 ? dist.totalKm : completed && currentKm > 0 ? currentKm : 0;
      const bannerSrc = $el.find('img').first().attr('src');
      const idx = $el.find('form[action*="mapDetail"] input[name="idx"], input[name="idx"]').first().attr('value');

      maps.push({
        id: `chiho-map-${idx || i}`,
        idx,
        detailPath: idx ? `/maimai-mobile/map/mapDetail/?idx=${encodeURIComponent(idx)}` : undefined,
        name,
        type: 'Chiho',
        currentKm,
        totalKm,
        completed,
        rewardSummary: completed
          ? 'Area Completed'
          : currentKm === 0
            ? 'Not started yet (0 km)'
            : `Current distance: ${currentKm.toLocaleString()} km`,
        bannerUrl: proxyImage(bannerSrc),
      });
    });
  }

  // Stamp Cards (/maimai-mobile/playerData/stampCard/) — captures BOTH active/in-progress AND completed stamp cards!
  const stampCards: StampCardItem[] = [];
  const seenStampKeys = new Set<string>();
  if (params.stampHtml) {
    const $ = cheerio.load(params.stampHtml);

    const parseStampCardEl = ($el: cheerio.Cheerio<any>, isPartnerHint: boolean, keyIdx: string) => {
      const htmlChunk = $el.html() || '';
      const cls = ($el.attr('class') || '').toLowerCase();
      const title =
        $el.find('.stampcard_inner_block').first().text().replace(/\s+/g, ' ').trim() ||
        $el.find('.stampcard_title, .f_14, .f_13, .f_12').first().text().replace(/\s+/g, ' ').trim() ||
        $el.find('img[alt]').first().attr('alt')?.trim() ||
        '';
      if (!title) return;

      const countMatches = [...htmlChunk.matchAll(/stamp_count_(\d{1,3})/gi)].map((m) =>
        parseInt(m[1], 10)
      );
      const stampedImgs = $el.find('img[src*="stamp_on"], img[src*="stamp_get"], img[src*="stamped"]').length;
      const ratioMatch = $el.text().match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
      const maxStamps = ratioMatch ? Math.max(1, parseInt(ratioMatch[2], 10)) : 10;
      const rawStamps = countMatches.length
        ? countMatches.reduce((mx, v) => (v > mx ? v : mx), 0)
        : ratioMatch
          ? parseInt(ratioMatch[1], 10)
          : stampedImgs;

      const active =
        $el.find('.stampcard_set, img[src*="stamp_set"], img[src*="setting"]').length > 0 ||
        cls.includes('stampcard_set');
      const completed =
        $el.find('.stampcard_comp, .stampcard_complete, img[src*="comp"], img[src*="complete"]').length > 0 ||
        cls.includes('comp') ||
        $el.closest('[class*="comp"], [name*="comp"]').length > 0 ||
        /complete/i.test($el.text()) ||
        rawStamps >= maxStamps;

      const img =
        $el
          .find('img')
          .map((_, im) => $(im).attr('src') || '')
          .get()
          .find((s) => Boolean(s) && !/btn_|comp|complete|setting|stamp_count|line_/i.test(s)) ||
        $el.find('img').first().attr('src');

      const lowerChunk = htmlChunk.toLowerCase();
      let rewardType: StampCardItem['rewardType'] = isPartnerHint || lowerChunk.includes('partner') ? 'Partner' : 'Icon';
      if (lowerChunk.includes('nameplate') || lowerChunk.includes('/plate/')) rewardType = 'Nameplate';
      else if (lowerChunk.includes('frame')) rewardType = 'Frame';

      const dedupeKey = `${title.toLowerCase()}::${rewardType}`;
      if (seenStampKeys.has(dedupeKey)) return;
      seenStampKeys.add(dedupeKey);

      stampCards.push({
        id: `stamp-${keyIdx}`,
        title,
        rewardType,
        stamps: completed ? maxStamps : Math.min(maxStamps, rawStamps),
        maxStamps,
        active,
        completed,
        imageUrl: proxyImage(img),
      });
    };

    $('.stampcard_container').each((ci, container) => {
      const $cont = $(container);
      const isPartner = ($cont.attr('name') || $cont.attr('class') || '').toLowerCase().includes('partner');
      $cont.find('.stampcard_block, .stampcard_comp_block, .see_through_block').each((i, el) => {
        const $el = $(el);
        if ($el.find('.stampcard_block').length > 0) return;
        if ($el.hasClass('see_through_block') && $el.parents('.see_through_block').length > 0) return;
        parseStampCardEl($el, isPartner, `${ci}-${i}`);
      });
    });

    // Capture any standalone completed or ungrouped stamp cards outside .stampcard_container
    $('.stampcard_block, .stampcard_comp_block, .stampcard_comp').each((i, el) => {
      const $el = $(el);
      const $card = $el.hasClass('stampcard_comp') && !$el.find('.stampcard_inner_block').length
        ? $el.closest('.stampcard_block, .see_through_block, .m_10')
        : $el;
      if (!$card.length || $card.find('.stampcard_block').length > 1) return;
      const isPartner = ($card.closest('[name*="partner"]').length > 0);
      parseStampCardEl($card, isPartner, `extra-${i}`);
    });

    // Sort: Active first -> In-progress -> Completed
    stampCards.sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        Number(a.completed) - Number(b.completed) ||
        b.stamps - a.stamps
    );
  }

  // Official Rankings (/maimai-mobile/ranking/deluxeRating/ or /ranking/)
  const rankings: RankingEntry[] = [];
  let rankingTitle = 'Official NET Ranking';
  if (params.rankingHtml) {
    const $ = cheerio.load(params.rankingHtml);
    const titleTxt = $('.ranking_title_block, .screw_block').first().text().replace(/\s+/g, ' ').trim();
    if (titleTxt) rankingTitle = titleTxt;

    $('.ranking_top_block, .ranking_block').each((i, el) => {
      const $el = $(el);
      const playerName =
        $el.find('.name_block, .f_14, .f_13').first().text().replace(/\s+/g, ' ').trim();
      if (!playerName) return;

      const rankText = $el.find('.ranking_rank_block').text().replace(/[^0-9]/g, '');
      const rankNum = parseInt(rankText, 10) || i + 1;
      const score =
        $el.find('.rating_block, .t_r, .f_r').first().text().replace(/\s+/g, ' ').trim() || '—';

      rankings.push({
        rank: rankNum,
        playerName,
        score,
        isYou: $el.hasClass('ranking_you') || $el.find('.ranking_you').length > 0,
      });
    });
  }

  return {
    source: 'live',
    upstreamRoutes: params.upstreamRoutes,
    maiMiles,
    missionSummary,
    missions,
    maps,
    stampCards,
    rankingTitle,
    rankings,
  };
}

// FIXED: Accurately parses ALL shop categories including wide Nameplates (/Plate/) and Frames (/Frame/) + post-exchange owned state!
export function parseShopData(html: string, upstreamRoute: string): ShopData {
  const $ = cheerio.load(html);
  const maiMiles = parseInt($('.mile_block').first().text().replace(/[^0-9]/g, ''), 10) || 0;
  const items: ShopItem[] = [];

  const genreCategoryMap: Record<string, ShopItem['category']> = {
    genre_1: 'Ticket',
    genre_2: 'Icon',
    genre_3: 'Tour Member',
    genre_4: 'Nameplate',
    genre_5: 'Frame',
    genre_6: 'Partner',
    genre_7: 'Present',
  };

  $('div.town_block[name^="genre_"]').each((gi, groupEl) => {
    const $group = $(groupEl);
    const genreKey = $group.attr('name') || '';
    // Avoid CSS selector string interpolation on untrusted attribute values
    if (!/^genre_\d+$/.test(genreKey)) return;
    const headerText = $('div')
      .filter((_, el) => $(el).attr('name') === genreKey)
      .first()
      .text()
      .toLowerCase();

    let category: ShopItem['category'] = genreCategoryMap[genreKey] || 'Ticket';
    if (headerText.includes('nameplate') || headerText.includes('plate')) category = 'Nameplate';
    else if (headerText.includes('frame')) category = 'Frame';
    else if (headerText.includes('ticket')) category = 'Ticket';
    else if (headerText.includes('tour') || headerText.includes('chara')) category = 'Tour Member';
    else if (headerText.includes('present')) category = 'Present';
    else if (headerText.includes('partner')) category = 'Partner';
    else if (headerText.includes('icon')) category = 'Icon';

    $group.find('.see_through_block.p_r.m_t_10.p_10, .see_through_block').each((i, el) => {
      const $el = $(el);
      if ($el.parents('.see_through_block').length > 0) return;

      // Pick the cleanest non-cost title across Ticket, Tour Member, Nameplate, Frame, and Present layouts
      const titleCandidates = $el
        .find('.p_t_10.p_b_5.f_14.break, .f_14.break, .f_13.break, .f_14, .f_13, .f_15')
        .map((_, t) => $(t).text().replace(/\s+/g, ' ').trim())
        .get()
        .filter((t) => t.length >= 2 && !/^[0-9,]+\s*maimile$/i.test(t) && !/^exchange$/i.test(t));

      const name = titleCandidates[0] || '';
      if (!name) return;

      const fullText = $el.text().replace(/\s+/g, ' ').trim();
      const infoBlock = $el.find('.f_12.gray.break, .f_12.break, .f_12, .f_11').text().replace(/\s+/g, ' ').trim();
      const costMatch = (infoBlock || fullText).replace(/,/g, '').match(/(\d+)\s*(?:maimile|mile)/i);
      const costMiles = costMatch ? parseInt(costMatch[1], 10) : 0;

      const $form = $el.find('form[action*="exchange"]').first();
      const formAction = $form.attr('action');
      const formFields = extractHiddenFields($, $form);
      const hasExchangeBtn =
        $form.length > 0 &&
        ($form.find('button, input[type="submit"], img.shop_change_btn').length > 0 || Boolean(formFields.idx));

      const ownedText = /already|owned|exchanged|obtained|can't have|cannot have|limit|所持済|交換済/i.test(
        infoBlock || fullText
      );
      const canExchange = hasExchangeBtn && !ownedText;
      const owned = ownedText || (!hasExchangeBtn && (category === 'Nameplate' || category === 'Frame' || category === 'Icon' || category === 'Partner' || category === 'Tour Member'));

      // Smart image selection: prioritize actual Plate / Frame / Chara / Icon / Shop artwork over button/coin icons!
      const allImgs = $el
        .find('img')
        .map((_, im) => ({
          src: $(im).attr('src') || '',
          cls: $(im).attr('class') || '',
        }))
        .get()
        .filter(({ src, cls }) => {
          const s = src.toLowerCase();
          const c = cls.toLowerCase();
          return (
            Boolean(src) &&
            !c.includes('shop_change_btn') &&
            !s.includes('btn_') &&
            !s.includes('mile') &&
            !s.includes('arrow') &&
            !s.includes('new_icon')
          );
        });

      const prioritizedImg =
        allImgs.find((x) => /\/(plate|frame|chara|icon|partner|ticket)\//i.test(x.src)) ||
        allImgs.find((x) => x.cls.includes('shop_img') || x.cls.includes('w_396') || x.cls.includes('w_112')) ||
        allImgs[0];

      // Auto-refine category from image path if needed
      if (prioritizedImg) {
        const lowerSrc = prioritizedImg.src.toLowerCase();
        if (lowerSrc.includes('/plate/')) category = 'Nameplate';
        else if (lowerSrc.includes('/frame/')) category = 'Frame';
      }

      const cleanDesc = infoBlock
        .replace(/([0-9,]+\s*maimile)/i, '')
        .replace(/\s+/g, ' ')
        .trim();

      items.push({
        id: `shop-${gi}-${i}-${formFields.idx || name}`,
        category,
        name,
        description: cleanDesc || (owned ? 'Already exchanged in your collection' : `Available in maiMile Shop (${category})`),
        costMiles,
        stockLabel: canExchange ? 'Available to exchange' : owned ? 'Exchanged / Owned' : 'Unavailable',
        owned,
        canExchange,
        rarity: detectTitleRarity($el.attr('class')),
        imageUrl: proxyImage(prioritizedImg?.src),
        formAction,
        formFields: Object.keys(formFields).length ? formFields : undefined,
      });
    });
  });

  return {
    source: 'live',
    upstreamRoute,
    maiMiles,
    items,
  };
}

// Parse full live Event Map / Chiho Area Detail page (/map/eventMapDetail/?idx=... or /map/mapDetail/?idx=...)
export function parseEventMapDetail(
  html: string,
  params: {
    id: string;
    type: 'Event' | 'Chiho';
    upstreamUrl: string;
    hintName?: string;
    hintCurrentKm?: number;
    hintTotalKm?: number;
    hintCompleted?: boolean;
  }
): EventMapDetail {
  const $ = cheerio.load(html);
  const parsedName =
    $('.mapdetail_name_block_inner, .mapdetail_name_block, .map_name_block_inner, .map_name_block, .screw_block')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim();
  const name = parsedName || params.hintName || 'Event Area Details';
  const period =
    $('.t_r.f_11.white, .f_11.white, .f_12.t_c').first().text().replace(/\s+/g, ' ').trim() ||
    undefined;

  const bannerSrc =
    $('.eventmapdetail_img_block img, .mapdetail_img_block img, .mapdetail_map_img, .mapdetail_map_img_dx, .map_img_block img')
      .filter((_, im) => {
        const s = ($(im).attr('src') || '').toLowerCase();
        return !s.includes('btn_') && !s.includes('comp') && !s.includes('line_') && !s.includes('back_map');
      })
      .first()
      .attr('src') || undefined;

  // Extract currentKm strictly from the map distance header (never from milestone labels or whole-body regex!)
  const headerBlockText = $(
    '.mapdetail_total, .mapdetail_total_dx, .eventmapdetail_img_block + .see_through_block .basic_block, .map_img_block + .see_through_block .basic_block'
  )
    .first()
    .text();
  const hintTotal = typeof params.hintTotalKm === 'number' && params.hintTotalKm > 0 ? params.hintTotalKm : 0;
  const headerDist = parseMapDistanceText(headerBlockText, hintTotal);

  let currentKm = 0;
  let explicitTotalKm = 0;

  if (headerDist.hasDistance && !headerDist.isRemainingOnly) {
    currentKm = headerDist.currentKm;
    explicitTotalKm = headerDist.totalKm;
  } else if (typeof params.hintCurrentKm === 'number' && !Number.isNaN(params.hintCurrentKm) && params.hintCurrentKm >= 0) {
    // Prefer the exact distance reported on the /map/ or /map/eventMap/ summary card over ambiguous detail text
    currentKm = params.hintCurrentKm;
    explicitTotalKm = hintTotal;
  } else if (headerDist.hasDistance) {
    currentKm = headerDist.currentKm;
    explicitTotalKm = headerDist.totalKm;
  }

  if (explicitTotalKm === 0 && hintTotal > 0) {
    explicitTotalKm = hintTotal;
  }

  const hasDetailCompBadge = hasVisibleCompleteStamp($);
  // SEGA renders map_bonus_next.png for the next locked reward and .gray_img for future locked rewards
  let hasAnyLockedMilestone =
    $('img[src*="map_bonus_next"], img.gray_img, .collection_lock_img').length > 0;
  const milestones: EventMapMilestone[] = [];
  const seen = new Set<string>();

  // Parse SEGA's ordered milestone reward cells (.see_through_area table td .basic_block)
  const rewardTableCells = $('.see_through_area table td .basic_block');
  if (rewardTableCells.length > 0) {
    rewardTableCells.each((i, el) => {
      const $cell = $(el);
      const imgSrc = $cell
        .find('img')
        .filter((_, im) => {
          const s = ($(im).attr('src') || '').toLowerCase();
          return (
            Boolean(s) &&
            !s.includes('map_bonus_get') &&
            !s.includes('map_bonus_next') &&
            !s.includes('map_complete') &&
            !s.includes('btn_') &&
            !s.includes('line_')
          );
        })
        .first()
        .attr('src');
      if (!imgSrc) return;
      const lowerImg = imgSrc.toLowerCase();
      let rewardType: EventMapMilestone['rewardType'] = 'Item';
      if (lowerImg.includes('trophy')) rewardType = 'Title';
      else if (lowerImg.includes('/plate/')) rewardType = 'Nameplate';
      else if (lowerImg.includes('/frame/')) rewardType = 'Frame';
      else if (lowerImg.includes('/music/') || lowerImg.includes('jacket')) rewardType = 'Song';
      else if (lowerImg.includes('/chara/')) rewardType = 'Tour Member';
      else if (lowerImg.includes('/partner/')) rewardType = 'Partner';
      else if (lowerImg.includes('/icon/')) rewardType = 'Icon';

      const isGot = $cell.find('img[src*="map_bonus_get"]').length > 0;
      const isLocked =
        $cell.find('img[src*="map_bonus_next"], img.gray_img').length > 0 || !isGot;
      if (isLocked) hasAnyLockedMilestone = true;

      milestones.push({
        id: `sega-ms-${i}`,
        distanceKm: 0,
        rewardName: `${rewardType} Reward #${i + 1}`,
        rewardType,
        unlocked: isGot && !isLocked,
        remainingToUnlockKm: 0,
        imageUrl: proxyImage(imgSrc),
      });
    });
  }

  $(
    '.mapdetail_bonus_trophy_block, .mapdetail_bonus_nameplate_block, .mapdetail_bonus_frame_block, .mapdetail_bonus_icon_block, .see_through_block, .basic_block'
  ).each((i, el) => {
    const $el = $(el);
    if ($el.parents('.see_through_block').length > 0 && !$el.attr('class')?.includes('mapdetail_bonus')) {
      return;
    }
    const text = $el.text().replace(/\s+/g, ' ').trim();
    if (!text || text.length < 3) return;

    const distMatch = text.replace(/,/g, '').match(/(\d+)\s*km/i);
    const hasRewardClass = ($el.attr('class') || '').includes('mapdetail_bonus');
    if (!distMatch && !hasRewardClass) return;

    const rewardName =
      $el
        .find('.f_14, .f_13, .trophy_inner_block, .music_name_block')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() || text.replace(/^\d+\s*km\s*/i, '').slice(0, 70);

    if (!rewardName || seen.has(`${distMatch?.[1] || i}:${rewardName}`)) return;
    seen.add(`${distMatch?.[1] || i}:${rewardName}`);

    const cls = ($el.attr('class') || '').toLowerCase();
    const imgSrc = $el
      .find('img')
      .filter((_, im) => {
        const s = ($(im).attr('src') || '').toLowerCase();
        return (
          Boolean(s) &&
          !s.includes('btn_') &&
          !s.includes('icon_get') &&
          !s.includes('comp') &&
          !s.includes('line_') &&
          !s.includes('bg_clear') &&
          !s.includes('walk_') &&
          !s.includes('load_') &&
          !s.includes('lock') &&
          !s.includes('arrow')
        );
      })
      .first()
      .attr('src');
    const lowerImg = (imgSrc || '').toLowerCase();

    let rewardType: EventMapMilestone['rewardType'] = 'Item';
    if (cls.includes('trophy') || lowerImg.includes('trophy')) rewardType = 'Title';
    else if (cls.includes('nameplate') || lowerImg.includes('/plate/')) rewardType = 'Nameplate';
    else if (cls.includes('frame') || lowerImg.includes('/frame/')) rewardType = 'Frame';
    else if (lowerImg.includes('/music/') || lowerImg.includes('jacket')) rewardType = 'Song';
    else if (lowerImg.includes('/chara/')) rewardType = 'Tour Member';
    else if (lowerImg.includes('/partner/')) rewardType = 'Partner';
    else if (lowerImg.includes('/icon/')) rewardType = 'Icon';

    const distanceKm = distMatch ? parseInt(distMatch[1], 10) : 0;
    const hasLockIcon =
      $el.find('.collection_lock_img, img[src*="lock"], img[src*="question"], img[src*="hatena"], img[src*="secret"], img[src*="unknown"]').length > 0 ||
      /^\?{2,}$/.test(rewardName.trim());
    if (hasLockIcon) hasAnyLockedMilestone = true;

    const hasExplicitGet =
      $el.find('img[src*="icon_get"], .circle_reward_get').length > 0 && !hasLockIcon;

    const unlocked = hasLockIcon
      ? false
      : distanceKm > 0
        ? currentKm >= distanceKm
        : currentKm > 0 || hasExplicitGet;

    milestones.push({
      id: `ms-${i}`,
      distanceKm,
      rewardName,
      rewardType,
      unlocked,
      remainingToUnlockKm: unlocked ? 0 : Math.max(0, distanceKm - currentKm),
      imageUrl: proxyImage(imgSrc),
    });
  });

  const sortedMilestones = milestones.sort((a, b) => a.distanceKm - b.distanceKm);
  const maxMilestoneKm = sortedMilestones.reduce((mx, m) => (m.distanceKm > mx ? m.distanceKm : mx), 0);

  // Only treat as explicitly completed if SEGA rendered a real COMPLETE stamp with no locked rewards
  const hasVerifiedCompleteBadge =
    !hasAnyLockedMilestone &&
    (hasDetailCompBadge || (Boolean(params.hintCompleted) && currentKm > 0 && (explicitTotalKm === 0 || currentKm >= explicitTotalKm)));

  const resolvedTotal = Math.max(
    explicitTotalKm,
    maxMilestoneKm,
    currentKm > 0 && hasVerifiedCompleteBadge ? currentKm : 0
  );

  // Never mark completed if any milestone is locked, or if traveled distance is strictly below resolvedTotal
  const belowTotal = resolvedTotal > 0 && currentKm > 0 && currentKm < resolvedTotal;
  const completed =
    !hasAnyLockedMilestone &&
    !belowTotal &&
    (hasVerifiedCompleteBadge ||
      headerDist.pairCompleted ||
      (currentKm > 0 && maxMilestoneKm > 0 && resolvedTotal > 0 && currentKm >= resolvedTotal));

  // Re-sync milestone unlocked flags with final completed state
  for (const ms of sortedMilestones) {
    if (completed) {
      ms.unlocked = true;
      ms.remainingToUnlockKm = 0;
    } else if (ms.distanceKm > 0) {
      ms.unlocked = currentKm >= ms.distanceKm;
      ms.remainingToUnlockKm = ms.unlocked ? 0 : Math.max(0, ms.distanceKm - currentKm);
    } else if (ms.id.startsWith('sega-ms-')) {
      // Preserve explicit map_bonus_get / gray_img state from SEGA reward cells
      ms.remainingToUnlockKm = 0;
    } else {
      ms.unlocked = currentKm > 0 && ms.unlocked;
      ms.remainingToUnlockKm = 0;
    }
  }

  return {
    id: params.id,
    name,
    type: params.type,
    period,
    currentKm,
    totalKm: resolvedTotal,
    remainingKm: completed ? 0 : resolvedTotal > 0 ? Math.max(0, resolvedTotal - currentKm) : 0,
    completed,
    hasCompleteBadge: hasVerifiedCompleteBadge,
    hasLockedMilestones: hasAnyLockedMilestone,
    bannerUrl: proxyImage(bannerSrc),
    description:
      $('.town_block .f_12, .see_through_block .f_12').first().text().replace(/\s+/g, ' ').trim() ||
      undefined,
    upstreamUrl: params.upstreamUrl,
    milestones: sortedMilestones,
    source: 'live',
  };
}

// Enrich an EventMapDetail with accurate milestone rewards, totalKm, version, and unlock states from Gamerch wiki
export function enrichEventMapDetailWithGamerch(
  detail: EventMapDetail,
  wiki: GamerchChihoEntry | null
): EventMapDetail {
  if (!wiki || wiki.milestones.length === 0) return detail;

  const segaImageByKm = new Map<number, string>();
  const orderedSegaImages: string[] = [];
  for (const m of detail.milestones) {
    if (m.imageUrl) {
      orderedSegaImages.push(m.imageUrl);
      if (m.distanceKm > 0 && !segaImageByKm.has(m.distanceKm)) {
        segaImageByKm.set(m.distanceKm, m.imageUrl);
      }
    }
  }

  const totalKm = Math.max(wiki.totalKm, detail.totalKm > detail.currentKm ? detail.totalKm : 0) || wiki.totalKm;
  // Strictly recompute completion against real wiki totalKm & SEGA locked-milestone flags:
  // Never mark completed when currentKm is strictly below totalKm or SEGA showed locked reward cells!
  const underTotal = totalKm > 0 && detail.currentKm > 0 && detail.currentKm < totalKm;
  const completed =
    !detail.hasLockedMilestones &&
    !underTotal &&
    ((totalKm > 0 && detail.currentKm > 0 && detail.currentKm >= totalKm) ||
      (detail.hasCompleteBadge === true && (detail.currentKm === 0 || totalKm === 0 || detail.currentKm >= totalKm)));
  const currentKm = completed && detail.currentKm === 0 && totalKm > 0 ? totalKm : detail.currentKm;
  const remainingKm = completed ? 0 : Math.max(0, totalKm - currentKm);

  const canMatchByIndex = orderedSegaImages.length === wiki.milestones.length;
  const enrichedMilestones: EventMapMilestone[] = wiki.milestones.map((wm, idx) => {
    const unlocked = completed
      ? true
      : wm.distanceKm === 0
        ? currentKm > 0
        : currentKm >= wm.distanceKm;
    return {
      id: `wiki-ms-${idx}-${wm.distanceKm}`,
      distanceKm: wm.distanceKm,
      rewardName: wm.rewardName,
      rewardType: wm.rewardType,
      unlocked,
      remainingToUnlockKm: unlocked ? 0 : Math.max(0, wm.distanceKm - currentKm),
      imageUrl: segaImageByKm.get(wm.distanceKm) || (canMatchByIndex ? orderedSegaImages[idx] : undefined),
    };
  });

  return {
    ...detail,
    releaseVersion: wiki.version || detail.releaseVersion,
    period: detail.period || wiki.period,
    currentKm,
    totalKm,
    remainingKm,
    completed,
    wikiUrl: wiki.wikiUrl,
    wikiEnriched: true,
    milestones: enrichedMilestones,
  };
}

// FIXED: Matches exact /maimai-mobile/circle/, /circleMember/, /circleRanking/, /circlePointReward/, /circle/festa/, /festaRanking, /festaHistory DOM!
export function parseCircleData(params: {
  circleHtml?: string;
  memberHtml?: string;
  rankingHtml?: string;
  rewardHtml?: string;
  festaHtml?: string;
  festaRankingHtml?: string;
  festaHistoryHtml?: string;
  upstreamRoutes: string[];
}): CircleData {
  const $ = cheerio.load(params.circleHtml || '');
  const $profile = $('#circleProfile').length ? $('#circleProfile') : $('body');

  const circleName =
    $profile.find('.circle_profile_circle_name').first().text().trim() ||
    $('.screw_block').first().text().trim() ||
    'Not in a Circle';
  const circleId = $profile.find('.circle_profile_circle_code').first().text().trim() || '—';
  const circleClass =
    $profile.find('.circle_profile_class').first().text().trim() ||
    $('.circle_class_table').first().text().replace(/\s+/g, ' ').trim().slice(0, 24) ||
    '—';
  const greeting =
    $profile.find('.circle_profile_user_name_frame').first().text().replace(/\s+/g, ' ').trim() ||
    'Synced live from Circle';
  const tags = $profile
    .find('.circle_profile_tag_bg')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean);

  const totalPoints =
    parseInt($('.circle_totalpoint_point').first().text().replace(/[^0-9]/g, ''), 10) || 0;
  const currentRank =
    parseInt($('.circle_pointranking_point').first().text().replace(/[^0-9]/g, ''), 10) || 0;
  const resetInfo = $('.town_block .red').first().text().replace(/\s+/g, ' ').trim() || undefined;
  const nextRewardText =
    $('.circle_pointreward_block').first().text().replace(/\s+/g, ' ').trim() || undefined;

  const challengeBlock = $('.circle_challenge_block').first();
  const challengeTitle =
    challengeBlock.find('.f_14, .f_13').first().text().replace(/\s+/g, ' ').trim() ||
    'Circle Challenge Song';
  const challengeAchivText = challengeBlock.find('.circle_challenge_achiv_text').text().trim();
  const gaugeMatch = challengeBlock.find('.circle_challenge_gauge_status').text().replace(/,/g, '').match(/(\d+)\s*\/\s*(\d+)/);

  const joined = Boolean(
    params.circleHtml &&
      ($profile.find('.circle_profile_circle_name').length > 0 || totalPoints > 0)
  );

  // Members (/maimai-mobile/circle/circleMember/)
  const members: CircleMember[] = [];
  let memberCount = 0;
  let maxMembers = 20;

  if (params.memberHtml) {
    const $m = cheerio.load(params.memberHtml);
    const countMatch = $m('.basic_block').first().text().match(/(\d+)\s*\/\s*(\d+)/);
    if (countMatch) {
      memberCount = parseInt(countMatch[1], 10);
      maxMembers = parseInt(countMatch[2], 10);
    }

    $m('.see_through_block.p_r.m_15.m_t_5.p_10').each((i, el) => {
      const $row = $m(el);
      const name = $row.find('.name_block').first().text().trim();
      if (!name) return;
      const rating = parseInt($row.find('.rating_block').first().text().replace(/[^0-9]/g, ''), 10) || 0;
      const ptMatch = $row.text().replace(/,/g, '').match(/(\d+)\s*(?:pt|pts|point)/i);
      const points = ptMatch ? parseInt(ptMatch[1], 10) : 0;
      const rowText = $row.text();
      const role: CircleMember['role'] = /leader/i.test(rowText)
        ? /sub/i.test(rowText)
          ? 'Sub-Leader'
          : 'Leader'
        : 'Member';

      const iconSrc =
        $row.find('img.w_112, img.f_l').filter((_, im) => {
          const s = ($m(im).attr('src') || '').toLowerCase();
          return !s.includes('course_rank') && !s.includes('class_rank') && !s.includes('rating_base') && !s.includes('btn_');
        }).first().attr('src') ||
        $row.find('img[src*="/img/Icon/"], img[src*="icon/"]').first().attr('src');

      members.push({
        id: `cm-${i}-${name}`,
        name,
        role,
        rating,
        points,
        lastActive: 'Circle Member',
        iconUrl: proxyImage(iconSrc),
      });
    });
    if (!memberCount) memberCount = members.length;
  }

  // Point Rewards (/maimai-mobile/circle/circlePointReward/)
  const rewards: CircleReward[] = [];
  if (params.rewardHtml) {
    const $rw = cheerio.load(params.rewardHtml);
    $rw('.see_through_area .see_through_block, .circle_pointreward_block').each((i, el) => {
      const $el = $rw(el);
      const txt = $el.text().replace(/\s+/g, ' ').trim();
      if (!txt) return;
      const ptMatch = txt.replace(/,/g, '').match(/(\d+)\s*(?:pt|point)/i);
      const rewardName = $el.find('.circle_reward_text, .f_13, .f_12').first().text().trim() || txt.slice(0, 60);
      rewards.push({
        id: `cr-${i}`,
        milestonePoints: ptMatch ? parseInt(ptMatch[1], 10) : (i + 1) * 1000,
        rewardName,
        rewardType: 'Reward',
        claimed: $el.find('.circle_reward_get, img[src*="get"]').length > 0,
      });
    });
  }

  // Helper to extract rank numbers rendered either as text OR as individual digit <img> sprites in .ranking_rank_block
  const extractRankNumber = ($doc: cheerio.CheerioAPI, $row: cheerio.Cheerio<any>): number => {
    const $rankBlock = $row.find('.ranking_rank_block, .ranking_2p_rank_num, .ranking_2p_rank').first();
    if ($rankBlock.length) {
      const txtDigits = $rankBlock.text().replace(/[^0-9]/g, '');
      if (txtDigits) {
        const parsed = parseInt(txtDigits, 10);
        if (!Number.isNaN(parsed) && parsed > 0) return parsed;
      }
      const imgDigits: string[] = [];
      $rankBlock.find('img').each((_, im) => {
        const alt = ($doc(im).attr('alt') || '').trim();
        if (/^\d+$/.test(alt)) {
          imgDigits.push(alt);
          return;
        }
        const src = ($doc(im).attr('src') || '').split('?')[0];
        const file = src.split('/').pop() || '';
        // Skip purely decorative/ordinal suffix images (e.g., th.png, crown.png, rank_icon.png)
        if (/^(?:st|nd|rd|th|crown|icon|dot|comma|slash|unit|txt)\./i.test(file)) return;
        const m = file.match(/(?:^|[^0-9])(\d+)(?:st|nd|rd|th)?\.(?:png|jpg|jpeg|webp|gif)$/i);
        if (m) imgDigits.push(m[1]);
      });
      if (imgDigits.length > 0) {
        const parsed = parseInt(imgDigits.join(''), 10);
        if (!Number.isNaN(parsed) && parsed > 0) return parsed;
      }
    }
    const rowRankText = $row.text().replace(/,/g, '');
    const ordMatch = rowRankText.match(/(?:^|\s)(\d{1,7})\s*(?:位|st|nd|rd|th)(?:\s|$)/i);
    if (ordMatch) {
      const parsed = parseInt(ordMatch[1], 10);
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    }
    return 0;
  };

  // Circle Point Ranking (/maimai-mobile/circle/circleRanking/)
  const rankings: CircleRankingRow[] = [];
  if (params.rankingHtml) {
    const $rk = cheerio.load(params.rankingHtml);
    $rk('.ranking_top_block, .ranking_block').each((i, el) => {
      const $el = $rk(el);
      const parsedRank = extractRankNumber($rk, $el);
      const rankNum = parsedRank > 0 ? parsedRank : i + 1;
      const $inner = $el.find('.ranking_top_inner_block, .ranking_inner_block').first();
      const innerText = ($inner.length ? $inner : $el).text().replace(/\s+/g, ' ').trim();

      const $cleanClone = ($inner.length ? $inner : $el).clone();
      $cleanClone
        .find(
          '.ranking_rank_block, .ranking_music_date, .ranking_music_date_1day, .ranking_music_date_7day, .circle_profile_class, .t_r, .f_r, script, style'
        )
        .remove();

      let name =
        $cleanClone
          .find('.circle_profile_circle_name, .ranking_circle_name, .name_block, .f_14, .f_13')
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim() || $cleanClone.text().replace(/\s+/g, ' ').trim();

      name = name
        .replace(/\d{4}\/\d{2}\/\d{2}(?:\s+\d{2}:\d{2})?/g, '')
        .replace(/[0-9,]+\s*(?:PT|FP|points?)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!name) return;

      const ptMatch =
        innerText.replace(/,/g, '').match(/(\d+)\s*(?:pt|point)/i) ||
        $el.find('.t_r, .f_r').text().replace(/,/g, '').match(/(\d+)/);
      const pts = ptMatch ? parseInt(ptMatch[1], 10) : 0;

      rankings.push({
        rank: rankNum,
        circleName: name,
        circleClass: $el.find('.circle_profile_class').text().trim() || '—',
        totalPoints: pts,
        isYourCircle: $el.hasClass('ranking_you') || (Boolean(circleName) && name === circleName),
      });
    });
  }

  // FIXED CiRCLE FESTA parser using exact live common.css selectors:
  // .festa_theme_text, .festa_theme_image, .festa_your_circle_team_name, .festa_your_circle_name,
  // .festa_your_circle_total_point, .festa_your_circle_to_point_reward, .festa_your_circle_user_total_point,
  // .festa_team_jacking_rate_left/center/right -> .festa_team_jacking_rate_label + .festa_team_jacking_rate_value,
  // .festa_team_jacking_gauge_bg > div, .festa_top_ranking, .festa_history_area!
  const festaTeams: FestaTeam[] = [];
  const festaTopRankings: FestaRankingRow[] = [];
  const festaHistory: FestaHistoryItem[] = [];
  let festaActive = false;
  let festaTheme = 'CiRCLE FESTA';
  let festaThemeImageUrl: string | undefined;
  let festaPeriod = 'Active Season';
  let yourTeamName: string | undefined;
  let yourCircleName: string | undefined;
  let yourFestaPoints = 0;
  let circleFestaPoints: number | undefined;
  let toNextRewardText: string | undefined;

  const parsePctNum = (txt: string): number | null => {
    const m = txt.replace(/％/g, '%').match(/([0-9]+(?:\.[0-9]+)?)/);
    return m ? parseFloat(m[1]) : null;
  };

  if (params.festaHtml) {
    const $f = cheerio.load(params.festaHtml);

    yourTeamName =
      $f('.festa_your_circle_team_name, .festa_your_circle_team_name_for_jacking')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() || undefined;
    yourCircleName =
      $f('.festa_your_circle_name, .festa_your_circle_place_name, .festa_your_circle_place_name_long')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() || undefined;

    const circlePtRaw = $f('.festa_your_circle_total_point').first().text().replace(/[^0-9]/g, '');
    if (circlePtRaw) circleFestaPoints = parseInt(circlePtRaw, 10) || 0;

    const userPtRaw = $f('.festa_your_circle_user_total_point').first().text().replace(/[^0-9]/g, '');
    if (userPtRaw) {
      yourFestaPoints = parseInt(userPtRaw, 10) || 0;
    } else if (circleFestaPoints !== undefined) {
      yourFestaPoints = circleFestaPoints;
    }

    const toRewardRaw = $f('.festa_your_circle_to_point_reward').first().text().replace(/\s+/g, ' ').trim();
    if (toRewardRaw) toNextRewardText = toRewardRaw;

    const themeCand =
      $f('.festa_theme_text, .festa_title, .screw_block').first().text().replace(/\s+/g, ' ').trim();
    if (themeCand) festaTheme = themeCand;

    const themeImgSrc = $f('.festa_theme_image').first().attr('src');
    if (themeImgSrc) festaThemeImageUrl = proxyImage(themeImgSrc);

    const periodCand = $f('.festa_vote_period, .festa_history_period').first().text().replace(/\s+/g, ' ').trim();
    if (periodCand) festaPeriod = periodCand;

    // Extract inline background colors & widths from .festa_team_jacking_gauge_bg > div
    // Strictly validate extracted colors against safe hex syntax to prevent Emotion sx CSS injection
    const defaultColors = ['#0ea5e9', '#ec4899', '#f59e0b'];
    const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
    const gaugeDivs = $f('.festa_team_jacking_gauge_bg > div')
      .map((idx, d) => {
        const style = $f(d).attr('style') || '';
        const bgMatch = style.match(/background(?:-color)?\s*:\s*([^;]+)/i);
        const wMatch = style.match(/width\s*:\s*([0-9.]+)%/i);
        const rawColor = bgMatch ? bgMatch[1].trim() : '';
        const safeColor = SAFE_HEX_COLOR_RE.test(rawColor)
          ? rawColor
          : defaultColors[idx % defaultColors.length];
        return {
          color: safeColor,
          widthPct: wMatch ? parseFloat(wMatch[1]) : null,
        };
      })
      .get();

    // Primary strategy: read the 3 exact left/center/right Jacking Rate blocks!
    const rateBlocks = [
      $f('.festa_team_jacking_rate_left, .festa_team_jacking_rate_left_for_place').first(),
      $f('.festa_team_jacking_rate_center, .festa_team_jacking_rate_center_for_place').first(),
      $f('.festa_team_jacking_rate_right, .festa_team_jacking_rate_right_for_place').first(),
    ].filter(($b) => $b.length > 0);

    if (rateBlocks.length > 0) {
      festaActive = true;
      rateBlocks.forEach(($b, idx) => {
        const label =
          $b
            .find('.festa_team_jacking_rate_label, .festa_team_jacking_rate_for_place_label')
            .first()
            .text()
            .replace(/\s+/g, ' ')
            .trim() || `Team ${idx + 1}`;
        const valText =
          $b
            .find('.festa_team_jacking_rate_value, .festa_team_jacking_rate_for_place_value')
            .first()
            .text()
            .trim() || $b.text();
        const pct = parsePctNum(valText) ?? gaugeDivs[idx]?.widthPct ?? Math.round((100 / rateBlocks.length) * 10) / 10;

        festaTeams.push({
          id: `festa-team-${idx + 1}`,
          name: label,
          sharePct: pct,
          points: 0,
          color: gaugeDivs[idx]?.color || defaultColors[idx % defaultColors.length],
          voted: Boolean(yourTeamName && (label.includes(yourTeamName) || yourTeamName.includes(label))),
        });
      });
    } else if (gaugeDivs.length > 0) {
      // Fallback: build teams directly from the gauge bar divs
      festaActive = true;
      gaugeDivs.forEach((gd, idx) => {
        festaTeams.push({
          id: `festa-team-${idx + 1}`,
          name: `Team ${idx + 1}`,
          sharePct: gd.widthPct ?? Math.round((100 / gaugeDivs.length) * 10) / 10,
          points: 0,
          color: gd.color,
        });
      });
    } else if (yourTeamName || yourFestaPoints > 0 || (circleFestaPoints ?? 0) > 0) {
      festaActive = true;
    }

    // Helper to parse FESTA ranking list (Top 3 + Ellipsis + Circles Around Your Circle)
    const parseFestaRankingRows = ($doc: cheerio.CheerioAPI): FestaRankingRow[] => {
      const rows: FestaRankingRow[] = [];
      let passedEllipsis = false;
      let topIdx = 0;

      $doc('.festa_ranking_ellipsis_area, .ranking_top_block, .ranking_block').each((_, el) => {
        const $row = $doc(el);
        if ($row.hasClass('festa_ranking_ellipsis_area')) {
          passedEllipsis = true;
          return;
        }

        const isTopBlock = $row.hasClass('ranking_top_block');
        if (!isTopBlock && rows.length >= 3 && rows.every((r) => r.section === 'top')) {
          passedEllipsis = true;
        }

        const rawRank = extractRankNumber($doc, $row);
        const section: 'top' | 'around_you' =
          !passedEllipsis && (isTopBlock || (rawRank > 0 && rawRank <= 3 && topIdx < 3))
            ? 'top'
            : 'around_you';
        if (section === 'top') topIdx += 1;

        const rankNum = rawRank > 0 ? rawRank : section === 'top' ? topIdx : 0;

        const teamLabel =
          $row.find('.festa_ranking_team_label').first().text().replace(/\s+/g, ' ').trim() || undefined;

        const rawRowText = $row.text().replace(/\s+/g, ' ').trim();
        const dateMatch = rawRowText.match(/(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2})/);
        const updatedAt =
          $row.find('.ranking_music_date, .ranking_music_date_1day, .ranking_music_date_7day').first().text().replace(/\s+/g, ' ').trim() ||
          dateMatch?.[1] ||
          undefined;

        const ptMatch = rawRowText.replace(/,/g, '').match(/(\d+)\s*(FP|PT|point)/i);
        const rawPtsEl = $row.find('.t_r, .f_r').filter((__, e) => /\d/.test($doc(e).text())).last().text().replace(/\s+/g, ' ').trim();
        const pts = ptMatch
          ? `${parseInt(ptMatch[1], 10).toLocaleString('en-US')} ${ptMatch[2].toUpperCase() === 'POINT' ? 'FP' : ptMatch[2].toUpperCase()}`
          : rawPtsEl || '—';

        // Extract clean Circle / Player name without team label, timestamp, or FP/PT suffix
        const $inner = $row.find('.ranking_top_inner_block, .ranking_inner_block').first();
        const $cleanClone = ($inner.length ? $inner : $row).clone();
        $cleanClone
          .find('.festa_ranking_team_label, .ranking_rank_block, .ranking_music_date, .ranking_music_date_1day, .ranking_music_date_7day, .t_r, .f_r, script, style')
          .remove();

        let name =
          $cleanClone.find('.circle_profile_circle_name, .name_block, .f_14, .f_13').first().text().replace(/\s+/g, ' ').trim() ||
          $cleanClone.text().replace(/\s+/g, ' ').trim();

        if (teamLabel && name.startsWith(teamLabel)) {
          name = name.slice(teamLabel.length).trim();
        }
        name = name
          .replace(/\d{4}\/\d{2}\/\d{2}(?:\s+\d{2}:\d{2})?/g, '')
          .replace(/[0-9,]+\s*(?:FP|PT|points?)\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim();

        if (!name) name = rankNum > 0 ? `Entry #${rankNum}` : 'Circle Entry';

        rows.push({
          rank: rankNum,
          section,
          name,
          teamLabel,
          updatedAt,
          points: pts,
          isYou:
            $row.hasClass('ranking_you') ||
            (Boolean(yourCircleName) && name === yourCircleName) ||
            (Boolean(circleName) && name === circleName),
        });
      });

      return rows;
    };

    festaTopRankings.push(...parseFestaRankingRows($f));
  }

  // Supplement rankings & points from /maimai-mobile/circle/festa/festaRanking
  if (params.festaRankingHtml) {
    const $fr = cheerio.load(params.festaRankingHtml);
    if (yourFestaPoints === 0) {
      const p = parseInt(
        $fr('.festa_ranking_your_point_block, .festa_ranking_your_circle_point_block')
          .first()
          .text()
          .replace(/[^0-9]/g, ''),
        10
      );
      if (!Number.isNaN(p) && p > 0) yourFestaPoints = p;
    }

    const rankingPageRows: FestaRankingRow[] = [];
    let passedEllipsis = false;
    let topIdx = 0;
    $fr('.festa_ranking_ellipsis_area, .ranking_top_block, .ranking_block').each((_, el) => {
      const $row = $fr(el);
      if ($row.hasClass('festa_ranking_ellipsis_area')) {
        passedEllipsis = true;
        return;
      }
      const isTopBlock = $row.hasClass('ranking_top_block');
      if (!isTopBlock && rankingPageRows.length >= 3 && rankingPageRows.every((r) => r.section === 'top')) {
        passedEllipsis = true;
      }
      const rawRank = extractRankNumber($fr, $row);
      const section: 'top' | 'around_you' =
        !passedEllipsis && (isTopBlock || (rawRank > 0 && rawRank <= 3 && topIdx < 3))
          ? 'top'
          : 'around_you';
      if (section === 'top') topIdx += 1;
      const rankNum = rawRank > 0 ? rawRank : section === 'top' ? topIdx : 0;

      const teamLabel = $row.find('.festa_ranking_team_label').first().text().replace(/\s+/g, ' ').trim() || undefined;
      const rawRowText = $row.text().replace(/\s+/g, ' ').trim();
      const dateMatch = rawRowText.match(/(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2})/);
      const updatedAt = dateMatch?.[1];
      const ptMatch = rawRowText.replace(/,/g, '').match(/(\d+)\s*(FP|PT|point)/i);
      const pts = ptMatch
        ? `${parseInt(ptMatch[1], 10).toLocaleString('en-US')} ${ptMatch[2].toUpperCase() === 'POINT' ? 'FP' : ptMatch[2].toUpperCase()}`
        : $row.find('.t_r, .f_r').last().text().replace(/\s+/g, ' ').trim() || '—';

      const $inner = $row.find('.ranking_top_inner_block, .ranking_inner_block').first();
      const $cleanClone = ($inner.length ? $inner : $row).clone();
      $cleanClone
        .find('.festa_ranking_team_label, .ranking_rank_block, .ranking_music_date, .ranking_music_date_1day, .ranking_music_date_7day, .t_r, .f_r, script, style')
        .remove();
      let name =
        $cleanClone.find('.circle_profile_circle_name, .name_block, .f_14, .f_13').first().text().replace(/\s+/g, ' ').trim() ||
        $cleanClone.text().replace(/\s+/g, ' ').trim();
      if (teamLabel && name.startsWith(teamLabel)) name = name.slice(teamLabel.length).trim();
      name = name
        .replace(/\d{4}\/\d{2}\/\d{2}(?:\s+\d{2}:\d{2})?/g, '')
        .replace(/[0-9,]+\s*(?:FP|PT|points?)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!name) return;

      rankingPageRows.push({
        rank: rankNum,
        section,
        name,
        teamLabel,
        updatedAt,
        points: pts,
        isYou:
          $row.hasClass('ranking_you') ||
          (Boolean(yourCircleName) && name === yourCircleName) ||
          (Boolean(circleName) && name === circleName),
      });
    });

    const existingRealRanks = festaTopRankings.filter((r) => r.section === 'around_you' && r.rank > 0).length;
    const newRealRanks = rankingPageRows.filter((r) => r.section === 'around_you' && r.rank > 0).length;
    if (festaTopRankings.length === 0 || (rankingPageRows.length > 0 && newRealRanks > existingRealRanks)) {
      festaTopRankings.length = 0;
      festaTopRankings.push(...rankingPageRows);
    }
  }

  // Parse Past FESTA History from /maimai-mobile/circle/festa/festaHistory using exact .festa_history_area classes!
  if (params.festaHistoryHtml) {
    const $fh = cheerio.load(params.festaHistoryHtml);
    $fh('.festa_history_area, .p_r.m_b_15').each((i, el) => {
      const $el = $fh(el);
      if ($el.find('.festa_history_area').length > 0) return;

      const seasonTitle =
        $el.find('.festa_history_season, .festa_history_detail_season').first().text().replace(/\s+/g, ' ').trim();
      const period =
        $el.find('.festa_history_period, .festa_history_detail_period').first().text().replace(/\s+/g, ' ').trim() ||
        'Past Season';
      const teamName =
        $el.find('.festa_history_team_name, .festa_history_team_name_non_participation').first().text().replace(/\s+/g, ' ').trim() ||
        '—';
      const thumbSrc = $el.find('.festa_history_thumbnail img').first().attr('src');

      if (!seasonTitle && !thumbSrc) return;
      const ptMatch = $el.text().replace(/,/g, '').match(/(\d+)\s*(?:pt|fp)/i);

      festaHistory.push({
        id: `fh-${i}`,
        theme: seasonTitle || `CiRCLE FESTA Season #${i + 1}`,
        period,
        winningTeam: teamName,
        yourTeam: teamName,
        yourPoints: ptMatch ? parseInt(ptMatch[1], 10) : 0,
        thumbnailUrl: proxyImage(thumbSrc),
      });
    });
  }

  return {
    source: 'live',
    upstreamRoutes: params.upstreamRoutes,
    joined,
    circleName,
    circleId,
    circleClass,
    greeting,
    tags,
    resetInfo,
    totalPoints,
    currentRank,
    memberCount,
    maxMembers,
    challengeTitle: challengeAchivText ? `${challengeTitle} (${challengeAchivText})` : challengeTitle,
    challengeProgress: gaugeMatch ? parseInt(gaugeMatch[1], 10) : totalPoints,
    challengeGoal: gaugeMatch ? parseInt(gaugeMatch[2], 10) : Math.max(totalPoints + 5000, 20000),
    nextRewardText,
    members,
    rewards,
    rankings,
    festa: {
      active: festaActive,
      theme: festaTheme,
      themeImageUrl: festaThemeImageUrl,
      period: festaPeriod,
      yourTeamName,
      yourCircleName,
      yourPoints: yourFestaPoints,
      circleFestaPoints,
      toNextRewardText,
      teams: festaTeams,
      topRankings: festaTopRankings,
      history: festaHistory,
    },
  };
}

// FIXED: Matches exact /maimai-mobile/home/userOption/updateUserOption/ DOM (6 category containers, 39 select.option_select controls, hidden token)
export function parseUserOptions(
  optionHtml: string,
  upstreamRoute: string,
  extras?: {
    userNameHtml?: string;
    favoriteMusicHtml?: string;
    friendRegistHtml?: string;
  }
): GameOptionsData {
  const $ = cheerio.load(optionHtml);
  const $form = $('form[action*="updateUserOption/update"]').first().length
    ? $('form[action*="updateUserOption/update"]').first()
    : $('form').first();

  const formAction = $form.attr('action') || '/maimai-mobile/home/userOption/updateUserOption/update/';
  const hiddenFields = extractHiddenFields($, $form);

  const options: GameOptionItem[] = [];

  const detectCategory = (imgSrc: string, key: string): GameOptionItem['category'] => {
    const s = imgSrc.toLowerCase();
    if (s.includes('speed') || /speed/i.test(key)) return 'Speed';
    if (s.includes('game') || /track|mirror|star|timing|bright|effect/i.test(key)) return 'Game';
    if (s.includes('disp') || /disp|frame|chain|submonitor/i.test(key)) return 'Display';
    if (s.includes('design') || /design|startype/i.test(key)) return 'Design';
    if (s.includes('sound') || /volume|se$/i.test(key)) return 'Sound';
    if (key === 'optionKind') return 'Preset';
    return 'Game';
  };

  $('.see_through_block.m_b_10.p_10').each((_, block) => {
    const $block = $(block);
    const catImg = $block.find('img[src*="title_option_"]').first().attr('src') || '';

    $block.find('select.option_select, select').each((i, sel) => {
      const $sel = $(sel);
      const key = $sel.attr('name') || `opt_${i}`;
      const $row = $sel.closest('tr');
      const label =
        $row.find('td').first().text().replace(/\s+/g, ' ').trim() ||
        $sel.closest('table').prev().text().replace(/\s+/g, ' ').trim() ||
        key;

      const choices = $sel
        .find('option')
        .map((__, o) => ({
          value: $(o).attr('value') ?? '',
          label: $(o).text().trim(),
        }))
        .get();

      const selected = $sel.find('option[selected]').attr('value') ?? choices[0]?.value ?? '';

      options.push({
        key,
        category: detectCategory(catImg, key),
        label,
        value: selected,
        options: choices,
      });
    });
  });

  // Player Name (/maimai-mobile/home/userOption/updateUserName/)
  let playerName: string | undefined;
  let playerNameToken: string | undefined;
  if (extras?.userNameHtml) {
    const $un = cheerio.load(extras.userNameHtml);
    playerName = $un('input[name="userName"]').attr('value') || undefined;
    playerNameToken = $un('form[action*="updateUserName"] input[name="token"]').attr('value') || undefined;
  }

  // Friend Registration Skip (/maimai-mobile/home/userOption/updateUserFriendRegistOption/)
  let friendRegistSkip: string | undefined;
  let friendRegistSkipToken: string | undefined;
  if (extras?.friendRegistHtml) {
    const $fr = cheerio.load(extras.friendRegistHtml);
    friendRegistSkip =
      $fr('select[name="userOption"] option[selected]').attr('value') ||
      $fr('select[name="userOption"] option').first().attr('value');
    friendRegistSkipToken = $fr('form input[name="token"]').attr('value') || undefined;
  }

  // Favorite Songs (/maimai-mobile/home/userOption/favorite/musicList)
  const favoriteSongs: FavoriteSongItem[] = [];
  if (extras?.favoriteMusicHtml) {
    const $fm = cheerio.load(extras.favoriteMusicHtml);
    let currentGenre = 'maimai';

    $fm('.main_wrapper')
      .children()
      .each((i, el) => {
        const $el = $fm(el);
        if ($el.hasClass('screw_block')) {
          currentGenre = $el.text().trim() || currentGenre;
          return;
        }

        const cards = $el.hasClass('basic_block') ? $el : $el.find('.basic_block.p_r');
        cards.each((j, card) => {
          const $card = $fm(card);
          const title = $card.find('.f_15.break, .f_15').first().text().trim();
          if (!title) return;
          const artist = $card.find('.f_12.break, .f_12').first().text().trim() || undefined;
          const imgSrc = $card.find('img.music_img').attr('src');
          const $dropForm = $card.find('form[action*="favoriteDrop"]').first();
          const dropHidden = extractHiddenFields($fm, $dropForm);

          favoriteSongs.push({
            id: `fav-${i}-${j}-${dropHidden.musicId || title}`,
            title,
            artist,
            genre: currentGenre,
            jacketUrl: proxyImage(imgSrc),
            orderId: dropHidden.orderId,
            musicId: dropHidden.musicId,
            token: dropHidden.token,
            removeAction: sanitizeMaimaiFormAction($dropForm.attr('action'), '/maimai-mobile/home/userOption/favorite/'),
          });
        });
      });
  }

  return {
    source: 'live',
    upstreamRoute,
    formAction,
    hiddenFields,
    options,
    playerName,
    playerNameToken,
    friendRegistSkip,
    friendRegistSkipToken,
    favoriteSongs,
  };
}

export function parseGenericMaimaiPage(html: string, pagePath: string): LiveProxyPageResult {
  const $ = cheerio.load(html);
  const title = $('title').text().trim() || pagePath;
  const headings = $('.screw_block, .screw_subhead, h1, h2')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean)
    .slice(0, 20);

  const seenLinks = new Set<string>();
  const links: Array<{ text: string; path: string }> = [];
  $('a[href*="/maimai-mobile/"]').each((_, a) => {
    const href = ($(a).attr('href') || '').trim();
    if (!href || href.startsWith('javascript:') || href.startsWith('//')) return;
    try {
      const parsed = new URL(href, 'https://maimaidx-eng.com');
      if (
        parsed.protocol !== 'https:' ||
        (parsed.hostname.toLowerCase() !== 'maimaidx-eng.com' && parsed.hostname.toLowerCase() !== 'maimaidx.jp') ||
        !parsed.pathname.startsWith('/maimai-mobile/')
      ) {
        return;
      }
      const cleanPath = `${parsed.pathname}${parsed.search}`;
      const text = $(a).text().trim() || cleanPath;
      if (cleanPath && !seenLinks.has(cleanPath)) {
        seenLinks.add(cleanPath);
        links.push({ text: text.slice(0, 60), path: cleanPath });
      }
    } catch {
      // ignore invalid href
    }
  });

  const textBlocks = $('.see_through_block, .basic_block, .town_block')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter((t) => t.length > 4)
    .slice(0, 25);

  return {
    path: pagePath,
    upstreamUrl: `https://maimaidx-eng.com${pagePath}`,
    title,
    headings,
    links: links.slice(0, 40),
    textBlocks,
    source: 'live',
  };
}

function sanitizeAlbumFilenameSegment(raw: string, maxLen = 64): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/g, '');
  return (cleaned || 'maimai-photo').slice(0, maxLen);
}

function buildPhotoFilename(playedAt: string, title: string, difficulty: Difficulty | 'Utage'): string {
  const m = playedAt.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})\s+(\d{1,2}):(\d{2})/);
  const datePrefix = m
    ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}_${m[4].padStart(2, '0')}-${m[5]}`
    : 'maimai-photo';
  const safeTitle = sanitizeAlbumFilenameSegment(title, 60);
  const diffLabel = difficulty === 'Re:MASTER' ? 'ReMASTER' : difficulty.toUpperCase();
  return `${datePrefix} ${safeTitle} ${diffLabel}.jpg`;
}

// Parse cabinet photo album uploaded on /maimai-mobile/playerData/photo/
// Exact live DOM: row (.music_<diff>_score_back) -> .block_info (date & track), .black_block (song name), img.w_430 (photo)
export function parsePhotoAlbum(html: string, upstreamRoute = '/maimai-mobile/playerData/photo/'): AlbumData {
  const $ = cheerio.load(html);
  const photos: AlbumPhotoItem[] = [];
  const seen = new Set<string>();

  const parseDiffFromClassOrImg = ($row: cheerio.Cheerio<any>): Difficulty | 'Utage' => {
    const cls = ($row.attr('class') || '').toLowerCase();
    const m = cls.match(/music_(\w+)_score_back/);
    const token = m?.[1] || '';
    if (token === 'remaster') return 'Re:MASTER';
    if (token === 'master') return 'Master';
    if (token === 'expert') return 'Expert';
    if (token === 'advanced') return 'Advanced';
    if (token === 'basic') return 'Basic';
    if (token === 'utage') return 'Utage';

    const diffImgSrc = ($row.find('img[src*="diff_"]').first().attr('src') || '').toLowerCase();
    if (diffImgSrc.includes('remaster')) return 'Re:MASTER';
    if (diffImgSrc.includes('master')) return 'Master';
    if (diffImgSrc.includes('expert')) return 'Expert';
    if (diffImgSrc.includes('advanced')) return 'Advanced';
    if (diffImgSrc.includes('basic')) return 'Basic';
    if (diffImgSrc.includes('utage') || $row.find('.music_kind_icon_utage_text_photo').length > 0) return 'Utage';
    return 'Master';
  };

  const toSafePhotoUrl = (rawSrc?: string): string | undefined => {
    if (!rawSrc) return undefined;
    const trimmed = rawSrc.trim();
    if (/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
      return trimmed;
    }
    return proxyImage(trimmed);
  };

  const candidateRows: cheerio.Cheerio<any>[] = [];
  const rowDomSet = new Set<any>();

  // Primary SEGA structure: parent container of each .black_block
  $('.black_block').each((_, el) => {
    const $parent = $(el).parent();
    const dom = $parent.get(0);
    if (dom && !rowDomSet.has(dom)) {
      rowDomSet.add(dom);
      candidateRows.push($parent);
    }
  });

  // Fallback: any img.w_430 inside a photo/score container
  $('img.w_430').each((_, el) => {
    const $row = $(el).closest('[class*="score_back"], .see_through_block, .p_10, .m_15');
    const dom = $row.get(0);
    if (dom && !rowDomSet.has(dom)) {
      rowDomSet.add(dom);
      candidateRows.push($row);
    }
  });

  candidateRows.forEach(($row, idx) => {
    const $img = $row
      .find('img.w_430, img[src*="/photo/"], img[src*="photo_"]')
      .filter((_, im) => {
        const s = ($(im).attr('src') || '').toLowerCase();
        return Boolean(s) && !s.includes('btn_') && !s.includes('icon_') && !s.includes('diff_');
      })
      .first();

    const rawSrc = $img.attr('src');
    const imageUrl = toSafePhotoUrl(rawSrc);
    if (!imageUrl || seen.has(imageUrl)) return;
    seen.add(imageUrl);

    const title =
      $row.find('.black_block').first().text().replace(/\s+/g, ' ').trim() ||
      $row.find('.music_name_block, .f_14, .f_13').first().text().replace(/\s+/g, ' ').trim() ||
      `Cabinet Photo #${idx + 1}`;

    const blockInfoText = $row.find('.block_info').first().text().replace(/\s+/g, ' ').trim();
    const dateMatch = (blockInfoText || $row.text()).match(/(\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2})/);
    const playedAt = dateMatch ? dateMatch[1] : blockInfoText || 'Recent Play';
    const trackMatch = blockInfoText.match(/TRACK\s*\d+/i);
    const trackLabel = trackMatch ? trackMatch[0].toUpperCase() : undefined;

    const difficulty = parseDiffFromClassOrImg($row);
    const detectedChartType = detectChartTypeFromNode($, $row);
    const chartType: ChartType | undefined =
      difficulty === 'Utage' ? 'UTAGE' : detectedChartType;
    const utageType = chartType === 'UTAGE' ? extractUtageType($row, title) : undefined;

    // Extract arcade / store location shown on /maimai-mobile/playerData/photo/
    let location: string | undefined;
    const isMetaNoise = (txt: string): boolean => {
      if (!txt || txt.length < 2 || txt.length > 90) return true;
      if (txt === title || txt === playedAt || txt === blockInfoText) return true;
      if (/^TRACK\s*\d+$/i.test(txt)) return true;
      if (/^\d{4}[\/-]\d{1,2}[\/-]\d{1,2}/.test(txt)) return true;
      if (/^(?:download|save|delete|photo|album|utag?e|basic|advanced|expert|master|re:?master)$/i.test(txt)) {
        return true;
      }
      return false;
    };

    const locationSelectors = [
      '.photo_place',
      '.p_l_10.f_12',
      '.m_t_5.f_12',
      '.p_5.f_12',
      '.f_12.t_l',
      '.f_12.t_r',
      '.f_12.break',
      '.f_11',
      '.f_12',
      '.f_13',
    ];
    for (const sel of locationSelectors) {
      if (location) break;
      $row.find(sel).each((_, locEl) => {
        if (location) return;
        const $loc = $(locEl);
        if ($loc.closest('.black_block, .block_info').length > 0) return;
        const txt = $loc.text().replace(/\s+/g, ' ').trim();
        if (!isMetaNoise(txt)) {
          location = txt;
        }
      });
    }

    // Fallback: check if .block_info contains extra location text after date & track
    if (!location && blockInfoText) {
      const stripped = blockInfoText
        .replace(/\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2}/g, '')
        .replace(/TRACK\s*\d+/gi, '')
        .replace(/^[•·|/\-\s]+|[•·|/\-\s]+$/g, '')
        .trim();
      if (!isMetaNoise(stripped)) {
        location = stripped;
      }
    }

    photos.push({
      id: `photo-${idx}-${playedAt.replace(/[^0-9]/g, '') || idx}`,
      title,
      difficulty,
      chartType,
      ...(utageType ? { utageType } : {}),
      playedAt,
      trackLabel,
      location,
      imageUrl,
      filename: buildPhotoFilename(playedAt, title, difficulty),
    });
  });

  const note =
    $('.see_through_block .f_12, .town_block .f_12, .p_10.f_12')
      .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .find((t) => /photo|album|days|download|写真|アルバム|保存|期間/i.test(t)) || undefined;

  return {
    source: 'live',
    upstreamRoute,
    note,
    photos,
  };
}
