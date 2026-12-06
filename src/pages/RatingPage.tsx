import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  Stack,
  Tab,
  Tabs,
  Typography,
  useTheme,
} from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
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
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { getNextRatingTarget } from '../utils/rating';
import { saveBlobFile } from '../native/nativeHttp';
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
  const [tab, setTab] = useState<'new' | 'old' | 'all'>('new');
  const [b50ImageOpen, setB50ImageOpen] = useState(false);

  const visibleSongs = useMemo(() => {
    if (tab === 'new') return rating.newSongs;
    if (tab === 'old') return rating.oldSongs;
    return [...rating.newSongs, ...rating.oldSongs].sort((a, b) => b.rating - a.rating);
  }, [tab, rating]);

  // Compute top 3 realistic rating-up targets across user's library + SEGA rating candidates
  const recommendations = useMemo(() => {
    const candidates: Array<{
      song: SongScore;
      targetRank: string;
      targetAchievement: number;
      gainOverFloor: number;
    }> = [];

    const pool = [
      ...allSongs,
      ...(rating.newCandidates || []),
      ...(rating.oldCandidates || []),
    ];
    const seen = new Set<string>();

    for (const song of pool) {
      const key = `${song.title}:${song.difficulty}:${song.chartType}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (song.achievement >= 100.5 || song.levelValue < 12.5) continue;
      const floor = song.isNew ? rating.newFloor : rating.oldFloor;
      const next = getNextRatingTarget(song.levelValue, song.achievement, floor);
      if (next && next.gainOverFloor > 0 && next.targetAchievement - song.achievement <= 1.5) {
        candidates.push({
          song,
          targetRank: next.targetRank,
          targetAchievement: next.targetAchievement,
          gainOverFloor: next.gainOverFloor,
        });
      }
    }

    return candidates
      .sort((a, b) => b.gainOverFloor - a.gainOverFloor)
      .slice(0, 3);
  }, [allSongs, rating.newFloor, rating.oldFloor, rating.newCandidates, rating.oldCandidates]);

  const handleExportJson = async () => {
    const blob = new Blob([JSON.stringify(rating, null, 2)], { type: 'application/json' });
    await saveBlobFile(blob, `maiterial-b50-${rating.totalRating}.json`);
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
              <Typography variant="body2" color="text.secondary">
                Best 15 (New Version) + Best 35 (Old Versions) rating breakdown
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
                onClick={handleExportJson}
              >
                Export B50 JSON
              </Button>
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

      {/* Recommended Rating-Up Targets */}
      {recommendations.length > 0 && (
        <Card
          sx={{
            bgcolor: theme.m3.primaryContainer,
            color: theme.m3.onPrimaryContainer,
            border: 'none',
          }}
        >
          <CardContent sx={{ p: 2.5 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.8 }}>
              <AutoAwesomeRoundedIcon fontSize="small" />
              <Typography variant="subtitle1" fontWeight={800}>
                Rating-Up Recommendations
              </Typography>
            </Stack>
            <Grid container spacing={1.5}>
              {recommendations.map((rec) => (
                <Grid key={rec.song.id} size={{ xs: 12, md: 4 }}>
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
                      <Typography variant="subtitle2" fontWeight={700} noWrap>
                        {rec.song.title}
                      </Typography>
                      <Chip
                        size="small"
                        label={`+${rec.gainOverFloor} RT`}
                        className="mono-num"
                        sx={{
                          fontWeight: 800,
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
        </Tabs>
      </Box>

      {/* B50 Song Grid */}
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

                    <Typography variant="subtitle2" fontWeight={800} noWrap sx={{ mt: 0.3 }}>
                      {song.title}
                    </Typography>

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
