import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import TimelineRoundedIcon from '@mui/icons-material/TimelineRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import {
  getLatestRatingDelta,
  type PlayerProgressData,
} from '../utils/progressHistory';
import { ChartTypeBadge, DifficultyPill } from './RatingBadge';
import { MarqueeText } from './MarqueeText';

interface ProgressHistoryCardProps {
  history: PlayerProgressData;
  isLive: boolean;
  onClearHistory: () => void;
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return iso.slice(5, 10);
  }
}

export function ProgressHistoryCard({
  history,
  isLive,
  onClearHistory,
}: ProgressHistoryCardProps) {
  const theme = useTheme();
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const snaps = history.snapshots;
  const stats = getLatestRatingDelta(history);

  // Build responsive SVG coordinates for rating trend chart
  const chartW = 560;
  const chartH = 148;
  const padX = 28;
  const padY = 20;

  const ratings = snaps.map((s) => s.totalRating);
  const minR = ratings.length ? Math.min(...ratings) : 0;
  const maxR = ratings.length ? Math.max(...ratings) : 0;
  const span = Math.max(10, maxR - minR);

  const points = snaps.map((s, i) => {
    const x =
      snaps.length <= 1
        ? chartW / 2
        : padX + (i / (snaps.length - 1)) * (chartW - padX * 2);
    const y =
      snaps.length <= 1
        ? chartH / 2
        : chartH - padY - ((s.totalRating - minR) / span) * (chartH - padY * 2);
    return { x, y, snap: s, idx: i };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${chartH - padY} L ${points[0].x.toFixed(1)} ${chartH - padY} Z`
      : '';

  const activePoint =
    selectedIdx !== null && points[selectedIdx]
      ? points[selectedIdx]
      : points.length > 0
        ? points[points.length - 1]
        : null;

  return (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 2.8 } }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.2}
          sx={{ mb: 2 }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <TimelineRoundedIcon color="primary" />
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>
                Rating &amp; PB Progress History
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Tracked locally on-device whenever your Live Mode rating or B50 updates
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center">
            {stats.snapshotCount >= 2 && (
              <Chip
                size="small"
                icon={<TrendingUpRoundedIcon fontSize="small" />}
                label={`${stats.sinceFirst >= 0 ? '+' : ''}${stats.sinceFirst} RT (${stats.snapshotCount} syncs)`}
                className="mono-num"
                sx={{
                  fontWeight: 800,
                  bgcolor:
                    stats.sinceFirst >= 0
                      ? 'rgba(22, 163, 74, 0.16)'
                      : 'rgba(239, 68, 68, 0.14)',
                  color: stats.sinceFirst >= 0 ? 'success.main' : 'error.main',
                }}
              />
            )}
            {snaps.length > 0 && (
              <Button
                size="small"
                color="inherit"
                startIcon={<DeleteOutlineRoundedIcon fontSize="small" />}
                onClick={() => setConfirmClear(true)}
              >
                Clear
              </Button>
            )}
          </Stack>
        </Stack>

        {snaps.length === 0 ? (
          <Box
            sx={{
              p: 2.5,
              borderRadius: 4,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px dashed ${theme.m3.outlineVariant}`,
              textAlign: 'center',
            }}
          >
            <Typography variant="body2" fontWeight={700} gutterBottom>
              No Live Progress Snapshots Yet
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {isLive
                ? 'Your first baseline snapshot will record automatically once your Live B50 finishes syncing.'
                : 'Sign in to Live Mode to automatically record your rating growth and new B50 personal bests over time.'}
            </Typography>
          </Box>
        ) : (
          <Stack spacing={2.2}>
            {/* SVG Rating Trend Chart */}
            <Box
              sx={{
                p: 1.6,
                borderRadius: 4,
                bgcolor: theme.m3.surfaceContainerLowest,
                border: `1px solid ${theme.m3.outlineVariant}55`,
              }}
            >
              {activePoint && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mb: 1, px: 0.5 }}
                >
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    {formatShortDate(activePoint.snap.timestamp)} •{' '}
                    {activePoint.snap.playCount > 0
                      ? `${activePoint.snap.playCount.toLocaleString()} plays`
                      : 'Snapshot'}
                  </Typography>
                  <Typography variant="subtitle2" className="mono-num" fontWeight={800} color="primary.main">
                    {activePoint.snap.totalRating.toLocaleString()} RT (B15 {activePoint.snap.newTotal} + B35{' '}
                    {activePoint.snap.oldTotal})
                  </Typography>
                </Stack>
              )}

              <Box
                component="svg"
                viewBox={`0 0 ${chartW} ${chartH}`}
                sx={{ width: '100%', height: { xs: 120, sm: 148 }, display: 'block', overflow: 'visible' }}
              >
                <defs>
                  <linearGradient id="m3RatingAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={theme.palette.primary.main} stopOpacity="0.32" />
                    <stop offset="100%" stopColor={theme.palette.primary.main} stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal baseline guides */}
                <line
                  x1={padX}
                  y1={padY}
                  x2={chartW - padX}
                  y2={padY}
                  stroke={theme.m3.outlineVariant}
                  strokeDasharray="4 4"
                  strokeOpacity={0.5}
                />
                <line
                  x1={padX}
                  y1={chartH - padY}
                  x2={chartW - padX}
                  y2={chartH - padY}
                  stroke={theme.m3.outlineVariant}
                  strokeDasharray="4 4"
                  strokeOpacity={0.5}
                />

                {areaPath && <path d={areaPath} fill="url(#m3RatingAreaGrad)" />}
                {points.length >= 2 && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke={theme.palette.primary.main}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {points.map((p) => {
                  const isActive = activePoint?.idx === p.idx;
                  return (
                    <circle
                      key={p.snap.timestamp}
                      cx={p.x}
                      cy={p.y}
                      r={isActive ? 5.5 : 3.5}
                      fill={isActive ? theme.palette.primary.main : theme.m3.surfaceContainerLowest}
                      stroke={theme.palette.primary.main}
                      strokeWidth="2.2"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedIdx(p.idx)}
                      onMouseEnter={() => setSelectedIdx(p.idx)}
                    />
                  );
                })}
              </Box>

              <Stack direction="row" justifyContent="space-between" sx={{ px: 0.5, mt: 0.5 }}>
                <Typography variant="caption" className="mono-num" color="text.secondary">
                  {formatShortDate(snaps[0].timestamp)} ({snaps[0].totalRating.toLocaleString()})
                </Typography>
                <Typography variant="caption" className="mono-num" color="text.secondary">
                  Peak: {maxR.toLocaleString()} RT
                </Typography>
                <Typography variant="caption" className="mono-num" color="text.secondary">
                  {formatShortDate(snaps[snaps.length - 1].timestamp)} (
                  {snaps[snaps.length - 1].totalRating.toLocaleString()})
                </Typography>
              </Stack>
            </Box>

            {/* Recent PB & New B50 Gains */}
            {history.gains.length > 0 && (
              <Box>
                <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mb: 1, display: 'block' }}>
                  RECENT PERSONAL BESTS &amp; NEW B50 ENTRIES ({history.gains.length})
                </Typography>
                <Stack spacing={1}>
                  {history.gains.slice(0, 8).map((g) => {
                    const achDelta =
                      g.prevAchievement !== undefined
                        ? g.newAchievement - g.prevAchievement
                        : null;
                    const rtDelta =
                      g.prevRating !== undefined ? g.newRating - g.prevRating : null;
                    return (
                        <Box
                        key={g.id}
                        sx={{
                          p: 1.4,
                          borderRadius: 3.5,
                          bgcolor: theme.m3.surfaceContainerLowest,
                          border: `1px solid ${theme.m3.outlineVariant}55`,
                        }}
                      >
                        <MarqueeText variant="subtitle2" fontWeight={800}>
                          {g.title}
                        </MarqueeText>
                        <Stack
                          direction="row"
                          justifyContent="space-between"
                          alignItems="center"
                          spacing={1}
                          flexWrap="wrap"
                          useFlexGap
                          sx={{ mt: 0.55 }}
                        >
                          <Stack direction="row" spacing={0.6} alignItems="center">
                            <DifficultyPill difficulty={g.difficulty} level={g.level} />
                            <ChartTypeBadge chartType={g.chartType} />
                          </Stack>

                          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ flexShrink: 0 }}>
                            {g.kind === 'new_b50' ? (
                              <Chip
                                size="small"
                                label={`NEW B50 • ${g.newRating} RT`}
                                className="mono-num"
                                color="primary"
                                sx={{ height: 22, fontSize: '0.7rem', fontWeight: 800 }}
                              />
                            ) : (
                              <>
                                {achDelta !== null && achDelta > 0 && (
                                  <Chip
                                    size="small"
                                    label={`+${achDelta.toFixed(4)}%`}
                                    className="mono-num"
                                    sx={{
                                      height: 22,
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      bgcolor: 'rgba(22, 163, 74, 0.16)',
                                      color: 'success.main',
                                    }}
                                  />
                                )}
                                {rtDelta !== null && rtDelta > 0 && (
                                  <Chip
                                    size="small"
                                    label={`+${rtDelta} RT`}
                                    className="mono-num"
                                    color="primary"
                                    sx={{ height: 22, fontSize: '0.7rem', fontWeight: 800 }}
                                  />
                                )}
                              </>
                            )}
                          </Stack>
                        </Stack>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          className="mono-num"
                          display="block"
                          sx={{ mt: 0.5 }}
                        >
                          {formatShortDate(g.timestamp)} •{' '}
                          {g.prevAchievement !== undefined
                            ? `${g.prevAchievement.toFixed(4)}% → ${g.newAchievement.toFixed(4)}%`
                            : `${g.newAchievement.toFixed(4)}%`}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            )}
          </Stack>
        )}
      </CardContent>

      <Dialog open={confirmClear} onClose={() => setConfirmClear(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Clear Progress History?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            This removes all locally recorded rating snapshots and PB gain entries for{' '}
            <strong>{history.playerName}</strong> on this device. Your actual NET scores are not affected.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirmClear(false)} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              onClearHistory();
              setConfirmClear(false);
            }}
          >
            Clear History
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
