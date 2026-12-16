import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  Grid2 as Grid,
  IconButton,
  LinearProgress,
  Slider,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import LayersRoundedIcon from '@mui/icons-material/LayersRounded';
import type { PlayRecord, SongScore } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  ScoreBadges,
  SongArtThumb,
} from './RatingBadge';
import {
  computeSingleSongRating,
  getDxStarRatio,
  getRankFromAchievement,
} from '../utils/rating';
import { maimaiApi } from '../services/api';
import { toSafeExternalHttpUrl } from '../utils/safeUrl';
import { useGrindQueue } from '../utils/grindQueue';

export type InspectableItem =
  | { kind: 'song'; data: SongScore }
  | { kind: 'record'; data: PlayRecord };

interface ScoreDetailSheetProps {
  item: InspectableItem | null;
  onClose: () => void;
  b50Floor?: number;
}

const NOTE_TYPE_COLORS = [
  { key: 'tap' as const, label: 'Tap', color: '#ec4899' },
  { key: 'hold' as const, label: 'Hold', color: '#a855f7' },
  { key: 'slide' as const, label: 'Slide', color: '#38bdf8' },
  { key: 'touch' as const, label: 'Touch', color: '#facc15' },
  { key: 'break' as const, label: 'Break', color: '#f97316' },
];

export function ScoreDetailSheet({ item, onClose, b50Floor = 300 }: ScoreDetailSheetProps) {
  const theme = useTheme();
  const [simTarget, setSimTarget] = useState<number>(100.5);
  const [simAp, setSimAp] = useState<boolean>(false);
  const [liveDetail, setLiveDetail] = useState<Partial<PlayRecord> | null>(null);
  const grindQueue = useGrindQueue();

  useEffect(() => {
    if (!item) return;
    const baseAch = item.data.achievement;
    setSimTarget(Math.min(100.5, Math.max(97.0, Number((baseAch + 0.3).toFixed(2)))));
    setSimAp(item.data.fc === 'AP' || item.data.fc === 'AP+');
    setLiveDetail(null);

    if (item.kind === 'record' && item.data.idx && !item.data.judgements) {
      maimaiApi
        .getRecordDetail(item.data.idx)
        .then((d) => setLiveDetail(d))
        .catch(() => {});
    }
  }, [item]);

  if (!item) return null;

  const data = item.data;
  const record: PlayRecord | null =
    item.kind === 'record' ? { ...item.data, ...(liveDetail || {}) } : null;

  const dxPct = getDxStarRatio(data.dxScore, data.dxScoreMax);
  const simulatedRating = computeSingleSongRating(data.levelValue, simTarget, simAp);
  const ratingGainOverCurrent = simulatedRating - data.rating;
  const ratingGainOverFloor = Math.max(0, simulatedRating - Math.max(data.rating, b50Floor));

  const fast = record?.fastCount ?? 0;
  const late = record?.lateCount ?? 0;
  const fastRatio = fast + late > 0 ? (fast / (fast + late)) * 100 : 50;

  const designer = data.noteDesigner || record?.notesDesigner;
  const noteCounts = data.noteCounts;
  const regions = data.regions;
  const otherCharts = data.otherCharts;

  return (
    <Drawer
      anchor="right"
      open={Boolean(item)}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 480 },
          bgcolor: theme.m3.surfaceContainerLow,
          borderTopLeftRadius: { xs: 0, sm: '28px' },
          borderBottomLeftRadius: { xs: 0, sm: '28px' },
          px: { xs: 2, sm: 3 },
          pt: { xs: 'calc(env(safe-area-inset-top, 0px) + 16px)', sm: 3 },
          pb: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 24px)', sm: 3 },
        },
      }}
    >
      <Stack spacing={2.5}>
        {/* Header with High-Res Jacket Artwork */}
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Stack direction="row" spacing={1.8} alignItems="center" sx={{ minWidth: 0 }}>
            <SongArtThumb
              title={data.title}
              difficulty={data.chartType === 'UTAGE' ? 'Utage' : data.difficulty}
              jacketUrl={data.jacketFullUrl || data.jacketUrl}
              size={78}
            />
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.6 }}>
                <DifficultyPill
                  difficulty={data.chartType === 'UTAGE' ? 'Utage' : data.difficulty}
                  level={data.level !== '—' ? data.level : undefined}
                />
                <ChartTypeBadge chartType={data.chartType} utageType={data.utageType} />
                {data.chartType !== 'UTAGE' && (
                  <Typography variant="caption" color="text.secondary" className="mono-num" fontWeight={700}>
                    CC {data.levelValue.toFixed(1)}
                  </Typography>
                )}
              </Stack>
              <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
                {data.title}
              </Typography>
              {data.artist && (
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.2 }}>
                  {data.artist}
                </Typography>
              )}
              {record?.playedAt && (
                <Typography variant="caption" color="text.secondary" display="block">
                  Track {record.trackNumber} • {record.playedAt}
                </Typography>
              )}
            </Box>
          </Stack>
          <Stack direction="row" spacing={0.3} alignItems="center" sx={{ flexShrink: 0 }}>
            <Tooltip
              title={
                grindQueue.isPinned(data) ? 'Remove from Grind List' : 'Pin to Grind List'
              }
            >
              <IconButton
                onClick={() => grindQueue.toggle(data)}
                aria-label={
                  grindQueue.isPinned(data) ? 'Remove from Grind List' : 'Pin to Grind List'
                }
                sx={{ color: grindQueue.isPinned(data) ? 'warning.main' : 'text.secondary' }}
              >
                {grindQueue.isPinned(data) ? (
                  <BookmarkRoundedIcon />
                ) : (
                  <BookmarkBorderRoundedIcon />
                )}
              </IconButton>
            </Tooltip>
            <IconButton onClick={onClose} aria-label="Close detail sheet">
              <CloseRoundedIcon />
            </IconButton>
          </Stack>
        </Stack>

        {/* Main Score Highlight */}
        <Box
          sx={{
            p: 2.2,
            borderRadius: 5,
            bgcolor: theme.m3.surfaceContainerHigh,
            border: `1px solid ${theme.m3.outlineVariant}66`,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="flex-end">
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                ACHIEVEMENT
              </Typography>
              <Typography variant="h4" className="mono-num" fontWeight={800}>
                {data.achievement.toFixed(4)}%
              </Typography>
            </Box>
            <Box textAlign="right">
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                DX RATING
              </Typography>
              <Typography
                variant="h5"
                className="mono-num"
                fontWeight={800}
                color="primary.main"
              >
                {data.chartType === 'UTAGE' ? '—' : data.rating}
              </Typography>
            </Box>
          </Stack>

          <Box sx={{ mt: 1.5 }}>
            <ScoreBadges
              rank={data.rank}
              fc={data.fc}
              fs={data.fs}
              dxStars={data.dxStars}
            />
          </Box>

          {/* DX Score Bar */}
          {data.dxScoreMax > 0 && (
            <Box sx={{ mt: 2 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.6 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  DX SCORE ({dxPct.toFixed(1)}%)
                </Typography>
                <Typography variant="caption" className="mono-num" fontWeight={700}>
                  {data.dxScore.toLocaleString()} / {data.dxScoreMax.toLocaleString()}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={dxPct}
                sx={{
                  height: 8,
                  borderRadius: 999,
                  bgcolor: theme.m3.surfaceContainerLowest,
                }}
              />
            </Box>
          )}
        </Box>

                {/* Note Judgements & Timing (Playlog Detail) */}
        {record?.judgements && record.judgements.length > 0 && (
          <Box
            sx={{
              p: 2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
              <Typography variant="subtitle2" fontWeight={800}>
                Note Judgement Breakdown
              </Typography>
              {record.maxCombo && (
                <Chip
                  size="small"
                  label={`Combo ${record.maxCombo}`}
                  className="mono-num"
                  sx={{ bgcolor: theme.m3.secondaryContainer, color: theme.m3.onSecondaryContainer }}
                />
              )}
            </Stack>

            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ px: 0.8, fontWeight: 700, fontSize: '0.72rem' }}>Type</TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem', color: '#f59e0b' }}>
                    CRIT
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem', color: '#fb923c' }}>
                    PERF
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem', color: '#ec4899' }}>
                    GRT
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem', color: '#22c55e' }}>
                    GOOD
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem', color: '#94a3b8' }}>
                    MISS
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {record.judgements.map((row) => (
                  <TableRow key={row.type}>
                    <TableCell sx={{ px: 0.8, fontWeight: 600, fontSize: '0.78rem' }}>{row.type}</TableCell>
                    <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.78rem' }}>
                      {row.critical}
                    </TableCell>
                    <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.78rem' }}>
                      {row.perfect}
                    </TableCell>
                    <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.78rem' }}>
                      {row.great}
                    </TableCell>
                    <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.78rem' }}>
                      {row.good}
                    </TableCell>
                    <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.78rem' }}>
                      {row.miss}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Fast / Late Balance */}
            {(record.fastCount !== undefined || record.lateCount !== undefined) && (
              <Box sx={{ mt: 2 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#0ea5e9' }}>
                    FAST {fast}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Timing Balance
                  </Typography>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#f43f5e' }}>
                    LATE {late}
                  </Typography>
                </Stack>
                <Box
                  sx={{
                    height: 8,
                    borderRadius: 999,
                    overflow: 'hidden',
                    display: 'flex',
                    bgcolor: theme.m3.surfaceContainer,
                  }}
                >
                  <Box sx={{ width: `${fastRatio}%`, bgcolor: '#0ea5e9' }} />
                  <Box sx={{ width: `${100 - fastRatio}%`, bgcolor: '#f43f5e' }} />
                </Box>
              </Box>
            )}
          </Box>
        )}

        {/* Song & Chart Details from arcade-songs.zetaraku.dev */}
        {(data.bpm || data.version || data.releaseDate || designer || noteCounts || regions) && (
          <Box
            sx={{
              p: 2.2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 1.6 }}
            >
              <Typography variant="subtitle2" fontWeight={800}>
                Song & Chart Details
              </Typography>
              {(() => {
                const safeZetarakuUrl = toSafeExternalHttpUrl(data.zetarakuUrl, ['arcade-songs.zetaraku.dev']);
                return safeZetarakuUrl ? (
                  <Button
                    size="small"
                    href={safeZetarakuUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '14px !important' }} />}
                    sx={{ py: 0.25, px: 1.2, fontSize: '0.72rem' }}
                  >
                    arcade-songs
                  </Button>
                ) : null;
              })()}
            </Stack>

            <Grid container spacing={1.2}>
              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <SpeedRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      BPM
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                    {data.bpm ? `${data.bpm} BPM` : '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <LayersRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      VERSION
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" fontWeight={800} noWrap>
                    {data.version || '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <CalendarMonthRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      RELEASE DATE
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                    {data.releaseDate || '—'}
                  </Typography>
                </Box>
              </Grid>

              <Grid size={{ xs: 6 }}>
                <Box sx={{ p: 1.3, borderRadius: 3, bgcolor: theme.m3.surfaceContainerLow }}>
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 0.3 }}>
                    <BrushRoundedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      NOTES DESIGNER
                    </Typography>
                  </Stack>
                  <Typography variant="subtitle2" fontWeight={800} noWrap>
                    {designer || '—'}
                  </Typography>
                </Box>
              </Grid>
            </Grid>

            {/* Region availability */}
            {regions && (
              <Stack
                direction="row"
                spacing={0.8}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
                sx={{ mt: 1.5 }}
              >
                <PublicRoundedIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
                <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ mr: 0.4 }}>
                  REGIONS
                </Typography>
                {(
                  [
                    ['JP', regions.jp],
                    ['INTL', regions.intl],
                    ['USA', regions.usa],
                    ['CN', regions.cn],
                  ] as const
                ).map(([code, available]) => (
                  <Chip
                    key={code}
                    size="small"
                    label={code}
                    sx={{
                      height: 20,
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      borderRadius: 999,
                      bgcolor: available
                        ? 'rgba(22, 163, 74, 0.16)'
                        : theme.m3.surfaceContainerHigh,
                      color: available ? 'success.main' : theme.m3.onSurfaceVariant,
                      opacity: available ? 1 : 0.45,
                      '& .MuiChip-label': { px: 0.9 },
                    }}
                  />
                ))}
              </Stack>
            )}

            {/* Chart Note Composition Bar */}
            {noteCounts && noteCounts.total > 0 && (
              <Box sx={{ mt: 2 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.7 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    CHART NOTE COMPOSITION
                  </Typography>
                  <Typography variant="caption" className="mono-num" fontWeight={800}>
                    {noteCounts.total.toLocaleString()} Total Notes
                  </Typography>
                </Stack>

                <Box
                  sx={{
                    height: 9,
                    borderRadius: 999,
                    overflow: 'hidden',
                    display: 'flex',
                    bgcolor: theme.m3.surfaceContainerHigh,
                  }}
                >
                  {NOTE_TYPE_COLORS.map((nt) => {
                    const val = noteCounts[nt.key] ?? 0;
                    if (val <= 0) return null;
                    const pct = (val / noteCounts.total) * 100;
                    return (
                      <Tooltip key={nt.key} title={`${nt.label}: ${val} (${pct.toFixed(1)}%)`}>
                        <Box sx={{ width: `${pct}%`, bgcolor: nt.color }} />
                      </Tooltip>
                    );
                  })}
                </Box>

                <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                  {NOTE_TYPE_COLORS.map((nt) => {
                    const val = noteCounts[nt.key];
                    if (val === null || val === undefined) return null;
                    return (
                      <Stack key={nt.key} direction="row" spacing={0.5} alignItems="center">
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            bgcolor: nt.color,
                          }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {nt.label}
                        </Typography>
                        <Typography variant="caption" className="mono-num" fontWeight={700}>
                          {val}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
            )}
          </Box>
        )}

        {/* All Charts for This Song */}
        {otherCharts && otherCharts.length > 0 && (
          <Box
            sx={{
              p: 2,
              borderRadius: 5,
              bgcolor: theme.m3.surfaceContainerLowest,
              border: `1px solid ${theme.m3.outlineVariant}66`,
            }}
          >
            <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1.2 }}>
              All Charts for This Song ({otherCharts.length})
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>Chart</TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>
                    CC
                  </TableCell>
                  <TableCell align="right" sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>
                    Notes
                  </TableCell>
                  <TableCell sx={{ px: 0.6, fontWeight: 700, fontSize: '0.72rem' }}>Designer</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {otherCharts.map((ch, idx) => {
                  const isCurrent =
                    ch.type === data.chartType && ch.difficulty === data.difficulty;
                  return (
                    <TableRow
                      key={`${ch.type}-${ch.difficulty}-${idx}`}
                      sx={{
                        bgcolor: isCurrent ? `${theme.palette.primary.main}18` : 'transparent',
                      }}
                    >
                      <TableCell sx={{ px: 0.6 }}>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <ChartTypeBadge chartType={ch.type} />
                          <DifficultyPill difficulty={ch.difficulty} level={ch.level} />
                        </Stack>
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.76rem', fontWeight: 700 }}>
                        {ch.levelValue.toFixed(1)}
                      </TableCell>
                      <TableCell align="right" className="mono-num" sx={{ px: 0.6, fontSize: '0.76rem' }}>
                        {ch.noteCounts?.total ?? '—'}
                      </TableCell>
                      <TableCell sx={{ px: 0.6, fontSize: '0.74rem', maxWidth: 110 }} title={ch.noteDesigner || ''}>
                        <Typography variant="caption" noWrap display="block">
                          {ch.noteDesigner || '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        )}

        <Divider />

        {/* Interactive What-If Rating Simulator (not applicable to Utage charts) */}
        {data.chartType !== 'UTAGE' && (
        <Box
          sx={{
            p: 2.2,
            borderRadius: 5,
            bgcolor: theme.m3.primaryContainer,
            color: theme.m3.onPrimaryContainer,
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <AutoAwesomeRoundedIcon fontSize="small" />
              <Typography variant="subtitle2" fontWeight={800}>
                Rating Gain Simulator
              </Typography>
            </Stack>
            <Chip
              size="small"
              clickable
              label={simAp ? 'AP (+1) ✓' : 'AP (+1)'}
              onClick={() => setSimAp((v) => !v)}
              sx={{
                height: 22,
                fontSize: '0.68rem',
                fontWeight: 800,
                bgcolor: simAp ? '#f59e0b' : theme.m3.surfaceContainerLowest,
                color: simAp ? '#fff' : theme.m3.onSurface,
              }}
            />
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography variant="body2">
              Target: <strong className="mono-num">{simTarget.toFixed(2)}%</strong> (
              {getRankFromAchievement(simTarget)})
            </Typography>
            <Typography variant="h6" className="mono-num" fontWeight={800}>
              {simulatedRating} RT
            </Typography>
          </Stack>

          <Box sx={{ px: 1.2 }}>
            <Slider
              aria-label="Target achievement percentage"
              value={simTarget}
              min={97.0}
              max={100.5}
              step={0.1}
              marks={[
                { value: 97.0, label: 'S' },
                { value: 99.0, label: 'SS' },
                { value: 100.0, label: 'SSS' },
                { value: 100.5, label: 'SSS+' },
              ]}
              onChange={(_, v) => setSimTarget(v as number)}
              sx={{
                color: theme.palette.primary.main,
                '& .MuiSlider-markLabel': {
                  color: theme.m3.onPrimaryContainer,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                },
              }}
            />
          </Box>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
            <Chip
              size="small"
              label={
                ratingGainOverCurrent >= 0
                  ? `+${ratingGainOverCurrent} vs current chart`
                  : `${ratingGainOverCurrent} vs current`
              }
              sx={{
                bgcolor: theme.m3.surfaceContainerLowest,
                color: theme.m3.onSurface,
                fontWeight: 700,
              }}
            />
            <Chip
              size="small"
              label={`+${ratingGainOverFloor} net B50 gain`}
              sx={{
                bgcolor: theme.m3.surfaceContainerLowest,
                color: theme.m3.onSurface,
                fontWeight: 700,
              }}
            />
          </Stack>
        </Box>
        )}
      </Stack>
    </Drawer>
  );
}
