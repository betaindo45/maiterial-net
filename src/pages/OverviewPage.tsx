import { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import MilitaryTechRoundedIcon from '@mui/icons-material/MilitaryTechRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import NewspaperRoundedIcon from '@mui/icons-material/NewspaperRounded';
import type {
  Difficulty,
  DifficultyIndex,
  NewsArticleItem,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  ServerId,
  SongScore,
} from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  RatingPlate,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import type { NavSection } from '../components/AppShell';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { MarqueeText } from '../components/MarqueeText';
import { DIFFICULTY_META, getTitleRarityColors } from '../utils/rating';
import { getLatestRatingDelta, type PlayerProgressData } from '../utils/progressHistory';
import { maimaiApi } from '../services/api';

const MILESTONE_DIFFS: Array<{ id: 'All' | Difficulty; label: string; diffIndex?: DifficultyIndex }> = [
  { id: 'All', label: 'All' },
  { id: 'Basic', label: 'BAS', diffIndex: 0 },
  { id: 'Advanced', label: 'ADV', diffIndex: 1 },
  { id: 'Expert', label: 'EXP', diffIndex: 2 },
  { id: 'Master', label: 'MAS', diffIndex: 3 },
  { id: 'Re:MASTER', label: 'Re:M', diffIndex: 4 },
];

interface OverviewPageProps {
  profile: PlayerProfile;
  rating: RatingBreakdown;
  records: PlayRecord[];
  allSongs?: SongScore[];
  progressHistory?: PlayerProgressData;
  activeServerId?: ServerId;
  onNavigate: (section: NavSection) => void;
  onInspect: (item: InspectableItem) => void;
  onOpenConnect: () => void;
  onOpenFullSync?: () => void;
  fullSyncActive?: boolean;
  onSessionExpired?: () => void;
}

export function OverviewPage({
  profile,
  rating,
  records,
  allSongs = [],
  progressHistory,
  activeServerId = 'intl',
  onNavigate,
  onInspect,
  onOpenConnect,
  onOpenFullSync,
  fullSyncActive = false,
  onSessionExpired,
}: OverviewPageProps) {
  const theme = useTheme();
  const titleStyle = getTitleRarityColors(profile.titleRarity);
  const progressStats = progressHistory ? getLatestRatingDelta(progressHistory) : null;
  const topNew = rating.newSongs.slice(0, 3);
  const recentPlays = records.slice(0, 8);

  const [milestoneDiff, setMilestoneDiff] = useState<'All' | Difficulty>('All');
  const [diffSongsCache, setDiffSongsCache] = useState<Partial<Record<Difficulty, SongScore[]>>>({});
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [latestNews, setLatestNews] = useState<NewsArticleItem[]>([]);
  const [loadingNews, setLoadingNews] = useState(false);

  const newsRegion = activeServerId === 'jp' ? 'jp' : 'intl';

  useEffect(() => {
    let cancelled = false;
    setLoadingNews(true);
    maimaiApi
      .getNews(newsRegion)
      .then((res) => {
        if (!cancelled) setLatestNews((res.items || []).slice(0, 3));
      })
      .catch(() => {
        if (!cancelled) setLatestNews([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingNews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [newsRegion]);

  useEffect(() => {
    setDiffSongsCache({});
  }, [profile.name, profile.source]);

  useEffect(() => {
    if (milestoneDiff === 'All') return;
    // Reuse already-loaded songs library if present
    const fromAll = allSongs.filter((s) => s.difficulty === milestoneDiff);
    if (fromAll.length > 0 || diffSongsCache[milestoneDiff]) return;

    const meta = MILESTONE_DIFFS.find((d) => d.id === milestoneDiff);
    if (meta?.diffIndex === undefined) return;
    let cancelled = false;
    setLoadingDiff(true);
    maimaiApi
      .getSongs(meta.diffIndex)
      .then((res) => {
        if (!cancelled) {
          setDiffSongsCache((prev) => ({ ...prev, [milestoneDiff]: res.songs || [] }));
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
          onSessionExpired?.();
          return;
        }
        if (!cancelled) {
          setDiffSongsCache((prev) => ({ ...prev, [milestoneDiff]: [] }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [milestoneDiff, allSongs, diffSongsCache, onSessionExpired]);

  const { clearMetrics, milestoneTotal } = useMemo(() => {
    const totals = profile.clearSummary.chartTotals;
    if (milestoneDiff === 'All') {
      const denom = Math.max(
        profile.clearSummary.totalCharts || 0,
        totals?.All || 0,
        profile.clearSummary.s || 0,
        1
      );
      return {
        milestoneTotal: denom,
        clearMetrics: [
          { label: 'SSS+', value: profile.clearSummary.sssPlus, max: denom, color: '#ec4899' },
          { label: 'SSS', value: profile.clearSummary.sss, max: denom, color: '#f59e0b' },
          {
            label: 'AP / AP+',
            value: profile.clearSummary.ap + profile.clearSummary.apPlus,
            max: denom,
            color: '#f97316',
          },
          {
            label: 'FC / FC+',
            value: profile.clearSummary.fc + profile.clearSummary.fcPlus,
            max: denom,
            color: '#16a34a',
          },
          {
            label: 'FDX / FDX+',
            value: profile.clearSummary.fdx + profile.clearSummary.fdxPlus,
            max: denom,
            color: '#0284c7',
          },
        ],
      };
    }

    const fromAll = allSongs.filter((s) => s.difficulty === milestoneDiff);
    const list = fromAll.length > 0 ? fromAll : diffSongsCache[milestoneDiff] || [];
    const sssPlus = list.filter((s) => s.rank === 'SSS+' || s.achievement >= 100.5).length;
    const sss = list.filter((s) => s.rank === 'SSS+' || s.rank === 'SSS' || s.achievement >= 100.0).length;
    const apAll = list.filter((s) => s.fc === 'AP' || s.fc === 'AP+').length;
    const fcAll = list.filter((s) => Boolean(s.fc)).length;
    const fdxAll = list.filter((s) => s.fs === 'FDX' || s.fs === 'FDX+').length;
    const denom = Math.max(totals?.[milestoneDiff] || 0, list.length, 1);

    return {
      milestoneTotal: denom,
      clearMetrics: [
        { label: 'SSS+', value: sssPlus, max: denom, color: '#ec4899' },
        { label: 'SSS+', value: sss, max: denom, color: '#f59e0b' },
        { label: 'AP / AP+', value: apAll, max: denom, color: '#f97316' },
        { label: 'FC / FC+', value: fcAll, max: denom, color: '#16a34a' },
        { label: 'FDX / FDX+', value: fdxAll, max: denom, color: '#0284c7' },
      ].map((m, idx) => (idx === 1 ? { ...m, label: 'SSS (100%+)' } : m)),
    };
  }, [milestoneDiff, profile.clearSummary, allSongs, diffSongsCache]);

  return (
    <Stack spacing={3}>
      {/* Hero Player Card */}
      <Card
        sx={{
          overflow: 'hidden',
          position: 'relative',
          bgcolor: theme.m3.surfaceContainerHigh,
          border: `1px solid ${theme.m3.outlineVariant}66`,
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              theme.palette.mode === 'dark'
                ? `radial-gradient(circle at 88% 18%, ${theme.palette.primary.main}28, transparent 52%), radial-gradient(circle at 12% 85%, ${theme.m3.tertiary}22, transparent 48%)`
                : `radial-gradient(circle at 88% 18%, ${theme.m3.primaryContainer}aa, transparent 52%), radial-gradient(circle at 12% 85%, ${theme.m3.tertiaryContainer}88, transparent 48%)`,
            pointerEvents: 'none',
          }}
        />
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 }, position: 'relative' }}>
          <Grid container spacing={3} alignItems="center">
            <Grid size={{ xs: 12, md: 7 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ xs: 'flex-start', sm: 'center' }}>
                <Avatar
                  src={profile.iconUrl}
                  alt={profile.name}
                  sx={{
                    width: 82,
                    height: 82,
                    borderRadius: 6,
                    fontSize: '1.9rem',
                    fontWeight: 800,
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                    border: `3px solid ${theme.palette.primary.main}`,
                  }}
                >
                  {profile.name.slice(0, 2)}
                </Avatar>

                <Box sx={{ minWidth: 0 }}>
                  <Box
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 1.4,
                      py: 0.35,
                      mb: 0.9,
                      borderRadius: 999,
                      background: titleStyle.bg,
                      border: `1px solid ${titleStyle.border}`,
                    }}
                  >
                    <Typography variant="caption" fontWeight={700} letterSpacing="0.02em">
                      {profile.title}
                    </Typography>
                  </Box>

                  <Typography variant="h4" fontWeight={800}>
                    {profile.name}
                  </Typography>

                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.2 }}>
                    <Chip
                      size="small"
                      icon={<MilitaryTechRoundedIcon fontSize="small" />}
                      label={profile.courseRank}
                      sx={{ bgcolor: theme.m3.surfaceContainerLowest }}
                    />
                    <Chip
                      size="small"
                      icon={<BoltRoundedIcon fontSize="small" />}
                      label={
                        profile.classRank === 'LEGEND' || profile.classRank === 'N/A' || /^Class\s/i.test(profile.classRank)
                          ? profile.classRank
                          : `Class ${profile.classRank}`
                      }
                      sx={{ bgcolor: theme.m3.surfaceContainerLowest }}
                    />
                    <Chip
                      size="small"
                      icon={<StarRoundedIcon fontSize="small" sx={{ color: '#f59e0b !important' }} />}
                      label={`${profile.starCount.toLocaleString()} Stars`}
                      className="mono-num"
                      sx={{ bgcolor: theme.m3.surfaceContainerLowest }}
                    />
                  </Stack>
                </Box>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, md: 5 }}>
              <Stack
                alignItems={{ xs: 'flex-start', md: 'flex-end' }}
                spacing={1.5}
              >
                <RatingPlate rating={profile.rating} size="large" />
                {progressStats && progressStats.snapshotCount >= 2 && (
                  <Chip
                    size="small"
                    icon={<TrendingUpRoundedIcon fontSize="small" />}
                    onClick={() => onNavigate('rating')}
                    label={
                      progressStats.delta !== 0
                        ? `${progressStats.delta > 0 ? '+' : ''}${progressStats.delta} RT last sync • ${progressStats.sinceFirst >= 0 ? '+' : ''}${progressStats.sinceFirst} total`
                        : `${progressStats.sinceFirst >= 0 ? '+' : ''}${progressStats.sinceFirst} RT across ${progressStats.snapshotCount} syncs`
                    }
                    className="mono-num"
                    sx={{
                      fontWeight: 800,
                      cursor: 'pointer',
                      bgcolor:
                        progressStats.sinceFirst >= 0
                          ? 'rgba(22, 163, 74, 0.16)'
                          : theme.m3.secondaryContainer,
                      color:
                        progressStats.sinceFirst >= 0
                          ? 'success.main'
                          : theme.m3.onSecondaryContainer,
                    }}
                  />
                )}
                <Typography variant="body2" color="text.secondary">
                  B15{' '}
                  <strong className="mono-num">{rating.newTotal.toLocaleString()}</strong> + B35{' '}
                  <strong className="mono-num">{rating.oldTotal.toLocaleString()}</strong>
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {onOpenFullSync && (
                    <Button
                      variant={fullSyncActive ? 'contained' : 'outlined'}
                      size="small"
                      startIcon={
                        <SyncRoundedIcon
                          sx={{
                            animation: fullSyncActive ? 'spin 1s linear infinite' : 'none',
                            '@keyframes spin': {
                              from: { transform: 'rotate(0deg)' },
                              to: { transform: 'rotate(360deg)' },
                            },
                          }}
                        />
                      }
                      onClick={onOpenFullSync}
                    >
                      {fullSyncActive ? 'Syncing Account…' : 'Full Account Sync'}
                    </Button>
                  )}
                  {profile.source === 'demo' && (
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<LinkRoundedIcon />}
                      onClick={onOpenConnect}
                    >
                      Connect SEGA ID
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Compact Unified Stat Summary Card (replaces 4 tall stacked KPI cards) */}
      <Card>
        <CardContent sx={{ p: { xs: 1.8, sm: 2.4 } }}>
          <Grid container spacing={{ xs: 1.5, sm: 2 }}>
            {[
              {
                label: 'B15 New Avg',
                value: `${rating.newAvg}`,
                sub: `Floor ${rating.newFloor} • ${rating.newTotal.toLocaleString()} RT`,
                accent: theme.palette.primary.main,
              },
              {
                label: 'B35 Old Avg',
                value: `${rating.oldAvg}`,
                sub: `Floor ${rating.oldFloor} • ${rating.oldTotal.toLocaleString()} RT`,
                accent: theme.m3.tertiary,
              },
              {
                label: 'Current Ver. Plays',
                value: `${profile.currentVersionPlays.toLocaleString()}`,
                sub: 'Active version credits',
                accent: '#16a34a',
              },
              {
                label: 'All-Time Plays',
                value: `${profile.playCount.toLocaleString()}`,
                sub: 'Total recorded plays',
                accent: theme.palette.text.primary,
              },
            ].map((kpi) => (
              <Grid key={kpi.label} size={{ xs: 6, lg: 3 }}>
                <Box
                  sx={{
                    p: { xs: 1.25, sm: 1.5 },
                    borderRadius: 3.5,
                    bgcolor: theme.m3.surfaceContainerLowest,
                    border: `1px solid ${theme.m3.outlineVariant}44`,
                    height: '100%',
                  }}
                >
                  <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" noWrap>
                    {kpi.label.toUpperCase()}
                  </Typography>
                  <Typography
                    variant="h5"
                    className="mono-num"
                    fontWeight={800}
                    sx={{ mt: 0.35, mb: 0.25, color: kpi.accent }}
                  >
                    {kpi.value}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" noWrap>
                    {kpi.sub}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

      {/* Two-Column Content: Recent Plays + Clear Distribution & Top B15 */}
      <Grid container spacing={3}>
        {/* Recent Plays */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 2.8 } }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h6" fontWeight={800}>
                    Recent Plays
                  </Typography>
                </Box>
                <Button
                  size="small"
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => onNavigate('records')}
                  sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                >
                  View All
                </Button>
              </Stack>

              <Stack spacing={1.2}>
                {recentPlays.map((rec) => (
                  <Box
                    key={rec.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onInspect({ kind: 'record', data: rec })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'record', data: rec });
                    }}
                    sx={{
                      p: 1.5,
                      borderRadius: 4,
                      bgcolor: theme.m3.surfaceContainerLowest,
                      border: `1px solid ${theme.m3.outlineVariant}55`,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.8,
                      cursor: 'pointer',
                      transition: 'transform 140ms ease, border-color 140ms ease',
                      '&:hover': {
                        transform: 'translateY(-1px)',
                        borderColor: theme.palette.primary.main,
                      },
                    }}
                  >
                    <SongArtThumb
                      title={rec.title}
                      difficulty={rec.chartType === 'UTAGE' ? 'Utage' : rec.difficulty}
                      jacketUrl={rec.jacketUrl}
                      size={48}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 0.3, minWidth: 0 }}>
                        <MarqueeText variant="subtitle2" fontWeight={700}>
                          {rec.title}
                        </MarqueeText>
                        {rec.isNewRecord && (
                          <Chip
                            label="NEW"
                            size="small"
                            sx={{
                              height: 18,
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              flexShrink: 0,
                              bgcolor: '#ef4444',
                              color: '#fff',
                              '& .MuiChip-label': { px: 0.7 },
                            }}
                          />
                        )}
                      </Stack>
                      <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
                        <DifficultyPill
                          difficulty={rec.chartType === 'UTAGE' ? 'Utage' : rec.difficulty}
                          level={rec.level !== '—' ? rec.level : undefined}
                        />
                        <ChartTypeBadge chartType={rec.chartType} utageType={rec.utageType} />
                        <Typography variant="caption" color="text.secondary">
                          {rec.playedAt}
                        </Typography>
                      </Stack>
                    </Box>

                    <Box textAlign="right" sx={{ flexShrink: 0 }}>
                      <Typography variant="subtitle1" className="mono-num" fontWeight={800}>
                        {rec.achievement.toFixed(4)}%
                      </Typography>
                      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 0.3 }}>
                        <ScoreBadges
                          rank={rec.rank}
                          fc={rec.fc}
                          fs={rec.fs}
                          dxStars={rec.dxStars}
                        />
                      </Stack>
                    </Box>
                  </Box>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Right Column: Clear Distribution + Top New B15 */}
        <Grid size={{ xs: 12, lg: 5 }}>
          <Stack spacing={3}>
            <Card>
              <CardContent sx={{ p: 2.8 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.4 }}>
                  <Typography variant="h6" fontWeight={800}>
                    Clear &amp; Medal Milestones
                  </Typography>
                  {loadingDiff && <CircularProgress size={16} />}
                </Stack>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.4 }}>
                  {milestoneDiff === 'All'
                    ? `${milestoneTotal.toLocaleString()} total charts`
                    : `${milestoneTotal.toLocaleString()} total charts`}
                </Typography>

                {/* Difficulty Filter Chips */}
                <Stack direction="row" spacing={0.6} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                  {MILESTONE_DIFFS.map((d) => {
                    const active = milestoneDiff === d.id;
                    const diffColor =
                      d.id === 'All' ? theme.palette.primary.main : DIFFICULTY_META[d.id].color;
                    return (
                      <Chip
                        key={d.id}
                        size="small"
                        label={d.label}
                        onClick={() => setMilestoneDiff(d.id)}
                        sx={{
                          height: 24,
                          fontSize: '0.7rem',
                          borderRadius: 999,
                          fontWeight: 800,
                          bgcolor: active ? diffColor : theme.m3.surfaceContainerHigh,
                          color: active ? '#fff' : theme.m3.onSurfaceVariant,
                          '&:hover': {
                            bgcolor: active ? diffColor : theme.m3.surfaceContainerHighest,
                          },
                        }}
                      />
                    );
                  })}
                </Stack>

                <Stack spacing={1.8}>
                  {clearMetrics.map((m) => {
                    const pct = Math.min(100, (m.value / Math.max(1, m.max)) * 100);
                    return (
                      <Box key={m.label}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                          <Typography variant="body2" fontWeight={700}>
                            {m.label}
                          </Typography>
                          <Typography variant="body2" className="mono-num" fontWeight={700}>
                            {m.value.toLocaleString()}{' '}
                            <Typography component="span" variant="caption" color="text.secondary" className="mono-num">
                              / {m.max.toLocaleString()} ({pct.toFixed(1)}%)
                            </Typography>
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={pct}
                          sx={{
                            height: 8,
                            borderRadius: 999,
                            bgcolor: theme.m3.surfaceContainerHighest,
                            '& .MuiLinearProgress-bar': {
                              bgcolor: m.color,
                              borderRadius: 999,
                            },
                          }}
                        />
                      </Box>
                    );
                  })}
                </Stack>
              </CardContent>
            </Card>

            <Card>
              <CardContent sx={{ p: 2.8 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.8 }}>
                  <Typography variant="h6" fontWeight={800}>
                    Top New B15 Charts
                  </Typography>
                  <Button size="small" onClick={() => onNavigate('rating')}>
                    Full B50
                  </Button>
                </Stack>

                <Stack spacing={1.2}>
                  {topNew.map((song: SongScore, idx: number) => (
                    <Box
                      key={song.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onInspect({ kind: 'song', data: song })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: song });
                      }}
                      sx={{
                        p: 1.4,
                        borderRadius: 4,
                        bgcolor: theme.m3.surfaceContainerLowest,
                        border: `1px solid ${theme.m3.outlineVariant}55`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        cursor: 'pointer',
                        '&:hover': { borderColor: theme.palette.primary.main },
                      }}
                    >
                      <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0 }}>
                        <Typography
                          variant="subtitle2"
                          className="mono-num"
                          fontWeight={800}
                          color="primary.main"
                          sx={{ width: 22, flexShrink: 0 }}
                        >
                          #{idx + 1}
                        </Typography>
                        <SongArtThumb
                          title={song.title}
                          difficulty={song.difficulty}
                          jacketUrl={song.jacketUrl}
                          size={42}
                        />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <MarqueeText variant="subtitle2" fontWeight={700}>
                            {song.title}
                          </MarqueeText>
                          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.3 }}>
                            <DifficultyPill difficulty={song.difficulty} level={song.level} />
                            <Typography variant="caption" className="mono-num" color="text.secondary">
                              {song.achievement.toFixed(4)}%
                            </Typography>
                          </Stack>
                        </Box>
                      </Stack>
                      <Chip
                        label={`${song.rating} RT`}
                        size="small"
                        className="mono-num"
                        sx={{
                          fontWeight: 800,
                          bgcolor: theme.m3.primaryContainer,
                          color: theme.m3.onPrimaryContainer,
                        }}
                      />
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>

            <Card>
              <CardContent sx={{ p: 2.8 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.6 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <NewspaperRoundedIcon fontSize="small" color="primary" />
                    <Typography variant="h6" fontWeight={800}>
                      Latest News
                    </Typography>
                    <Chip
                      label={newsRegion === 'jp' ? 'JP' : 'INTL'}
                      size="small"
                      sx={{ fontWeight: 700, height: 22 }}
                    />
                  </Stack>
                  <Button size="small" onClick={() => onNavigate('news')}>
                    View all
                  </Button>
                </Stack>

                {loadingNews && latestNews.length === 0 ? (
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 1.5 }}>
                    <CircularProgress size={18} />
                    <Typography variant="body2" color="text.secondary">
                      Loading official announcements...
                    </Typography>
                  </Stack>
                ) : latestNews.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Open the News page to check official International and Japan announcements.
                  </Typography>
                ) : (
                  <Stack spacing={1.2}>
                    {latestNews.map((item) => (
                      <Box
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onNavigate('news')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') onNavigate('news');
                        }}
                        sx={{
                          p: 1.2,
                          borderRadius: 3.5,
                          bgcolor: theme.m3.surfaceContainerLowest,
                          border: `1px solid ${theme.m3.outlineVariant}55`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.4,
                          cursor: 'pointer',
                          '&:hover': { borderColor: theme.palette.primary.main },
                        }}
                      >
                        {item.imageUrl && (
                          <Box
                            component="img"
                            src={item.imageUrl}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            sx={{
                              width: 60,
                              height: 44,
                              borderRadius: 2,
                              objectFit: 'cover',
                              flexShrink: 0,
                              bgcolor: theme.m3.surfaceContainerHigh,
                            }}
                          />
                        )}
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Typography variant="caption" className="mono-num" color="text.secondary">
                            {item.dateLabel}
                          </Typography>
                          <Typography variant="subtitle2" fontWeight={700} noWrap>
                            {item.title}
                          </Typography>
                        </Box>
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}
