import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  IconButton,
  Menu,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import type { PlayerProfile, RatingBreakdown, SongScore } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  RatingPlate,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import { B50ImageDialog } from '../components/B50ImageDialog';
import { ProgressHistoryCard } from '../components/ProgressHistoryCard';
import { RatingSimulatorCard } from '../components/RatingSimulatorCard';
import { GoalRatingPlannerCard } from '../components/GoalRatingPlannerCard';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { MarqueeText } from '../components/MarqueeText';
import {
  buildRatingRecommendations,
  type RecommendationBucket,
  type RecommendationSort,
  type RecommendationTarget,
} from '../utils/ratingTools';
import { exportScoresFile, type ScoreExportFormat } from '../utils/scoreExporter';
import { useGrindQueue } from '../utils/grindQueue';
import type { PlayerProgressData } from '../utils/progressHistory';

interface RatingPageProps {
  profile: PlayerProfile;
  rating: RatingBreakdown;
  allSongs: SongScore[];
  progressHistory?: PlayerProgressData;
  onClearProgressHistory?: () => void;
  onInspect: (item: InspectableItem) => void;
}

export function RatingPage({
  profile,
  rating,
  allSongs,
  progressHistory,
  onClearProgressHistory,
  onInspect,
}: RatingPageProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<'new' | 'old' | 'all' | 'recommend' | 'planner' | 'simulator'>('new');
  const [b50ImageOpen, setB50ImageOpen] = useState(false);
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);
  const [recBucket, setRecBucket] = useState<RecommendationBucket>('all');
  const [recTarget, setRecTarget] = useState<RecommendationTarget>('auto');
  const [recMaxGap, setRecMaxGap] = useState<number | 'any'>(2.0);
  const [recSort, setRecSort] = useState<RecommendationSort>('efficiency');
  const grindQueue = useGrindQueue();

  const visibleSongs = useMemo(() => {
    if (tab === 'new') return rating.newSongs;
    if (tab === 'old') return rating.oldSongs;
    return [...rating.newSongs, ...rating.oldSongs].sort((a, b) => b.rating - a.rating);
  }, [tab, rating]);

  // Quick top-3 realistic rating-up targets for the summary banner
  const topRecommendations = useMemo(
    () =>
      buildRatingRecommendations(rating, allSongs, {
        bucket: 'all',
        target: 'auto',
        maxGapPct: 1.5,
        sortBy: 'efficiency',
        limit: 3,
      }),
    [rating, allSongs]
  );

  // Full interactive recommendations for the "What to Play Next" tab
  const fullRecommendations = useMemo(
    () =>
      buildRatingRecommendations(rating, allSongs, {
        bucket: recBucket,
        target: recTarget,
        maxGapPct: recMaxGap === 'any' ? null : recMaxGap,
        sortBy: recSort,
        limit: 36,
      }),
    [rating, allSongs, recBucket, recTarget, recMaxGap, recSort]
  );

  const handleExport = async (format: ScoreExportFormat) => {
    setExportAnchor(null);
    await exportScoresFile(format, {
      songs: allSongs.length > 0 ? allSongs : [...rating.newSongs, ...rating.oldSongs],
      rating,
      profile,
    });
  };

  const newSharePct =
    rating.totalRating > 0 ? (rating.newTotal / rating.totalRating) * 100 : 30;

  return (
    <Stack spacing={3}>
      {/* B50 Header Banner */}
      <Card sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5, md: 3 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                B50 Rating
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <RatingPlate rating={rating.totalRating} size="medium" />
              <Button
                variant="contained"
                size="small"
                startIcon={<ImageRoundedIcon />}
                onClick={() => setB50ImageOpen(true)}
              >
                Generate B50 Image
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<DownloadRoundedIcon />}
                onClick={(e) => setExportAnchor(e.currentTarget)}
              >
                Export
              </Button>
              <Menu
                anchorEl={exportAnchor}
                open={Boolean(exportAnchor)}
                onClose={() => setExportAnchor(null)}
              >
                <MenuItem onClick={() => void handleExport('b50-json')}>B50 Breakdown (JSON)</MenuItem>
                <MenuItem onClick={() => void handleExport('b50-csv')}>B50 Breakdown (CSV)</MenuItem>
                <MenuItem onClick={() => void handleExport('library-json')}>
                  Full Backup (JSON)
                </MenuItem>
                <MenuItem onClick={() => void handleExport('dxrating-json')}>
                  DXRating.net Format (JSON)
                </MenuItem>
              </Menu>
            </Stack>
          </Stack>

          {/* Split proportion bar */}
          <Box sx={{ mt: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.7 }}>
              <Typography variant="caption" fontWeight={700} color="primary.main">
                NEW B15{rating.newVersionLabel ? ` (${rating.newVersionLabel})` : ''}:{' '}
                {rating.newTotal.toLocaleString()} RT (Avg {rating.newAvg} • Floor{' '}
                {rating.newFloor})
              </Typography>
              <Typography variant="caption" fontWeight={700} color="text.secondary">
                OLD B35: {rating.oldTotal.toLocaleString()} RT (Avg {rating.oldAvg} • Floor{' '}
                {rating.oldFloor})
              </Typography>
            </Stack>
            <Box
              sx={{
                height: 10,
                borderRadius: 999,
                overflow: 'hidden',
                display: 'flex',
                bgcolor: theme.m3.surfaceContainerLowest,
              }}
            >
              <Box sx={{ width: `${newSharePct}%`, bgcolor: theme.palette.primary.main }} />
              <Box sx={{ flex: 1, bgcolor: theme.m3.tertiary }} />
            </Box>
          </Box>
        </CardContent>
      </Card>

      {/* Recommended Rating-Up Targets Banner */}
      {tab !== 'recommend' && tab !== 'simulator' && tab !== 'planner' && topRecommendations.length > 0 && (
        <Card
          sx={{
            bgcolor: theme.m3.primaryContainer,
            color: theme.m3.onPrimaryContainer,
            border: 'none',
          }}
        >
          <CardContent sx={{ p: 2.5 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              spacing={1}
              sx={{ mb: 1.8 }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <AutoAwesomeRoundedIcon fontSize="small" />
                <Typography variant="subtitle1" fontWeight={800}>
                  Top Rating-Up Targets
                </Typography>
              </Stack>
              <Button
                size="small"
                color="inherit"
                onClick={() => setTab('recommend')}
                sx={{ fontWeight: 700 }}
              >
                Open Recommender
              </Button>
            </Stack>
            <Grid container spacing={1.5}>
              {topRecommendations.map((rec) => (
                <Grid key={`${rec.song.id}-${rec.targetAchievement}`} size={{ xs: 12, md: 4 }}>
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => onInspect({ kind: 'song', data: rec.song })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ')
                        onInspect({ kind: 'song', data: rec.song });
                    }}
                    sx={{
                      p: 1.6,
                      borderRadius: 4,
                      bgcolor: theme.m3.surfaceContainerLowest,
                      color: theme.m3.onSurface,
                      cursor: 'pointer',
                      border: `1px solid ${theme.m3.outlineVariant}55`,
                      '&:hover': { borderColor: theme.palette.primary.main },
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <MarqueeText variant="subtitle2" fontWeight={700}>
                        {rec.song.title}
                      </MarqueeText>
                      <Chip
                        size="small"
                        label={`+${rec.netGain} RT`}
                        className="mono-num"
                        sx={{
                          fontWeight: 800,
                          flexShrink: 0,
                          bgcolor: 'rgba(22, 163, 74, 0.16)',
                          color: 'success.main',
                        }}
                      />
                    </Stack>
                    <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mt: 0.8 }}>
                      <DifficultyPill difficulty={rec.song.difficulty} level={rec.song.level} />
                      <Typography variant="caption" className="mono-num" color="text.secondary">
                        {rec.song.achievement.toFixed(2)}% →{' '}
                        <strong>
                          {rec.targetAchievement.toFixed(1)}% ({rec.targetRank})
                        </strong>
                      </Typography>
                    </Stack>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Segmented M3 Tabs */}
      <Box sx={{ maxWidth: '100%' }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            display: 'inline-flex',
            maxWidth: '100%',
            bgcolor: theme.m3.surfaceContainerHigh,
            borderRadius: 999,
            p: 0.5,
            minHeight: 42,
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              borderRadius: 999,
              minHeight: 36,
              px: { xs: 1.6, sm: 2.5 },
              '&.Mui-selected': {
                bgcolor: theme.m3.secondaryContainer,
                color: theme.m3.onSecondaryContainer,
              },
            },
          }}
        >
          <Tab
            value="new"
            label={rating.newVersionLabel ? `Best 15 New (${rating.newVersionLabel})` : 'Best 15 New'}
          />
          <Tab value="old" label={`Best 35 Old`} />
          <Tab value="all" label={`All 50`} />
          <Tab value="recommend" label="What to Play Next" />
          <Tab value="planner" label="Goal Planner" />
          <Tab value="simulator" label="What-If Simulator" />
        </Tabs>
      </Box>

      {/* Goal Rating Planner & What-If Rating Simulator */}
      {tab === 'planner' ? (
        <GoalRatingPlannerCard rating={rating} onInspect={onInspect} />
      ) : tab === 'simulator' ? (
        <RatingSimulatorCard rating={rating} allSongs={allSongs} />
      ) : tab === 'recommend' ? (
        <Stack spacing={2}>
          <Card>
            <CardContent sx={{ p: 2.2 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.2}
                alignItems={{ xs: 'stretch', sm: 'center' }}
                flexWrap="wrap"
                useFlexGap
              >
                <Select
                  size="small"
                  value={recBucket}
                  onChange={(e) => setRecBucket(e.target.value as RecommendationBucket)}
                  sx={{ minWidth: 135 }}
                >
                  <MenuItem value="all">All Pools (B15 + B35)</MenuItem>
                  <MenuItem value="new">New B15 Only</MenuItem>
                  <MenuItem value="old">Old B35 Only</MenuItem>
                </Select>

                <Select
                  size="small"
                  value={recTarget}
                  onChange={(e) => setRecTarget(e.target.value as RecommendationTarget)}
                  sx={{ minWidth: 145 }}
                >
                  <MenuItem value="auto">Target: Nearest Gain</MenuItem>
                  <MenuItem value="SSS+">Target: SSS+ (100.5%)</MenuItem>
                  <MenuItem value="SSS">Target: SSS (100.0%)</MenuItem>
                  <MenuItem value="SS+">Target: SS+ (99.5%)</MenuItem>
                  <MenuItem value="SS">Target: SS (99.0%)</MenuItem>
                  <MenuItem value="S+">Target: S+ (98.0%)</MenuItem>
                  <MenuItem value="S">Target: S (97.0%)</MenuItem>
                </Select>

                <Select
                  size="small"
                  value={String(recMaxGap)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRecMaxGap(v === 'any' ? 'any' : Number(v));
                  }}
                  sx={{ minWidth: 135 }}
                >
                  <MenuItem value="0.5">Gap ≤ 0.5%</MenuItem>
                  <MenuItem value="1">Gap ≤ 1.0%</MenuItem>
                  <MenuItem value="2">Gap ≤ 2.0%</MenuItem>
                  <MenuItem value="4">Gap ≤ 4.0%</MenuItem>
                  <MenuItem value="any">Any % Gap</MenuItem>
                </Select>

                <Select
                  size="small"
                  value={recSort}
                  onChange={(e) => setRecSort(e.target.value as RecommendationSort)}
                  sx={{ minWidth: 155 }}
                >
                  <MenuItem value="efficiency">Sort: Best Gain / Effort</MenuItem>
                  <MenuItem value="gain">Sort: Highest +RT</MenuItem>
                  <MenuItem value="gap">Sort: Smallest % Gap</MenuItem>
                </Select>

                <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
                  {fullRecommendations.length} chart{fullRecommendations.length === 1 ? '' : 's'} shown
                </Typography>
              </Stack>
            </CardContent>
          </Card>

          {fullRecommendations.length === 0 ? (
            <Card>
              <CardContent sx={{ py: 4, textAlign: 'center' }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  No matching rating-up targets for these filters.
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  Try raising the max % gap, switching the target rank, or opening the Songs tab once to load your full score library.
                </Typography>
              </CardContent>
            </Card>
          ) : (
            <Grid container spacing={2}>
              {fullRecommendations.map((rec) => (
                <Grid key={`${rec.song.id}-${rec.targetAchievement}`} size={{ xs: 12, sm: 6, lg: 4 }}>
                  <Card
                    role="button"
                    tabIndex={0}
                    onClick={() => onInspect({ kind: 'song', data: rec.song })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: rec.song });
                    }}
                    sx={{
                      height: '100%',
                      cursor: 'pointer',
                      transition: 'transform 140ms ease, border-color 140ms ease',
                      '&:hover': {
                        transform: 'translateY(-2px)',
                        borderColor: theme.palette.primary.main,
                      },
                    }}
                  >
                    <CardContent sx={{ p: 2 }}>
                      <Stack direction="row" spacing={1.4} alignItems="flex-start">
                        <SongArtThumb
                          title={rec.song.title}
                          difficulty={rec.song.difficulty}
                          jacketUrl={rec.song.jacketUrl}
                          size={50}
                        />
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={0.8}>
                            <Typography variant="caption" fontWeight={800} color="primary.main">
                              {rec.bucket === 'new' ? 'NEW B15' : 'OLD B35'}
                              {rec.inCurrentB50 ? ' • IN B50' : ' • ENTRY'}
                            </Typography>
                            <Stack direction="row" spacing={0.4} alignItems="center">
                              <Tooltip
                                title={
                                  grindQueue.isPinned(rec.song)
                                    ? 'Remove from Grind List'
                                    : 'Pin to Grind List'
                                }
                              >
                                <IconButton
                                  size="small"
                                  aria-label={
                                    grindQueue.isPinned(rec.song)
                                      ? 'Remove from Grind List'
                                      : 'Pin to Grind List'
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    grindQueue.toggle(rec.song);
                                  }}
                                  sx={{
                                    minWidth: 32,
                                    minHeight: 32,
                                    p: 0.75,
                                    color: grindQueue.isPinned(rec.song)
                                      ? 'warning.main'
                                      : 'text.disabled',
                                  }}
                                >
                                  {grindQueue.isPinned(rec.song) ? (
                                    <BookmarkRoundedIcon sx={{ fontSize: 18 }} />
                                  ) : (
                                    <BookmarkBorderRoundedIcon sx={{ fontSize: 18 }} />
                                  )}
                                </IconButton>
                              </Tooltip>
                              <Chip
                                size="small"
                                label={`+${rec.netGain} RT`}
                                className="mono-num"
                                sx={{
                                  height: 22,
                                  fontWeight: 800,
                                  bgcolor: 'rgba(22, 163, 74, 0.16)',
                                  color: 'success.main',
                                }}
                              />
                            </Stack>
                          </Stack>
                          <MarqueeText variant="subtitle2" fontWeight={800} sx={{ mt: 0.3 }}>
                            {rec.song.title}
                          </MarqueeText>
                          <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                            <DifficultyPill difficulty={rec.song.difficulty} level={rec.song.level} />
                            <ChartTypeBadge chartType={rec.song.chartType} />
                            <Typography variant="caption" className="mono-num" color="text.secondary">
                              CC {rec.song.levelValue.toFixed(1)}
                            </Typography>
                          </Stack>
                        </Box>
                      </Stack>

                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        sx={{
                          mt: 1.5,
                          pt: 1.2,
                          borderTop: `1px solid ${theme.m3.outlineVariant}44`,
                        }}
                      >
                        <Typography variant="caption" className="mono-num" fontWeight={700}>
                          {rec.song.achievement.toFixed(4)}% →{' '}
                          <strong>
                            {rec.targetAchievement.toFixed(1)}% ({rec.targetRank})
                          </strong>
                        </Typography>
                        <Typography variant="caption" className="mono-num" color="text.secondary">
                          +{rec.deltaAchievement.toFixed(2)}% ({rec.targetRating} RT)
                        </Typography>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </Stack>
      ) : (
        /* B50 Song Grid */
        <Grid container spacing={2}>
        {visibleSongs.map((song, idx) => (
          <Grid key={song.id} size={{ xs: 12, sm: 6, lg: 4 }}>
            <Card
              role="button"
              tabIndex={0}
              onClick={() => onInspect({ kind: 'song', data: song })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: song });
              }}
              sx={{
                height: '100%',
                cursor: 'pointer',
                transition: 'transform 140ms ease, border-color 140ms ease',
                '&:hover': {
                  transform: 'translateY(-2px)',
                  borderColor: theme.palette.primary.main,
                },
              }}
            >
              <CardContent sx={{ p: 2 }}>
                <Stack direction="row" spacing={1.5} alignItems="flex-start">
                  <SongArtThumb
                    title={song.title}
                    difficulty={song.difficulty}
                    jacketUrl={song.jacketUrl}
                    size={54}
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Typography
                        variant="caption"
                        className="mono-num"
                        fontWeight={800}
                        color="primary.main"
                      >
                        #{idx + 1} {song.isNew ? '• NEW' : '• OLD'}
                      </Typography>
                      <Chip
                        size="small"
                        label={`${song.rating} RT`}
                        className="mono-num"
                        sx={{
                          height: 22,
                          fontWeight: 800,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                        }}
                      />
                    </Stack>

                    <MarqueeText variant="subtitle2" fontWeight={800} sx={{ mt: 0.3 }}>
                      {song.title}
                    </MarqueeText>

                    <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.6 }}>
                      <DifficultyPill difficulty={song.difficulty} level={song.level} />
                      <ChartTypeBadge chartType={song.chartType} />
                      <Typography variant="caption" className="mono-num" color="text.secondary">
                        CC {song.levelValue.toFixed(1)}
                      </Typography>
                      {song.bpm && (
                        <Typography variant="caption" className="mono-num" color="text.secondary">
                          • {song.bpm} BPM
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                </Stack>

                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{
                    mt: 1.6,
                    pt: 1.3,
                    borderTop: `1px solid ${theme.m3.outlineVariant}44`,
                  }}
                >
                  <Typography variant="subtitle1" className="mono-num" fontWeight={800}>
                    {song.achievement.toFixed(4)}%
                  </Typography>
                  <ScoreBadges
                    rank={song.rank}
                    fc={song.fc}
                    fs={song.fs}
                    dxStars={song.dxStars}
                  />
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
        </Grid>
      )}

      {progressHistory && onClearProgressHistory && (
        <ProgressHistoryCard
          history={progressHistory}
          isLive={profile.source === 'live'}
          onClearHistory={onClearProgressHistory}
        />
      )}

      <B50ImageDialog
        open={b50ImageOpen}
        onClose={() => setB50ImageOpen(false)}
        profile={profile}
        rating={rating}
      />
    </Stack>
  );
}
