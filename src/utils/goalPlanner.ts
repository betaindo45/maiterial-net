import type { RatingBreakdown, SongScore } from '../types/maimai.js';
import { computeSingleSongRating } from './rating.js';

export const RATING_GOAL_PRESETS = [
  { rating: 12000, label: '12,000 Bronze' },
  { rating: 13000, label: '13,000 Silver' },
  { rating: 14000, label: '14,000 Gold' },
  { rating: 14500, label: '14,500 Platinum' },
  { rating: 15000, label: '15,000 Rainbow' },
  { rating: 15500, label: '15,500 Rainbow+' },
  { rating: 16000, label: '16,000 Elite' },
  { rating: 16500, label: '16,500 Legend' },
] as const;

export interface GoalUpgradeSlot {
  pool: 'new' | 'old';
  slotNumber: number;
  song: SongScore;
  deficitFromTargetAvg: number;
}

export interface BenchmarkExample {
  rank: 'SSS+' | 'SSS' | 'SS+';
  achievement: number;
  minConstant: number;
  ratingYield: number;
}

export interface GoalRatingPlan {
  currentRating: number;
  goalRating: number;
  neededTotal: number;
  requiredPerChartAvg: number;
  newTargetTotal: number;
  oldTargetTotal: number;
  newNeeded: number;
  oldNeeded: number;
  benchmarks: BenchmarkExample[];
  weakestNewSlots: GoalUpgradeSlot[];
  weakestOldSlots: GoalUpgradeSlot[];
}

export function getDefaultGoalRating(currentRating: number): number {
  for (const preset of RATING_GOAL_PRESETS) {
    if (preset.rating > currentRating) return preset.rating;
  }
  return Math.ceil((currentRating + 250) / 250) * 250;
}

function findMinConstantForRating(targetRt: number, achievement: number): BenchmarkExample | null {
  for (let tenths = 10; tenths <= 150; tenths++) {
    const cc = tenths / 10;
    const yieldRt = computeSingleSongRating(cc, achievement, false);
    if (yieldRt >= targetRt) {
      return {
        rank: achievement >= 100.5 ? 'SSS+' : achievement >= 100.0 ? 'SSS' : 'SS+',
        achievement,
        minConstant: cc,
        ratingYield: yieldRt,
      };
    }
  }
  return null;
}

export function buildGoalRatingPlan(
  rating: RatingBreakdown,
  rawGoalRating: number
): GoalRatingPlan {
  const currentRating = rating.totalRating;
  const goalRating = Math.max(1000, Math.min(18000, Math.round(rawGoalRating)));
  const neededTotal = Math.max(0, goalRating - currentRating);
  const requiredPerChartAvg = Math.ceil(goalRating / 50);

  const newTargetTotal = Math.round((goalRating * 15) / 50);
  const oldTargetTotal = goalRating - newTargetTotal;
  const newNeeded = Math.max(0, newTargetTotal - rating.newTotal);
  const oldNeeded = Math.max(0, oldTargetTotal - rating.oldTotal);

  const benchmarks = [100.5, 100.0, 99.5]
    .map((ach) => findMinConstantForRating(requiredPerChartAvg, ach))
    .filter((b): b is BenchmarkExample => Boolean(b));

  const buildWeakSlots = (list: SongScore[], pool: 'new' | 'old'): GoalUpgradeSlot[] => {
    const sortedDesc = [...list].sort((a, b) => b.rating - a.rating);
    return sortedDesc
      .map((song, idx) => ({
        pool,
        slotNumber: idx + 1,
        song,
        deficitFromTargetAvg: Math.max(0, requiredPerChartAvg - song.rating),
      }))
      .filter((slot) => slot.deficitFromTargetAvg > 0)
      .sort((a, b) => b.deficitFromTargetAvg - a.deficitFromTargetAvg)
      .slice(0, 6);
  };

  return {
    currentRating,
    goalRating,
    neededTotal,
    requiredPerChartAvg,
    newTargetTotal,
    oldTargetTotal,
    newNeeded,
    oldNeeded,
    benchmarks,
    weakestNewSlots: buildWeakSlots(rating.newSongs, 'new'),
    weakestOldSlots: buildWeakSlots(rating.oldSongs, 'old'),
  };
}
