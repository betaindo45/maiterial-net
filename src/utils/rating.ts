import type { ClearRank, Difficulty, FcStatus, FsStatus, TitleRarity } from '../types/maimai';

export const DIFFICULTY_META: Record<
  Difficulty,
  { color: string; bg: string; darkBg: string; short: string; index: number }
> = {
  Basic: { color: '#22BB5B', bg: '#E3F8EC', darkBg: '#113A22', short: 'BAS', index: 0 },
  Advanced: { color: '#F59E0B', bg: '#FEF3C7', darkBg: '#3E2B07', short: 'ADV', index: 1 },
  Expert: { color: '#F43F5E', bg: '#FFE4E8', darkBg: '#43111E', short: 'EXP', index: 2 },
  Master: { color: '#9333EA', bg: '#F3E8FF', darkBg: '#2F124C', short: 'MAS', index: 3 },
  'Re:MASTER': { color: '#C084FC', bg: '#FAF5FF', darkBg: '#3B1959', short: 'Re:M', index: 4 },
};

export interface RatingTier {
  label: string;
  gradient: string;
  border: string;
  textColor: string;
}

export function getRatingTier(rating: number): RatingTier {
  if (rating >= 15000) {
    return {
      label: 'Rainbow',
      gradient:
        'linear-gradient(120deg, #ff5f6d 0%, #ffc371 22%, #6ee7b7 48%, #38bdf8 72%, #c084fc 100%)',
      border: '#ffffff99',
      textColor: '#131622',
    };
  }
  if (rating >= 14500) {
    return {
      label: 'Platinum',
      gradient: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 45%, #fef08a 100%)',
      border: '#e2e8f0',
      textColor: '#1e293b',
    };
  }
  if (rating >= 14000) {
    return {
      label: 'Gold',
      gradient: 'linear-gradient(135deg, #facc15 0%, #f59e0b 55%, #fef08a 100%)',
      border: '#fde047',
      textColor: '#3b1d00',
    };
  }
  if (rating >= 13000) {
    return {
      label: 'Silver',
      gradient: 'linear-gradient(135deg, #94a3b8 0%, #e2e8f0 50%, #cbd5e1 100%)',
      border: '#cbd5e1',
      textColor: '#0f172a',
    };
  }
  if (rating >= 12000) {
    return {
      label: 'Bronze',
      gradient: 'linear-gradient(135deg, #c2410c 0%, #ea580c 50%, #fdba74 100%)',
      border: '#fb923c',
      textColor: '#ffffff',
    };
  }
  if (rating >= 10000) {
    return {
      label: 'Purple',
      gradient: 'linear-gradient(135deg, #7e22ce 0%, #a855f7 100%)',
      border: '#c084fc',
      textColor: '#ffffff',
    };
  }
  if (rating >= 7000) {
    return {
      label: 'Red',
      gradient: 'linear-gradient(135deg, #dc2626 0%, #f43f5e 100%)',
      border: '#fda4af',
      textColor: '#ffffff',
    };
  }
  return {
    label: 'Blue',
    gradient: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
    border: '#7dd3fc',
    textColor: '#ffffff',
  };
}

export function getRankFromAchievement(achievement: number): ClearRank {
  if (achievement >= 100.5) return 'SSS+';
  if (achievement >= 100.0) return 'SSS';
  if (achievement >= 99.5) return 'SS+';
  if (achievement >= 99.0) return 'SS';
  if (achievement >= 98.0) return 'S+';
  if (achievement >= 97.0) return 'S';
  if (achievement >= 94.0) return 'AAA';
  if (achievement >= 90.0) return 'AA';
  if (achievement >= 80.0) return 'A';
  if (achievement >= 75.0) return 'BBB';
  if (achievement >= 70.0) return 'BB';
  if (achievement >= 60.0) return 'B';
  if (achievement >= 50.0) return 'C';
  if (achievement > 0) return 'D';
  return 'None';
}

export function getRatingFactor(achievement: number): number {
  if (achievement >= 100.5) return 22.4;
  if (achievement >= 100.4999) return 22.2;
  if (achievement >= 100.0) return 21.6;
  if (achievement >= 99.9999) return 21.4;
  if (achievement >= 99.5) return 21.1;
  if (achievement >= 99.0) return 20.8;
  if (achievement >= 98.9999) return 20.6;
  if (achievement >= 98.0) return 20.3;
  if (achievement >= 97.0) return 20.0;
  if (achievement >= 96.9999) return 17.6;
  if (achievement >= 94.0) return 16.8;
  if (achievement >= 90.0) return 15.2;
  if (achievement >= 80.0) return 13.6;
  if (achievement >= 75.0) return 12.0;
  if (achievement >= 70.0) return 11.2;
  if (achievement >= 60.0) return 9.6;
  if (achievement >= 50.0) return 8.0;
  return 5.0;
}

export function computeSingleSongRating(
  levelConstant: number,
  achievement: number,
  fcOrAp?: FcStatus | boolean
): number {
  if (levelConstant <= 0 || achievement <= 0) return 0;
  const capped = Math.min(achievement, 100.5);
  const factor = getRatingFactor(achievement);
  const base = Math.floor((levelConstant * factor * capped) / 100);
  const isAp = fcOrAp === true || fcOrAp === 'AP' || fcOrAp === 'AP+';
  return base > 0 ? base + (isAp ? 1 : 0) : 0;
}

export function getRankStyle(rank: ClearRank): { bg: string; color: string } {
  switch (rank) {
    case 'SSS+':
      return { bg: 'linear-gradient(135deg, #f59e0b, #ec4899, #6366f1)', color: '#ffffff' };
    case 'SSS':
      return { bg: 'linear-gradient(135deg, #f59e0b, #f97316)', color: '#ffffff' };
    case 'SS+':
    case 'SS':
      return { bg: '#eab308', color: '#271700' };
    case 'S+':
    case 'S':
      return { bg: '#f97316', color: '#ffffff' };
    case 'AAA':
    case 'AA':
    case 'A':
      return { bg: '#ef4444', color: '#ffffff' };
    default:
      return { bg: '#64748b', color: '#ffffff' };
  }
}

export function getFcStyle(fc: FcStatus): { bg: string; color: string } | null {
  if (!fc) return null;
  if (fc === 'AP+' || fc === 'AP') {
    return { bg: 'linear-gradient(135deg, #f59e0b, #f43f5e)', color: '#ffffff' };
  }
  return { bg: '#16a34a', color: '#ffffff' };
}

export function getFsStyle(fs: FsStatus): { bg: string; color: string } | null {
  if (!fs) return null;
  if (fs === 'FDX+' || fs === 'FDX') {
    return { bg: 'linear-gradient(135deg, #f59e0b, #fb923c)', color: '#ffffff' };
  }
  if (fs === 'SYNC') {
    return { bg: '#0d9488', color: '#ffffff' };
  }
  return { bg: '#0284c7', color: '#ffffff' };
}

export function getTitleRarityColors(rarity: TitleRarity): { bg: string; border: string; text: string } {
  switch (rarity) {
    case 'Rainbow':
      return {
        bg: 'linear-gradient(90deg, rgba(255,95,109,0.2), rgba(255,195,113,0.24), rgba(56,189,248,0.22), rgba(192,132,252,0.22))',
        border: '#c084fc',
        text: 'inherit',
      };
    case 'Gold':
      return { bg: 'rgba(245, 158, 11, 0.16)', border: '#f59e0b', text: 'inherit' };
    case 'Silver':
      return { bg: 'rgba(148, 163, 184, 0.18)', border: '#94a3b8', text: 'inherit' };
    case 'Bronze':
      return { bg: 'rgba(234, 88, 12, 0.16)', border: '#ea580c', text: 'inherit' };
    default:
      return { bg: 'rgba(100, 116, 139, 0.12)', border: '#64748b88', text: 'inherit' };
  }
}

export function getNextRatingTarget(
  levelValue: number,
  currentAchievement: number,
  floorRating: number,
  currentFc?: FcStatus
) {
  const milestones = [97.0, 98.0, 99.0, 99.5, 100.0, 100.5];
  const hasAp = currentFc === 'AP' || currentFc === 'AP+';
  const currentRating = computeSingleSongRating(levelValue, currentAchievement, hasAp);
  for (const target of milestones) {
    if (target > currentAchievement) {
      const targetRating = computeSingleSongRating(levelValue, target, hasAp);
      const gainOverSong = targetRating - currentRating;
      const gainOverFloor = targetRating - Math.max(currentRating, floorRating);
      if (gainOverFloor > 0) {
        return {
          targetAchievement: target,
          targetRank: getRankFromAchievement(target),
          targetRating,
          gainOverSong,
          gainOverFloor,
        };
      }
    }
  }
  return null;
}

export function getDxStarRatio(dxScore: number, dxScoreMax: number): number {
  if (!dxScoreMax || dxScoreMax <= 0) return 0;
  return Math.min(100, (dxScore / dxScoreMax) * 100);
}

const DX_STAR_THRESHOLDS = [0.85, 0.9, 0.93, 0.95, 0.97] as const;

export interface NextDxStarInfo {
  currentStars: number;
  nextStar: number;
  targetScore: number;
  pointsNeeded: number;
  pctNeeded: number;
}

export function getNextDxStarInfo(dxScore: number, dxScoreMax: number): NextDxStarInfo | null {
  if (!dxScoreMax || dxScoreMax <= 0 || dxScore <= 0) return null;
  const ratio = dxScore / dxScoreMax;
  let currentStars = 0;
  for (let i = 0; i < DX_STAR_THRESHOLDS.length; i++) {
    if (ratio >= DX_STAR_THRESHOLDS[i] - 1e-9) {
      currentStars = i + 1;
    }
  }
  if (currentStars >= 5) return null;
  const nextThreshold = DX_STAR_THRESHOLDS[currentStars];
  const targetScore = Math.ceil(nextThreshold * dxScoreMax - 1e-9);
  const pointsNeeded = Math.max(1, targetScore - dxScore);
  const pctNeeded = Math.max(0, nextThreshold * 100 - ratio * 100);
  return {
    currentStars,
    nextStar: currentStars + 1,
    targetScore,
    pointsNeeded,
    pctNeeded,
  };
}

export function isNearNextDxStar(dxScore: number, dxScoreMax: number): boolean {
  const info = getNextDxStarInfo(dxScore, dxScoreMax);
  if (!info) return false;
  return info.pointsNeeded <= 15 || info.pctNeeded <= 1.0;
}
