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
    if (!song || !song.title || !Number.isFinite(song.levelValue) || song.levelValue <= 0) continue;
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
    const currentRating =
      song.rating > 0 ? song.rating : computeSingleSongRating(song.levelValue, song.achievement);
    const baseline = inCurrentB50 ? currentRating : floor;

    let chosenTarget: number | null = null;
    if (targetMode === 'auto') {
      for (const milestone of AUTO_MILESTONES) {
        if (milestone <= song.achievement) continue;
        const candidateRt = computeSingleSongRating(song.levelValue, milestone);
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

    const targetRating = computeSingleSongRating(song.levelValue, chosenTarget);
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
