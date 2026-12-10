import { useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid2 as Grid,
  IconButton,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import CalculateRoundedIcon from '@mui/icons-material/CalculateRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import type { RatingBreakdown, SongScore } from '../types/maimai';
import { computeSingleSongRating, getRankFromAchievement } from '../utils/rating';
import {
  simulateWhatIfPlays,
  songChartKey,
  type SimulatedPlayInput,
} from '../utils/ratingTools';
import { RatingPlate } from './RatingBadge';

const RANK_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'S 97%', value: 97.0 },
  { label: 'S+ 98%', value: 98.0 },
  { label: 'SS 99%', value: 99.0 },
  { label: 'SS+ 99.5%', value: 99.5 },
  { label: 'SSS 100%', value: 100.0 },
  { label: 'SSS+ 100.5%', value: 100.5 },
];

interface RatingSimulatorCardProps {
  rating: RatingBreakdown;
  allSongs: SongScore[];
}

export function RatingSimulatorCard({ rating, allSongs }: RatingSimulatorCardProps) {
  const theme = useTheme();

  const selectableSongs = useMemo(() => {
    const map = new Map<string, SongScore>();
    const combined = [
      ...rating.newSongs,
      ...rating.oldSongs,
      ...(rating.newCandidates || []),
      ...(rating.oldCandidates || []),
      ...allSongs,
    ];
    for (const song of combined) {
      if (!song || !song.title || song.chartType === 'UTAGE') continue;
      const key = songChartKey(song);
      const existing = map.get(key);
      if (!existing || song.achievement > existing.achievement) {
        map.set(key, song);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.levelValue - a.levelValue || a.title.localeCompare(b.title)
    );
  }, [rating, allSongs]);

  const [selectedSong, setSelectedSong] = useState<SongScore | null>(null);
  const [bucket, setBucket] = useState<'new' | 'old'>('new');
  const [levelConstant, setLevelConstant] = useState<number>(13.8);
  const [achievement, setAchievement] = useState<number>(100.5);
  const [isAp, setIsAp] = useState<boolean>(false);
  const [queuedPlays, setQueuedPlays] = useState<SimulatedPlayInput[]>([]);

  const activeDraftPlay: SimulatedPlayInput = useMemo(
    () => ({
      id: 'draft',
      label: selectedSong
        ? `${selectedSong.title} (${selectedSong.difficulty} ${selectedSong.levelValue.toFixed(1)})`
        : `Custom Chart (CC ${levelConstant.toFixed(1)})`,
      chartKey: selectedSong ? songChartKey(selectedSong) : undefined,
      bucket,
      levelConstant,
      achievement,
      isAp,
    }),
    [selectedSong, bucket, levelConstant, achievement, isAp]
  );

  const singlePreviewRt = computeSingleSongRating(levelConstant, achievement, isAp);
  const singlePreviewRank = getRankFromAchievement(achievement);

  const combinedSim = useMemo(
    () => simulateWhatIfPlays(rating, [...queuedPlays, activeDraftPlay]),
    [rating, queuedPlays, activeDraftPlay]
  );

  const draftOnlySim = useMemo(
    () => simulateWhatIfPlays(rating, [activeDraftPlay]),
    [rating, activeDraftPlay]
  );

  const handleSelectSong = (song: SongScore | null) => {
    setSelectedSong(song);
    if (!song) return;
    setLevelConstant(Number(song.levelValue.toFixed(1)));
    setBucket(song.isNew ? 'new' : 'old');
    const suggested = Math.min(100.5, Math.max(97.0, Number((song.achievement + 0.5).toFixed(2))));
    setAchievement(song.achievement >= 100.5 ? 100.5 : suggested);
    setIsAp(song.fc === 'AP' || song.fc === 'AP+');
  };

  const handleQueueCurrent = () => {
    const id = `q-${Date.now()}-${queuedPlays.length}`;
    setQueuedPlays((prev) => [...prev, { ...activeDraftPlay, id }]);
  };

  return (
    <Stack spacing={2.2}>
      <Grid container spacing={2}>
        {/* Left: Controls */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <CalculateRoundedIcon color="primary" />
                <Typography variant="h6" fontWeight={800}>
                  What-If Rating Simulator
                </Typography>
              </Stack>

              <Stack spacing={2}>
                <Autocomplete
                  size="small"
                  options={selectableSongs}
                  value={selectedSong}
                  onChange={(_, val) => handleSelectSong(val)}
                  getOptionLabel={(opt) =>
                    `${opt.title} [${opt.difficulty} ${opt.levelValue.toFixed(1)} • ${opt.chartType}]`
                  }
                  isOptionEqualToValue={(a, b) => songChartKey(a) === songChartKey(b)}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Pick a song from your library (optional)"
                      placeholder="Search song title or leave blank for custom chart constant..."
                    />
                  )}
                />

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.6 }}>
                      Rating Pool
                    </Typography>
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      fullWidth
                      value={bucket}
                      onChange={(_, val: 'new' | 'old' | null) => {
                        if (val) setBucket(val);
                      }}
                    >
                      <ToggleButton value="new" sx={{ fontWeight: 700, textTransform: 'none' }}>
                        New B15 (Floor {rating.newFloor})
                      </ToggleButton>
                      <ToggleButton value="old" sx={{ fontWeight: 700, textTransform: 'none' }}>
                        Old B35 (Floor {rating.oldFloor})
                      </ToggleButton>
                    </ToggleButtonGroup>
                  </Box>

                  <TextField
                    size="small"
                    type="number"
                    label="Chart Constant"
                    value={levelConstant}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) {
                        setLevelConstant(Math.max(1.0, Math.min(15.5, v)));
                      }
                    }}
                    slotProps={{ htmlInput: { min: 1.0, max: 15.5, step: 0.1 } }}
                    sx={{ width: { xs: '100%', sm: 145 } }}
                  />
                </Stack>

                <Box>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" fontWeight={700} color="text.secondary">
                      Target Achievement
                    </Typography>
                    <Typography variant="subtitle2" className="mono-num" fontWeight={800} color="primary.main">
                      {achievement.toFixed(4)}% ({singlePreviewRank}) → {singlePreviewRt} RT
                    </Typography>
                  </Stack>
                  <Slider
                    value={Math.min(101, Math.max(94, achievement))}
                    min={94}
                    max={101}
                    step={0.05}
                    onChange={(_, v) => setAchievement(Number((v as number).toFixed(2)))}
                    sx={{ mt: 0.6 }}
                  />
                  <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                    {RANK_PRESETS.map((p) => (
                      <Chip
                        key={p.label}
                        label={p.label}
                        size="small"
                        clickable
                        onClick={() => setAchievement(p.value)}
                        color={Math.abs(achievement - p.value) < 0.001 ? 'primary' : 'default'}
                        variant={Math.abs(achievement - p.value) < 0.001 ? 'filled' : 'outlined'}
                        sx={{ fontWeight: 700 }}
                      />
                    ))}
                    <Chip
                      label={isAp ? 'AP / AP+ (+1 RT) ✓' : 'AP / AP+ (+1 RT)'}
                      size="small"
                      clickable
                      onClick={() => setIsAp((v) => !v)}
                      variant={isAp ? 'filled' : 'outlined'}
                      sx={{
                        fontWeight: 800,
                        ...(isAp
                          ? {
                              background: 'linear-gradient(135deg, #f59e0b, #f43f5e)',
                              color: '#fff',
                              borderColor: 'transparent',
                            }
                          : {}),
                      }}
                    />
                  </Stack>
                </Box>

                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <TextField
                    size="small"
                    type="number"
                    label="Exact %"
                    value={achievement}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) {
                        setAchievement(Math.max(0, Math.min(101.0, v)));
                      }
                    }}
                    slotProps={{ htmlInput: { min: 0, max: 101, step: 0.01 } }}
                    sx={{ width: 130 }}
                  />
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<AddRoundedIcon />}
                    onClick={handleQueueCurrent}
                  >
                    Add to Scenario Queue
                  </Button>
                  {queuedPlays.length > 0 && (
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<RestartAltRoundedIcon />}
                      onClick={() => setQueuedPlays([])}
                    >
                      Clear Queue ({queuedPlays.length})
                    </Button>
                  )}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Right: Live Result Summary */}
        <Grid size={{ xs: 12, lg: 5 }}>
          <Card
            sx={{
              height: '100%',
              bgcolor: theme.m3.surfaceContainerHigh,
            }}
          >
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1.5 }}>
                Projected B50 Outcome
              </Typography>

              <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                <RatingPlate rating={combinedSim.simulatedTotal} size="medium" />
                <Chip
                  label={
                    combinedSim.deltaTotal > 0
                      ? `+${combinedSim.deltaTotal} RT`
                      : 'No B50 change'
                  }
                  className="mono-num"
                  sx={{
                    fontWeight: 800,
                    bgcolor:
                      combinedSim.deltaTotal > 0
                        ? 'rgba(22, 163, 74, 0.16)'
                        : theme.m3.surfaceContainerHighest,
                    color: combinedSim.deltaTotal > 0 ? 'success.main' : 'text.secondary',
                  }}
                />
              </Stack>

              <Stack spacing={1}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Current B50 Total
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={700}>
                    {combinedSim.currentTotal.toLocaleString()} RT
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    This Draft Alone
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={700} color="primary.main">
                    {singlePreviewRt} RT ({draftOnlySim.deltaTotal > 0 ? `+${draftOnlySim.deltaTotal} RT` : '+0 RT'})
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Projected New B15 Floor
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={700}>
                    {combinedSim.newFloor} RT
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Projected Old B35 Floor
                  </Typography>
                  <Typography variant="body2" className="mono-num" fontWeight={700}>
                    {combinedSim.oldFloor} RT
                  </Typography>
                </Stack>
              </Stack>

              {queuedPlays.length > 0 && (
                <>
                  <Divider sx={{ my: 1.8 }} />
                  <Typography variant="caption" fontWeight={800} color="text.secondary">
                    QUEUED SCENARIO PLAYS ({queuedPlays.length})
                  </Typography>
                  <Stack spacing={0.8} sx={{ mt: 1 }}>
                    {queuedPlays.map((p) => {
                      const rt = computeSingleSongRating(p.levelConstant, p.achievement, p.isAp);
                      return (
                        <Stack
                          key={p.id}
                          direction="row"
                          alignItems="center"
                          justifyContent="space-between"
                          spacing={1}
                          sx={{
                            px: 1.2,
                            py: 0.7,
                            borderRadius: 2.5,
                            bgcolor: theme.m3.surfaceContainerLowest,
                          }}
                        >
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="caption" fontWeight={700} noWrap sx={{ display: 'block' }}>
                              {p.label}
                            </Typography>
                            <Typography variant="caption" className="mono-num" color="text.secondary">
                              {p.bucket === 'new' ? 'B15' : 'B35'} • {p.achievement.toFixed(2)}%{p.isAp ? ' • AP' : ''} • {rt} RT
                            </Typography>
                          </Box>
                          <IconButton
                            size="small"
                            aria-label="Remove queued play"
                            onClick={() => setQueuedPlays((prev) => prev.filter((item) => item.id !== p.id))}
                          >
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      );
                    })}
                  </Stack>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}
