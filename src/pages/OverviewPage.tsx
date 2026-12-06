import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import SportsEsportsRoundedIcon from '@mui/icons-material/SportsEsportsRounded';
import MilitaryTechRoundedIcon from '@mui/icons-material/MilitaryTechRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import type { PlayerProfile, PlayRecord, RatingBreakdown, SongScore } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  RatingPlate,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import type { NavSection } from '../components/AppShell';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { getTitleRarityColors } from '../utils/rating';
import { getLatestRatingDelta, type PlayerProgressData } from '../utils/progressHistory';

interface OverviewPageProps {
  profile: PlayerProfile;
  rating: RatingBreakdown;
  records: PlayRecord[];
  progressHistory?: PlayerProgressData;
  onNavigate: (section: NavSection) => void;
  onInspect: (item: InspectableItem) => void;
  onOpenConnect: () => void;
}

export function OverviewPage({
  profile,
  rating,
  records,
  progressHistory,
  onNavigate,
  onInspect,
  onOpenConnect,
}: OverviewPageProps) {
  const theme = useTheme();
  const titleStyle = getTitleRarityColors(profile.titleRarity);
  const progressStats = progressHistory ? getLatestRatingDelta(progressHistory) : null;
  const topNew = rating.newSongs.slice(0, 3);
  const recentPlays = records.slice(0, 8);

  const clearMetrics = [
    { label: 'SSS+', value: profile.clearSummary.sssPlus, max: Math.max(profile.clearSummary.s, profile.clearSummary.sssPlus, 1), color: '#ec4899' },
    { label: 'SSS', value: profile.clearSummary.sss, max: Math.max(profile.clearSummary.s, profile.clearSummary.sss, 1), color: '#f59e0b' },
    { label: 'AP / AP+', value: profile.clearSummary.ap + profile.clearSummary.apPlus, max: Math.max(profile.clearSummary.fc + profile.clearSummary.fcPlus, profile.clearSummary.ap + profile.clearSummary.apPlus, 1), color: '#f97316' },
    { label: 'FC / FC+', value: profile.clearSummary.fc + profile.clearSummary.fcPlus, max: Math.max(profile.clearSummary.s, profile.clearSummary.fc + profile.clearSummary.fcPlus, 1), color: '#16a34a' },
    { label: 'FDX / FDX+', value: profile.clearSummary.fdx + profile.clearSummary.fdxPlus, max: Math.max(profile.clearSummary.fs + profile.clearSummary.fsPlus, profile.clearSummary.fdx + profile.clearSummary.fdxPlus, 1), color: '#0284c7' },
  ];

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

                  <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="h4" fontWeight={800}>
                      {profile.name}
                    </Typography>
                    <Chip
                      size="small"
                      label={profile.source === 'live' ? 'Synced Live' : 'Demo Profile'}
                      sx={{
                        bgcolor:
                          profile.source === 'live'
                            ? 'rgba(22, 163, 74, 0.18)'
                            : theme.m3.secondaryContainer,
                        color:
                          profile.source === 'live'
                            ? 'success.main'
                            : theme.m3.onSecondaryContainer,
                        fontWeight: 700,
                      }}
                    />
                  </Stack>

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
                      label={`Class ${profile.classRank}`}
                      sx={{ bgcolor: theme.m3.surfaceContainerLowest }}
                    />
                    <Chip
                      size="small"
                      icon={<StarRoundedIcon fontSize="small" sx={{ color: '#f59e0b !important' }} />}
                      label={`${profile.starCount.toLocaleString()} Stars`}
                      className="mono-num"
                      sx={{ bgcolor: theme.m3.surfaceContainerLowest }}
                    />
                    <Chip
                      size="small"
                      icon={<SportsEsportsRoundedIcon fontSize="small" />}
                      label={`${profile.playCount.toLocaleString()} Plays`}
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
                <Stack direction="row" spacing={1.2} flexWrap="wrap" useFlexGap>
                  <Button
                    variant="contained"
                    endIcon={<ArrowForwardRoundedIcon />}
                    onClick={() => onNavigate('rating')}
                  >
                    Open B50 Analyzer
                  </Button>
                  {profile.source === 'demo' && (
                    <Button
                      variant="outlined"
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

      {/* 4 M3 KPI Cards */}
      <Grid container spacing={2}>
        {[
          {
            label: 'Best 15 (New) Avg',
            value: `${rating.newAvg}`,
            sub: `Floor: ${rating.newFloor} RT • Total ${rating.newTotal.toLocaleString()}`,
            accent: theme.palette.primary.main,
          },
          {
            label: 'Best 35 (Old) Avg',
            value: `${rating.oldAvg}`,
            sub: `Floor: ${rating.oldFloor} RT • Total ${rating.oldTotal.toLocaleString()}`,
            accent: theme.m3.tertiary,
          },
          {
            label: 'SSS+ & ALL PERFECT',
            value: `${profile.clearSummary.sssPlus}`,
            sub: `${profile.clearSummary.ap + profile.clearSummary.apPlus} AP clears recorded`,
            accent: '#ec4899',
          },
          {
            label: 'Current / All-Version Plays',
            value: `${profile.currentVersionPlays.toLocaleString()}`,
            sub: `All versions: ${profile.playCount.toLocaleString()} total plays`,
            accent: '#16a34a',
          },
        ].map((kpi) => (
          <Grid key={kpi.label} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2.5 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {kpi.label.toUpperCase()}
                </Typography>
                <Typography
                  variant="h4"
                  className="mono-num"
                  fontWeight={800}
                  sx={{ mt: 0.6, mb: 0.5, color: kpi.accent }}
                >
                  {kpi.value}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {kpi.sub}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Two-Column Content: Recent Plays + Clear Distribution & Top B15 */}
      <Grid container spacing={3}>
        {/* Recent Plays */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 2.8 } }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h6" fontWeight={800}>
                    Recent Playlog
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Tap any play for Note Judgements, Fast/Late balance & Rating Simulator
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
                      difficulty={rec.difficulty}
                      jacketUrl={rec.jacketUrl}
                      size={48}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 0.3 }}>
                        <Typography variant="subtitle2" fontWeight={700} noWrap>
                          {rec.title}
                        </Typography>
                        {rec.isNewRecord && (
                          <Chip
                            label="NEW"
                            size="small"
                            sx={{
                              height: 18,
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              bgcolor: '#ef4444',
                              color: '#fff',
                              '& .MuiChip-label': { px: 0.7 },
                            }}
                          />
                        )}
                      </Stack>
                      <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
                        <DifficultyPill difficulty={rec.difficulty} level={rec.level} />
                        <ChartTypeBadge chartType={rec.chartType} />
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
                <Typography variant="h6" fontWeight={800} sx={{ mb: 0.4 }}>
                  Clear & Medal Milestones
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                  Aggregated across all difficulties on your NET profile
                </Typography>

                <Stack spacing={1.8}>
                  {clearMetrics.map((m) => (
                    <Box key={m.label}>
                      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                        <Typography variant="body2" fontWeight={700}>
                          {m.label}
                        </Typography>
                        <Typography variant="body2" className="mono-num" fontWeight={700}>
                          {m.value.toLocaleString()}
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={Math.min(100, (m.value / m.max) * 100)}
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
                  ))}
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
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="subtitle2" fontWeight={700} noWrap>
                            {song.title}
                          </Typography>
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
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}
