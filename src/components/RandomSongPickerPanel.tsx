import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CasinoRoundedIcon from '@mui/icons-material/CasinoRounded';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import type { Difficulty, SongScore } from '../types/maimai';
import { ChartTypeBadge, DifficultyPill, ScoreBadges, SongArtThumb } from './RatingBadge';
import { MarqueeText } from './MarqueeText';
import type { InspectableItem } from './ScoreDetailSheet';
import {
  matchesLevelRange,
  TRADITIONAL_LEVELS,
  type LevelFilterMode,
} from '../utils/levelFilter';
import { useSongFolders } from '../utils/grindQueue';

type PracticeStatus = 'any' | 'under-sss' | 'under-sss+' | 'no-fc' | 'no-ap';

function pickRandomDistinct<T>(pool: T[], count: number, excludeSet?: Set<T>): T[] {
  if (pool.length === 0 || count <= 0) return [];
  const preferred = excludeSet ? pool.filter((item) => !excludeSet.has(item)) : pool;
  const source = preferred.length >= count ? [...preferred] : [...pool];

  for (let i = source.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [source[i], source[j]] = [source[j], source[i]];
  }
  return source.slice(0, Math.min(count, source.length));
}

interface RandomSongPickerPanelProps {
  songs: SongScore[];
  onInspect: (item: InspectableItem) => void;
}

export function RandomSongPickerPanel({ songs, onInspect }: RandomSongPickerPanelProps) {
  const theme = useTheme();
  const [levelMode, setLevelMode] = useState<LevelFilterMode>('level');
  const [minLevel, setMinLevel] = useState<string>('12');
  const [maxLevel, setMaxLevel] = useState<string>('14+');
  const [levelRange, setLevelRange] = useState<[number, number]>([12.0, 14.5]);
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const [chartType, setChartType] = useState<'ALL' | 'DX' | 'STD' | 'UTAGE'>('ALL');
  const [versionFilter, setVersionFilter] = useState<string>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PracticeStatus>('any');
  const [pickCount, setPickCount] = useState<1 | 3 | 4>(3);
  const [picked, setPicked] = useState<SongScore[]>([]);
  const [rollNumber, setRollNumber] = useState(0);
  const songFolders = useSongFolders();

  const versionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of songs) {
      if (s.version && s.version.trim()) set.add(s.version.trim());
    }
    return ['all', ...Array.from(set)];
  }, [songs]);

  const pool = useMemo(() => {
    const [minLv, maxLv] = levelRange;
    const rangeCriteria = {
      mode: levelMode,
      minLevel,
      maxLevel,
      minConstant: minLv,
      maxConstant: maxLv,
    };
    return songs.filter((s) => {
      if (!matchesLevelRange(s, rangeCriteria)) return false;
      if (difficulty !== 'All' && (s.chartType === 'UTAGE' || s.difficulty !== difficulty)) return false;
      if (chartType !== 'ALL' && s.chartType !== chartType) return false;
      if (folderFilter !== 'all' && !songFolders.isInFolder(folderFilter, s)) return false;
      if (versionFilter !== 'all' && (s.version || '').trim() !== versionFilter) return false;
      if (statusFilter === 'under-sss' && s.achievement >= 100.0) return false;
      if (statusFilter === 'under-sss+' && s.achievement >= 100.5) return false;
      if (statusFilter === 'no-fc' && Boolean(s.fc)) return false;
      if (statusFilter === 'no-ap' && (s.fc === 'AP' || s.fc === 'AP+')) return false;
      return true;
    });
  }, [songs, levelMode, minLevel, maxLevel, levelRange, difficulty, chartType, folderFilter, songFolders, versionFilter, statusFilter]);

  const handleRollAll = () => {
    const prevSet = new Set(picked);
    const next = pickRandomDistinct(pool, pickCount, prevSet);
    setPicked(next);
    setRollNumber((n) => n + 1);
  };

  const handleRerollSlot = (index: number) => {
    const currentSet = new Set(picked);
    const replacement = pickRandomDistinct(pool, 1, currentSet)[0];
    if (!replacement) return;
    setPicked((prev) => prev.map((item, idx) => (idx === index ? replacement : item)));
  };

  return (
    <Stack spacing={2.2}>
      <Card>
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <CasinoRoundedIcon color="primary" />
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  Random Song Picker
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Filter by chart constant, difficulty, version, or medal status and roll a practice set.
                </Typography>
              </Box>
            </Stack>

            <Chip
              label={`${pool.length.toLocaleString()} matching charts`}
              className="mono-num"
              sx={{
                fontWeight: 800,
                bgcolor: theme.m3.primaryContainer,
                color: theme.m3.onPrimaryContainer,
              }}
            />
          </Stack>

          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, md: 5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.6 }}>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={levelMode}
                  onChange={(_, v: LevelFilterMode | null) => v && setLevelMode(v)}
                  aria-label="Random picker level mode"
                >
                  <ToggleButton value="level" sx={{ textTransform: 'none', fontWeight: 700, py: 0.25, px: 1.1, fontSize: '0.72rem' }}>
                    Level
                  </ToggleButton>
                  <ToggleButton value="constant" sx={{ textTransform: 'none', fontWeight: 700, py: 0.25, px: 1.1, fontSize: '0.72rem' }}>
                    Constant
                  </ToggleButton>
                </ToggleButtonGroup>
                <Typography variant="caption" className="mono-num" fontWeight={800} color="primary.main">
                  {levelMode === 'level'
                    ? `${minLevel || '1'} – ${maxLevel || '15'}`
                    : `${levelRange[0].toFixed(1)} – ${levelRange[1].toFixed(1)}`}
                </Typography>
              </Stack>

              {levelMode === 'level' ? (
                <Stack direction="row" spacing={1}>
                  <FormControl size="small" sx={{ flex: 1 }}>
                    <InputLabel>Min Lv</InputLabel>
                    <Select
                      label="Min Lv"
                      value={minLevel}
                      onChange={(e) => setMinLevel(e.target.value)}
                    >
                      <MenuItem value="">Any</MenuItem>
                      {TRADITIONAL_LEVELS.map((lv) => (
                        <MenuItem key={lv} value={lv}>
                          {lv}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl size="small" sx={{ flex: 1 }}>
                    <InputLabel>Max Lv</InputLabel>
                    <Select
                      label="Max Lv"
                      value={maxLevel}
                      onChange={(e) => setMaxLevel(e.target.value)}
                    >
                      <MenuItem value="">Any</MenuItem>
                      {TRADITIONAL_LEVELS.map((lv) => (
                        <MenuItem key={lv} value={lv}>
                          {lv}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Stack>
              ) : (
                <Slider
                  value={levelRange}
                  min={1.0}
                  max={15.0}
                  step={0.1}
                  onChange={(_, v) => setLevelRange(v as [number, number])}
                  valueLabelDisplay="auto"
                />
              )}
            </Grid>

            <Grid size={{ xs: 6, sm: 4, md: 2.3 }}>
              <Select
                size="small"
                fullWidth
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'All' | Difficulty)}
              >
                <MenuItem value="All">All Difficulties</MenuItem>
                <MenuItem value="Basic">Basic</MenuItem>
                <MenuItem value="Advanced">Advanced</MenuItem>
                <MenuItem value="Expert">Expert</MenuItem>
                <MenuItem value="Master">Master</MenuItem>
                <MenuItem value="Re:MASTER">Re:MASTER</MenuItem>
              </Select>
            </Grid>

            <Grid size={{ xs: 6, sm: 4, md: 2.2 }}>
              <Select
                size="small"
                fullWidth
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as PracticeStatus)}
              >
                <MenuItem value="any">Any Score</MenuItem>
                <MenuItem value="under-sss">Below SSS (&lt;100%)</MenuItem>
                <MenuItem value="under-sss+">Below SSS+ (&lt;100.5%)</MenuItem>
                <MenuItem value="no-fc">No FC Yet</MenuItem>
                <MenuItem value="no-ap">No AP Yet</MenuItem>
              </Select>
            </Grid>

            <Grid size={{ xs: 12, sm: 4, md: 2.5 }}>
              <Select
                size="small"
                fullWidth
                value={versionFilter}
                onChange={(e) => setVersionFilter(e.target.value)}
              >
                <MenuItem value="all">All Versions</MenuItem>
                {versionOptions
                  .filter((v) => v !== 'all')
                  .map((v) => (
                    <MenuItem key={v} value={v}>
                      {v}
                    </MenuItem>
                  ))}
              </Select>
            </Grid>
          </Grid>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            justifyContent="space-between"
            sx={{ mt: 2 }}
          >
            <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={chartType}
                onChange={(_, v: 'ALL' | 'DX' | 'STD' | 'UTAGE' | null) => {
                  if (!v) return;
                  setChartType(v);
                  if (v === 'UTAGE') setDifficulty('All');
                }}
              >
                <ToggleButton value="ALL" sx={{ fontWeight: 700, px: 1.4 }}>ALL</ToggleButton>
                <ToggleButton value="DX" sx={{ fontWeight: 700, px: 1.4 }}>DX</ToggleButton>
                <ToggleButton value="STD" sx={{ fontWeight: 700, px: 1.4 }}>STD</ToggleButton>
                <ToggleButton value="UTAGE" sx={{ fontWeight: 700, px: 1.4 }}>UTAGE</ToggleButton>
              </ToggleButtonGroup>

              <ToggleButtonGroup
                size="small"
                exclusive
                value={pickCount}
                onChange={(_, v: 1 | 3 | 4 | null) => v && setPickCount(v)}
              >
                <ToggleButton value={1} sx={{ fontWeight: 700, textTransform: 'none', px: 1.4 }}>
                  1 Track
                </ToggleButton>
                <ToggleButton value={3} sx={{ fontWeight: 700, textTransform: 'none', px: 1.4 }}>
                  3 Tracks
                </ToggleButton>
                <ToggleButton value={4} sx={{ fontWeight: 700, textTransform: 'none', px: 1.4 }}>
                  4 Tracks
                </ToggleButton>
              </ToggleButtonGroup>

              <Select
                size="small"
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                sx={{ minWidth: 148, fontSize: '0.8rem' }}
              >
                <MenuItem value="all">All Folders</MenuItem>
                {songFolders.folders.map((f) => (
                  <MenuItem key={f.id} value={f.id}>
                    {`${f.name} (${f.charts.length})`}
                  </MenuItem>
                ))}
              </Select>
            </Stack>

            <Button
              variant="contained"
              size="medium"
              startIcon={<CasinoRoundedIcon />}
              disabled={pool.length === 0}
              onClick={handleRollAll}
              sx={{ fontWeight: 800, px: 2.5 }}
            >
              {rollNumber > 0 ? 'Roll Again' : `Roll ${pickCount} Track${pickCount > 1 ? 's' : ''}`}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {/* Rolled Tracks */}
      {picked.length === 0 ? (
        <Card sx={{ bgcolor: theme.m3.surfaceContainerLow }}>
          <CardContent sx={{ py: 5, textAlign: 'center' }}>
            <CasinoRoundedIcon sx={{ fontSize: 40, color: 'text.secondary', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={800}>
              Ready to roll a practice set
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
              Set your level range and filters above, then tap <strong>Roll</strong>.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {picked.map((song, idx) => (
            <Grid
              key={`${rollNumber}-${idx}-${song.id}`}
              size={{ xs: 12, sm: picked.length === 1 ? 12 : 6, lg: picked.length === 4 ? 3 : picked.length === 3 ? 4 : 6 }}
            >
              <Card
                sx={{
                  height: '100%',
                  border: `1.5px solid ${theme.palette.primary.main}55`,
                  bgcolor: theme.m3.surfaceContainerHigh,
                }}
              >
                <CardContent sx={{ p: 2.2 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                    <Chip
                      size="small"
                      label={`TRACK ${idx + 1}`}
                      className="mono-num"
                      sx={{
                        fontWeight: 800,
                        bgcolor: theme.m3.primaryContainer,
                        color: theme.m3.onPrimaryContainer,
                      }}
                    />
                    <Tooltip title="Re-roll this track only">
                      <span>
                        <IconButton
                          size="small"
                          disabled={pool.length <= picked.length}
                          onClick={() => handleRerollSlot(idx)}
                          aria-label={`Re-roll track ${idx + 1}`}
                        >
                          <AutorenewRoundedIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </Stack>

                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => onInspect({ kind: 'song', data: song })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'song', data: song });
                    }}
                    sx={{ cursor: 'pointer' }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <SongArtThumb
                        title={song.title}
                        difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
                        jacketUrl={song.jacketUrl}
                        size={56}
                      />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <MarqueeText variant="subtitle1" fontWeight={800}>
                          {song.title}
                        </MarqueeText>
                        <MarqueeText variant="caption" color="text.secondary">
                          {song.artist || song.genre}
                        </MarqueeText>
                        <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.6 }}>
                          <DifficultyPill
                            difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
                            level={song.level}
                          />
                          <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
                          {song.chartType !== 'UTAGE' && (
                            <Typography variant="caption" className="mono-num" color="text.secondary">
                              CC {song.levelValue.toFixed(1)}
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
                        pt: 1.2,
                        borderTop: `1px solid ${theme.m3.outlineVariant}44`,
                      }}
                    >
                      <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
                        {song.achievement.toFixed(4)}%
                      </Typography>
                      <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
                    </Stack>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}
