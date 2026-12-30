import type { ClearRank, RatingBreakdown, SongScore } from '../types/maimai';
import { computeSingleSongRating, getRankFromAchievement } from './rating';

export type RecommendationTarget = 'auto' | 'SSS+' | 'SSS' | 'SS+' | 'SS' | 'S+' | 'S';
export type RecommendationBucket = 'all' | 'new' | 'old';
export type RecommendationSort = 'efficiency' | 'gain' | 'gap';

export interface RatingRecommendation {
  song: SongScore;
  bucket: 'new' | 'old';
  inCurrentB50: boolean;
  currentRating: number;
  targetAchievement: number;
  targetRank: ClearRank;
  targetRating: number;
  deltaAchievement: number;
  netGain: number;
  efficiencyScore: number;
}

export interface RecommendationOptions {
  bucket?: RecommendationBucket;
  target?: RecommendationTarget;
  maxGapPct?: number | null; // null = any
  sortBy?: RecommendationSort;
  limit?: number;
}

const TARGET_ACHIEVEMENT_MAP: Record<Exclude<RecommendationTarget, 'auto'>, number> = {
  'SSS+': 100.5,
  SSS: 100.0,
  'SS+': 99.5,
  SS: 99.0,
  'S+': 98.0,
  S: 97.0,
};

const AUTO_MILESTONES = [97.0, 98.0, 99.0, 99.5, 100.0, 100.5] as const;

export function songChartKey(song: Pick<SongScore, 'title' | 'difficulty' | 'chartType'>): string {
  return `${song.title.normalize('NFKC').trim().toLowerCase()}::${song.difficulty}::${song.chartType}`;
}

export function buildRatingRecommendations(
  rating: RatingBreakdown,
  allSongs: SongScore[],
  options: RecommendationOptions = {}
): RatingRecommendation[] {
  const bucketFilter = options.bucket ?? 'all';
  const targetMode = options.target ?? 'auto';
  const maxGapPct = options.maxGapPct === undefined ? 2.0 : options.maxGapPct;
  const sortBy = options.sortBy ?? 'efficiency';
  const limit = options.limit ?? 30;

  const b15Keys = new Set(rating.newSongs.map(songChartKey));
  const b35Keys = new Set(rating.oldSongs.map(songChartKey));
  const b15Floor = rating.newSongs.length >= 15 ? rating.newFloor : 0;
  const b35Floor = rating.oldSongs.length >= 35 ? rating.oldFloor : 0;

  // Deduplicate across allSongs + B50 + candidates, keeping the highest achievement per chart
  const byKey = new Map<string, SongScore>();
  const pool: SongScore[] = [
    ...rating.newSongs,
    ...rating.oldSongs,
    ...(rating.newCandidates || []),
    ...(rating.oldCandidates || []),
    ...allSongs,
  ];
  for (const song of pool) {
    if (!song || !song.title || song.chartType === 'UTAGE' || !Number.isFinite(song.levelValue) || song.levelValue <= 0) continue;
    const key = songChartKey(song);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, song);
    } else if (song.achievement > existing.achievement) {
      byKey.set(key, {
        ...existing,
        ...song,
        isNew: existing.isNew || song.isNew,
      });
    } else if (song.isNew && !existing.isNew) {
      byKey.set(key, { ...existing, isNew: true });
    }
  }

  const results: RatingRecommendation[] = [];
  for (const [key, song] of byKey.entries()) {
    if (song.achievement >= 100.5) continue;
    const isNew = Boolean(song.isNew) || b15Keys.has(key);
    const bucket: 'new' | 'old' = isNew ? 'new' : 'old';
    if (bucketFilter !== 'all' && bucket !== bucketFilter) continue;

    const inCurrentB50 = isNew ? b15Keys.has(key) : b35Keys.has(key);
    const floor = isNew ? b15Floor : b35Floor;
    const hasAp = song.fc === 'AP' || song.fc === 'AP+';
    const currentRating =
      song.rating > 0 ? song.rating : computeSingleSongRating(song.levelValue, song.achievement, hasAp);
    const baseline = inCurrentB50 ? currentRating : floor;

    let chosenTarget: number | null = null;
    if (targetMode === 'auto') {
      for (const milestone of AUTO_MILESTONES) {
        if (milestone <= song.achievement) continue;
        const candidateRt = computeSingleSongRating(song.levelValue, milestone, hasAp);
        if (candidateRt > baseline) {
          chosenTarget = milestone;
          break;
        }
      }
    } else {
      const fixedTarget = TARGET_ACHIEVEMENT_MAP[targetMode];
      if (fixedTarget > song.achievement) {
        chosenTarget = fixedTarget;
      }
    }

    if (chosenTarget === null) continue;
    const deltaAchievement = Number((chosenTarget - song.achievement).toFixed(4));
    if (maxGapPct !== null && deltaAchievement > maxGapPct) continue;

    const targetRating = computeSingleSongRating(song.levelValue, chosenTarget, hasAp);
    const netGain = targetRating - baseline;
    if (netGain <= 0) continue;

    const efficiencyScore = netGain / Math.max(0.15, deltaAchievement);
    results.push({
      song,
      bucket,
      inCurrentB50,
      currentRating,
      targetAchievement: chosenTarget,
      targetRank: getRankFromAchievement(chosenTarget),
      targetRating,
      deltaAchievement,
      netGain,
      efficiencyScore,
    });
  }

  results.sort((a, b) => {
    if (sortBy === 'gain') {
      return b.netGain - a.netGain || a.deltaAchievement - b.deltaAchievement;
    }
    if (sortBy === 'gap') {
      return a.deltaAchievement - b.deltaAchievement || b.netGain - a.netGain;
    }
    return b.efficiencyScore - a.efficiencyScore || b.netGain - a.netGain;
  });

  return results.slice(0, limit);
}

export interface SimulatedPlayInput {
  id: string;
  label: string;
  chartKey?: string;
  bucket: 'new' | 'old';
  levelConstant: number;
  achievement: number;
  isAp?: boolean;
}

export interface RatingSimulationResult {
  currentTotal: number;
  simulatedTotal: number;
  deltaTotal: number;
  newTotal: number;
  oldTotal: number;
  newFloor: number;
  oldFloor: number;
  perPlay: Array<{
    id: string;
    label: string;
    bucket: 'new' | 'old';
    singleRating: number;
    rank: ClearRank;
    improvesTotal: boolean;
  }>;
}

export function simulateWhatIfPlays(
  rating: RatingBreakdown,
  plays: SimulatedPlayInput[]
): RatingSimulationResult {
  const newMap = new Map<string, number>();
  rating.newSongs.forEach((s, idx) => {
    newMap.set(songChartKey(s) || `new-${idx}`, s.rating);
  });

  const oldMap = new Map<string, number>();
  rating.oldSongs.forEach((s, idx) => {
    oldMap.set(songChartKey(s) || `old-${idx}`, s.rating);
  });

  const sumTop = (map: Map<string, number>, cap: number): { total: number; floor: number } => {
    const sorted = Array.from(map.values()).sort((a, b) => b - a).slice(0, cap);
    const total = sorted.reduce((acc, v) => acc + v, 0);
    const floor = sorted.length >= cap ? sorted[sorted.length - 1] : 0;
    return { total, floor };
  };

  const baselineNew = sumTop(newMap, 15);
  const baselineOld = sumTop(oldMap, 35);
  const currentTotal =
    rating.totalRating > 0 ? rating.totalRating : baselineNew.total + baselineOld.total;
  const baselineSum = baselineNew.total + baselineOld.total;

  const perPlay: RatingSimulationResult['perPlay'] = [];

  for (let i = 0; i < plays.length; i++) {
    const play = plays[i];
    const clampedConst = Math.max(1, Math.min(15.5, play.levelConstant));
    const clampedAch = Math.max(0, Math.min(101.0, play.achievement));
    const singleRating = computeSingleSongRating(clampedConst, clampedAch, play.isAp);
    const rank = getRankFromAchievement(clampedAch);

    const targetMap = play.bucket === 'new' ? newMap : oldMap;
    const cap = play.bucket === 'new' ? 15 : 35;
    const before = sumTop(targetMap, cap).total;

    const key = play.chartKey || `sim-${play.bucket}-${play.id}-${i}`;
    const existing = targetMap.get(key) ?? 0;
    if (singleRating > existing) {
      targetMap.set(key, singleRating);
    }

    const after = sumTop(targetMap, cap).total;
    perPlay.push({
      id: play.id,
      label: play.label,
      bucket: play.bucket,
      singleRating,
      rank,
      improvesTotal: after > before,
    });
  }

  const finalNew = sumTop(newMap, 15);
  const finalOld = sumTop(oldMap, 35);
  const deltaTotal = Math.max(0, finalNew.total + finalOld.total - baselineSum);
  const simulatedTotal = currentTotal + deltaTotal;

  return {
    currentTotal,
    simulatedTotal,
    deltaTotal,
    newTotal: finalNew.total,
    oldTotal: finalOld.total,
    newFloor: finalNew.floor,
    oldFloor: finalOld.floor,
    perPlay,
  };
}

export type VersionResetChartOrigin = 'b15' | 'b35' | 'library';

export interface VersionResetChartEntry {
  song: SongScore;
  rank: number;
  rating: number;
  origin: VersionResetChartOrigin;
}

export interface VersionResetPreview {
  currentTotal: number;
  currentNewTotal: number;
  currentOldTotal: number;
  currentNewAvg: number;
  currentOldFloor: number;
  rotatedOldSongs: VersionResetChartEntry[];
  rotatedOldTotal: number;
  rotatedOldAvg: number;
  rotatedOldFloor: number;
  b35Delta: number;
  immediateTotal: number;
  immediateDelta: number;
  neededNewB15Total: number;
  neededNewB15PerChart: number;
  promotedFromB15: VersionResetChartEntry[];
  droppedFromB35: Array<{ song: SongScore; previousRank: number; rating: number }>;
  leftOutFromB15Count: number;
}

export interface VersionResetRecoveryProjection {
  avgNewChartRating: number;
  filledSlots: number;
  projectedNewTotal: number;
  projectedTotal: number;
  deltaFromCurrent: number;
}

function resolveSongRating(song: SongScore): number {
  if (typeof song.rating === 'number' && Number.isFinite(song.rating) && song.rating > 0) {
    return Math.floor(song.rating);
  }
  const hasAp = song.fc === 'AP' || song.fc === 'AP+';
  return computeSingleSongRating(song.levelValue, song.achievement, hasAp);
}

/**
 * Simulate a maimai DX version reset where all current New (B15) charts rotate into the
 * Old (B35) pool and the New (B15) pool resets to empty.
 */
export function simulateVersionReset(
  rating: RatingBreakdown,
  allSongs: SongScore[]
): VersionResetPreview {
  const b15Keys = new Set(rating.newSongs.map(songChartKey));
  const b35Keys = new Set(rating.oldSongs.map(songChartKey));

  const byKey = new Map<string, { song: SongScore; rating: number; origin: VersionResetChartOrigin }>();
  const addCandidate = (song: SongScore, fallbackOrigin: VersionResetChartOrigin) => {
    if (!song || !song.title || song.isUnplayed || song.chartType === 'UTAGE') return;
    const rt = resolveSongRating(song);
    if (rt <= 0) return;
    const key = songChartKey(song);
    const origin: VersionResetChartOrigin = b15Keys.has(key)
      ? 'b15'
      : b35Keys.has(key)
        ? 'b35'
        : fallbackOrigin;

    const existing = byKey.get(key);
    if (!existing || rt > existing.rating || (rt === existing.rating && song.achievement > existing.song.achievement)) {
      byKey.set(key, { song, rating: rt, origin });
    }
  };

  for (const s of rating.newSongs) addCandidate(s, 'b15');
  for (const s of rating.oldSongs) addCandidate(s, 'b35');
  for (const s of rating.newCandidates || []) addCandidate(s, 'library');
  for (const s of rating.oldCandidates || []) addCandidate(s, 'library');
  for (const s of allSongs) addCandidate(s, 'library');

  const sortedPool = Array.from(byKey.entries()).sort(([, a], [, b]) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.song.achievement !== a.song.achievement) return b.song.achievement - a.song.achievement;
    if (b.song.levelValue !== a.song.levelValue) return b.song.levelValue - a.song.levelValue;
    return a.song.title.localeCompare(b.song.title);
  });

  const top35 = sortedPool.slice(0, 35);
  const rotatedKeys = new Set(top35.map(([k]) => k));
  const rotatedOldSongs: VersionResetChartEntry[] = top35.map(([, item], idx) => ({
    song: item.song,
    rank: idx + 1,
    rating: item.rating,
    origin: item.origin,
  }));

  const currentOldTotal =
    rating.oldTotal > 0
      ? rating.oldTotal
      : rating.oldSongs.reduce((acc, s) => acc + resolveSongRating(s), 0);
  const currentNewTotal =
    rating.newTotal > 0
      ? rating.newTotal
      : rating.newSongs.reduce((acc, s) => acc + resolveSongRating(s), 0);
  const currentTotal =
    rating.totalRating > 0 ? rating.totalRating : currentNewTotal + currentOldTotal;
  const currentNewAvg =
    rating.newAvg > 0
      ? rating.newAvg
      : rating.newSongs.length > 0
        ? Math.round(currentNewTotal / rating.newSongs.length)
        : 0;
  const currentOldFloor =
    rating.oldFloor > 0
      ? rating.oldFloor
      : rating.oldSongs.length >= 35
        ? resolveSongRating(rating.oldSongs[34])
        : 0;

  const rotatedOldTotal = rotatedOldSongs.reduce((acc, item) => acc + item.rating, 0);
  const rotatedOldAvg =
    rotatedOldSongs.length > 0 ? Math.round(rotatedOldTotal / rotatedOldSongs.length) : 0;
  const rotatedOldFloor =
    rotatedOldSongs.length >= 35 ? rotatedOldSongs[rotatedOldSongs.length - 1].rating : 0;

  const promotedFromB15 = rotatedOldSongs.filter((item) => item.origin === 'b15');
  const droppedFromB35 = rating.oldSongs
    .map((song, idx) => ({
      song,
      previousRank: idx + 1,
      rating: resolveSongRating(song),
    }))
    .filter((item) => !rotatedKeys.has(songChartKey(item.song)));

  const leftOutFromB15Count = rating.newSongs.filter(
    (s) => !rotatedKeys.has(songChartKey(s))
  ).length;

  const immediateTotal = rotatedOldTotal;
  const immediateDelta = immediateTotal - currentTotal;
  const neededNewB15Total = Math.max(0, currentTotal - rotatedOldTotal);
  const neededNewB15PerChart =
    neededNewB15Total > 0 ? Math.ceil(neededNewB15Total / 15) : 0;

  return {
    currentTotal,
    currentNewTotal,
    currentOldTotal,
    currentNewAvg,
    currentOldFloor,
    rotatedOldSongs,
    rotatedOldTotal,
    rotatedOldAvg,
    rotatedOldFloor,
    b35Delta: rotatedOldTotal - currentOldTotal,
    immediateTotal,
    immediateDelta,
    neededNewB15Total,
    neededNewB15PerChart,
    promotedFromB15,
    droppedFromB35,
    leftOutFromB15Count,
  };
}

export function computeResetRecoveryProjection(
  preview: Pick<VersionResetPreview, 'currentTotal' | 'rotatedOldTotal'>,
  avgNewChartRating: number,
  filledSlots = 15
): VersionResetRecoveryProjection {
  const clampedAvg = Math.max(0, Math.min(360, Math.round(avgNewChartRating)));
  const clampedSlots = Math.max(0, Math.min(15, Math.round(filledSlots)));
  const projectedNewTotal = clampedAvg * clampedSlots;
  const projectedTotal = preview.rotatedOldTotal + projectedNewTotal;
  return {
    avgNewChartRating: clampedAvg,
    filledSlots: clampedSlots,
    projectedNewTotal,
    projectedTotal,
    deltaFromCurrent: projectedTotal - preview.currentTotal,
  };
}
