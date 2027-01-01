import { useEffect, useState } from 'react';
import { Box, Stack, Typography, useTheme } from '@mui/material';
import type { ChartType, ClearRank, Difficulty, FcStatus, FsStatus } from '../types/maimai';
import {
  DIFFICULTY_META,
  getFcStyle,
  getFsStyle,
  getRankStyle,
  getRatingTier,
} from '../utils/rating';

export function RatingPlate({
  rating,
  size = 'medium',
}: {
  rating: number;
  size?: 'small' | 'medium' | 'large';
}) {
  const tier = getRatingTier(rating);
  const padding =
    size === 'large'
      ? { px: 2.2, py: 0.9 }
      : size === 'small'
        ? { px: 1.1, py: 0.25 }
        : { px: 1.6, py: 0.5 };
  const fontSize = size === 'large' ? '1.65rem' : size === 'small' ? '0.82rem' : '1.08rem';

  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        borderRadius: 999,
        background: tier.gradient,
        border: `1.5px solid ${tier.border}`,
        color: tier.textColor,
        boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
        ...padding,
      }}
    >
      <Typography
        component="span"
        sx={{
          fontSize: size === 'large' ? '0.72rem' : '0.62rem',
          fontWeight: 800,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          opacity: 0.85,
        }}
      >
        DX RT
      </Typography>
      <Typography
        component="span"
        className="mono-num"
        sx={{
          fontSize,
          fontWeight: 800,
          lineHeight: 1.1,
        }}
      >
        {rating.toLocaleString()}
      </Typography>
    </Box>
  );
}

const UTAGE_PILL_META = {
  color: '#EC4899',
  bg: '#FCE7F3',
  darkBg: '#4A1230',
  short: 'UTAGE',
};

export function DifficultyPill({
  difficulty,
  level,
}: {
  difficulty: Difficulty | 'Utage';
  level?: string;
}) {
  const theme = useTheme();
  const isUtage = difficulty === 'Utage';
  const meta = isUtage ? UTAGE_PILL_META : DIFFICULTY_META[difficulty];
  const labelText = isUtage && level ? 'LV' : meta.short;
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.6,
        px: 1.1,
        py: 0.35,
        borderRadius: 999,
        bgcolor: theme.palette.mode === 'dark' ? meta.darkBg : meta.bg,
        border: `1px solid ${meta.color}55`,
        color: meta.color,
        lineHeight: 1,
      }}
    >
      <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.04em', lineHeight: 1 }}>
        {labelText}
      </Typography>
      {level && (
        <Typography className="mono-num" sx={{ fontSize: '0.74rem', fontWeight: 800, lineHeight: 1 }}>
          {level}
        </Typography>
      )}
    </Box>
  );
}

export function ChartTypeBadge({
  chartType,
  utageType,
}: {
  chartType: ChartType;
  utageType?: string;
}) {
  const label = chartType === 'UTAGE' && utageType ? `UTAGE ${utageType}` : chartType;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 20,
        px: 0.85,
        borderRadius: 999,
        fontSize: '0.65rem',
        fontWeight: 800,
        lineHeight: 1,
        letterSpacing: '0.06em',
        color: '#fff',
        background:
          chartType === 'DX'
            ? 'linear-gradient(110deg, #f43f5e 0%, #f59e0b 50%, #0ea5e9 100%)'
            : chartType === 'UTAGE'
              ? 'linear-gradient(110deg, #ec4899 0%, #a855f7 100%)'
              : '#0284c7',
      }}
    >
      {label}
    </Box>
  );
}

const SCORE_BADGE_BASE_SX = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  height: 20,
  px: 0.85,
  borderRadius: 999,
  fontSize: '0.68rem',
  fontWeight: 800,
  lineHeight: 1,
  whiteSpace: 'nowrap',
} as const;

export function ScoreBadges({
  rank,
  fc,
  fs,
  dxStars,
}: {
  rank: ClearRank;
  fc?: FcStatus;
  fs?: FsStatus;
  dxStars?: number;
}) {
  const rankStyle = getRankStyle(rank);
  const fcStyle = fc ? getFcStyle(fc) : null;
  const fsStyle = fs ? getFsStyle(fs) : null;

  return (
    <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
      <Box
        component="span"
        sx={{
          ...SCORE_BADGE_BASE_SX,
          px: 0.95,
          background: rankStyle.bg,
          color: rankStyle.color,
          letterSpacing: '0.02em',
        }}
      >
        {rank}
      </Box>
      {fcStyle && fc && (
        <Box
          component="span"
          sx={{
            ...SCORE_BADGE_BASE_SX,
            background: fcStyle.bg,
            color: fcStyle.color,
          }}
        >
          {fc}
        </Box>
      )}
      {fsStyle && fs && (
        <Box
          component="span"
          sx={{
            ...SCORE_BADGE_BASE_SX,
            background: fsStyle.bg,
            color: fsStyle.color,
          }}
        >
          {fs}
        </Box>
      )}
      {typeof dxStars === 'number' && dxStars > 0 && (
        <Box
          component="span"
          sx={{
            ...SCORE_BADGE_BASE_SX,
            px: 0.8,
            fontWeight: 700,
            bgcolor: dxStars >= 5 ? 'rgba(245, 158, 11, 0.2)' : 'rgba(56, 189, 248, 0.16)',
            color: dxStars >= 5 ? '#f59e0b' : '#0284c7',
          }}
        >
          ✦{dxStars}
        </Box>
      )}
    </Stack>
  );
}

export function SongArtThumb({
  title,
  difficulty,
  jacketUrl,
  size = 52,
}: {
  title: string;
  difficulty: Difficulty | 'Utage';
  jacketUrl?: string;
  size?: number;
}) {
  const meta = difficulty === 'Utage' ? UTAGE_PILL_META : DIFFICULTY_META[difficulty];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [jacketUrl]);

  // Deterministic visual hue from song title for graceful fallback if offline/missing
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = title.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hueA = Math.abs(hash) % 360;
  const hueB = (hueA + 48) % 360;

  if (jacketUrl && !imgFailed) {
    return (
      <Box
        component="img"
        src={jacketUrl}
        alt={title}
        loading="lazy"
        onError={() => setImgFailed(true)}
        sx={{
          width: size,
          height: size,
          borderRadius: 3,
          objectFit: 'cover',
          flexShrink: 0,
          border: `2px solid ${meta.color}`,
          bgcolor: 'action.hover',
          boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
        }}
      />
    );
  }

  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: 3,
        flexShrink: 0,
        background: `linear-gradient(135deg, hsl(${hueA}, 72%, 46%), hsl(${hueB}, 76%, 36%))`,
        border: `2px solid ${meta.color}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#ffffff',
        fontWeight: 800,
        fontSize: size * 0.36,
        letterSpacing: '-0.03em',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28)',
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 25% 20%, rgba(255,255,255,0.32), transparent 60%)',
        }}
      />
      <span style={{ position: 'relative' }}>{title.slice(0, 2).toUpperCase()}</span>
    </Box>
  );
}
