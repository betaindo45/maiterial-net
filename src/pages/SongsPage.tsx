import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  Link,
  Menu,
  MenuItem,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import type { Difficulty, SongScore } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { PlateTrackerPanel } from '../components/PlateTrackerPanel';
import { RandomSongPickerPanel } from '../components/RandomSongPickerPanel';
import { DIFFICULTY_META } from '../utils/rating';
import { exportScoresFile, type ScoreExportFormat } from '../utils/scoreExporter';

interface SongsPageProps {
  songs: SongScore[];
  searchQuery: string;
  onClearSearch: () => void;
  onInspect: (item: InspectableItem) => void;
}

type SortKey = 'rating' | 'achievement' | 'level' | 'dxPct' | 'title';

const PAGE_SIZE = 60;

const DIFFS: Array<'All' | Difficulty> = [
  'All',
  'Basic',
  'Advanced',
  'Expert',
  'Master',
  'Re:MASTER',
];

const SongTableRow = memo(function SongTableRow({
  song,
  onInspect,
  primaryContainer,
  onPrimaryContainer,
}: {
  song: SongScore;
  onInspect: (item: InspectableItem) => void;
  primaryContainer: string;
  onPrimaryContainer: string;
}) {
  const dxPct = song.dxScoreMax ? ((song.dxScore / song.dxScoreMax) * 100).toFixed(1) : '—';
  return (
    <TableRow
      hover
      onClick={() => onInspect({ kind: 'song', data: song })}
      sx={{ cursor: 'pointer', contentVisibility: 'auto', containIntrinsicSize: '64px' }}
    >
      <TableCell sx={{ py: 1.2, px: 1.5, overflow: 'hidden' }}>
        <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0 }}>
          <SongArtThumb
            title={song.title}
            difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
            jacketUrl={song.jacketUrl}
            size={38}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle2" fontWeight={700} noWrap>
              {song.title}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap display="block">
              {song.artist ? `${song.artist}` : song.genre}
              {song.bpm ? ` • ${song.bpm} BPM` : ''}
            </Typography>
          </Box>
        </Stack>
      </TableCell>
      <TableCell sx={{ px: 1 }}>
        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
          <DifficultyPill
            difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
            level={song.level}
          />
          <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
        </Stack>
      </TableCell>
      <TableCell align="right" sx={{ px: 1, whiteSpace: 'nowrap' }}>
        <Typography variant="subtitle2" className="mono-num" fontWeight={800}>
          {song.achievement.toFixed(4)}%
        </Typography>
      </TableCell>
      <TableCell sx={{ px: 1 }}>
        <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
      </TableCell>
      <TableCell align="right" sx={{ px: 1, whiteSpace: 'nowrap' }}>
        <Typography variant="caption" className="mono-num" fontWeight={700} display="block">
          {song.dxScore.toLocaleString()}
        </Typography>
        <Typography variant="caption" color="text.secondary" className="mono-num">
          {dxPct}%
        </Typography>
      </TableCell>
      <TableCell align="right" sx={{ px: 1.5, whiteSpace: 'nowrap' }}>
        <Chip
          size="small"
          label={song.chartType === 'UTAGE' ? '—' : song.rating}
          className="mono-num"
          sx={{
            fontWeight: 800,
            bgcolor: primaryContainer,
            color: onPrimaryContainer,
          }}
        />
      </TableCell>
    </TableRow>
  );
});

const SongGridCard = memo(function SongGridCard({
  song,
  onInspect,
  primaryMain,
  primaryContainer,
  onPrimaryContainer,
  outlineVariant,
}: {
  song: SongScore;
  onInspect: (item: InspectableItem) => void;
  primaryMain: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  outlineVariant: string;
}) {
  return (
    <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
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
          contentVisibility: 'auto',
          containIntrinsicSize: '156px',
          '&:hover': { borderColor: primaryMain },
        }}
      >
        <CardContent sx={{ p: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <SongArtThumb
              title={song.title}
              difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
              jacketUrl={song.jacketUrl}
              size={50}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" fontWeight={800} noWrap>
                {song.title}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap display="block">
                {song.artist || song.genre}
                {song.bpm ? ` • ${song.bpm} BPM` : ''}
              </Typography>
              <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.6 }}>
                <DifficultyPill
                  difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
                  level={song.level}
                />
                <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
              </Stack>
            </Box>
            <IconButton size="small" sx={{ pointerEvents: 'none' }}>
              <Chip
                size="small"
                label={song.chartType === 'UTAGE' ? '—' : song.rating}
                className="mono-num"
                sx={{
                  fontWeight: 800,
                  bgcolor: primaryContainer,
                  color: onPrimaryContainer,
                }}
              />
            </IconButton>
          </Stack>

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mt: 1.5, pt: 1.2, borderTop: `1px solid ${outlineVariant}44` }}
          >
            <Typography variant="subtitle1" className="mono-num" fontWeight={800}>
              {song.achievement.toFixed(4)}%
            </Typography>
            <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );
});

const SongMobileListRow = memo(function SongMobileListRow({
  song,
  onInspect,
  primaryContainer,
  onPrimaryContainer,
  outlineVariant,
  hoverBg,
  isLast,
}: {
  song: SongScore;
  onInspect: (item: InspectableItem) => void;
  primaryContainer: string;
  onPrimaryContainer: string;
  outlineVariant: string;
  hoverBg: string;
  isLast: boolean;
}) {
  const diffColor =
    song.chartType === 'UTAGE' ? '#EC4899' : DIFFICULTY_META[song.difficulty]?.color || '#9333EA';
  const dxPct = song.dxScoreMax ? `${((song.dxScore / song.dxScoreMax) * 100).toFixed(1)}%` : null;

  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={() => onInspect({ kind: 'song', data: song })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInspect({ kind: 'song', data: song });
        }
      }}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'stretch',
        gap: 1.25,
        px: 1.5,
        py: 1.3,
        pl: 2,
        cursor: 'pointer',
        borderBottom: isLast ? 'none' : `1px solid ${outlineVariant}44`,
        contentVisibility: 'auto',
        containIntrinsicSize: '112px',
        transition: 'background-color 120ms ease',
        '&:active': { bgcolor: hoverBg },
      }}
    >
      {/* Left difficulty accent bar */}
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          top: 8,
          bottom: 8,
          width: 4,
          borderRadius: '0 4px 4px 0',
          bgcolor: diffColor,
        }}
      />

      <Box sx={{ pt: 0.25, flexShrink: 0 }}>
        <SongArtThumb
          title={song.title}
          difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
          jacketUrl={song.jacketUrl}
          size={46}
        />
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        {/* Row 1: Title + Rating */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Typography
            variant="subtitle2"
            fontWeight={800}
            noWrap
            sx={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}
          >
            {song.title}
          </Typography>
          <Chip
            size="small"
            label={song.chartType === 'UTAGE' ? 'UTAGE' : `${song.rating} RT`}
            className="mono-num"
            sx={{
              height: 21,
              fontSize: '0.7rem',
              fontWeight: 800,
              flexShrink: 0,
              bgcolor: primaryContainer,
              color: onPrimaryContainer,
            }}
          />
        </Stack>

        {/* Row 2: Artist & BPM */}
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          display="block"
          sx={{ fontSize: '0.72rem', mt: 0.15 }}
        >
          {song.artist || song.genre}
          {song.bpm ? ` • ${song.bpm} BPM` : ''}
          {song.version ? ` • ${song.version}` : ''}
        </Typography>

        {/* Row 3: Difficulty + DX/STD + Achievement % */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          spacing={1}
          sx={{ mt: 0.7 }}
        >
          <Stack direction="row" spacing={0.55} alignItems="center" sx={{ minWidth: 0 }}>
            <DifficultyPill
              difficulty={song.chartType === 'UTAGE' ? 'Utage' : song.difficulty}
              level={song.level}
            />
            <ChartTypeBadge chartType={song.chartType} utageType={song.utageType} />
          </Stack>
          <Typography
            variant="subtitle2"
            className="mono-num"
            fontWeight={800}
            sx={{ flexShrink: 0, fontSize: '0.9rem' }}
          >
            {song.achievement.toFixed(4)}%
          </Typography>
        </Stack>

        {/* Row 4: Medals + DX Score */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          spacing={1}
          flexWrap="wrap"
          useFlexGap
          sx={{ mt: 0.6 }}
        >
          <ScoreBadges rank={song.rank} fc={song.fc} fs={song.fs} dxStars={song.dxStars} />
          <Typography
            variant="caption"
            className="mono-num"
            color="text.secondary"
            sx={{ fontSize: '0.7rem', ml: 'auto' }}
          >
            DX {song.dxScore.toLocaleString()}
            {dxPct ? ` (${dxPct})` : ''}
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
});

export function SongsPage({
  songs,
  searchQuery,
  onClearSearch,
  onInspect,
}: SongsPageProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [subMode, setSubMode] = useState<'library' | 'plates' | 'random'>('library');
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty>('All');
  const [chartType, setChartType] = useState<'ALL' | 'DX' | 'STD' | 'UTAGE'>('ALL');
  const [medalFilter, setMedalFilter] = useState<string>('all');
  const [minLevel, setMinLevel] = useState<number>(0);
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('rating');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const activeExtraFilterCount =
    (chartType !== 'ALL' ? 1 : 0) +
    (minLevel > 0 ? 1 : 0) +
    (genreFilter !== 'all' ? 1 : 0) +
    (medalFilter !== 'all' ? 1 : 0);

  const handleResetExtraFilters = () => {
    setChartType('ALL');
    setMinLevel(0);
    setGenreFilter('all');
    setMedalFilter('all');
  };

  const deferredQuery = useDeferredValue(searchQuery);

  // Precompute lowercase search haystacks once whenever songs array changes
  const indexedSongs = useMemo(
    () =>
      songs.map((s) => ({
        song: s,
        hay: `${s.title} ${s.artist || ''} ${s.genre} ${s.version || ''} ${s.noteDesigner || ''} ${s.bpm || ''} ${s.level} ${s.chartType === 'UTAGE' ? `utage ${s.utageType || ''}` : s.difficulty}`.toLowerCase(),
      })),
    [songs]
  );

  const genres = useMemo(() => {
    const set = new Set(songs.map((s) => s.genre).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [songs]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: SongScore[] = [];
    for (let i = 0; i < indexedSongs.length; i++) {
      const { song: s, hay } = indexedSongs[i];
      if (diffFilter !== 'All' && (s.chartType === 'UTAGE' || s.difficulty !== diffFilter)) continue;
      if (chartType !== 'ALL' && s.chartType !== chartType) continue;
      if (minLevel > 0 && s.levelValue < minLevel) continue;
      if (genreFilter !== 'all' && s.genre !== genreFilter) continue;
      if (medalFilter === 'sss+' && s.rank !== 'SSS+') continue;
      if (medalFilter === 'under-sss' && s.achievement >= 100.0) continue;
      if (medalFilter === 'ap' && s.fc !== 'AP' && s.fc !== 'AP+') continue;
      if (medalFilter === 'fc' && !s.fc) continue;
      if (medalFilter === 'no-fc' && s.fc) continue;
      if (q && !hay.includes(q)) continue;
      out.push(s);
    }
    return out.sort((a, b) => {
      switch (sortBy) {
        case 'achievement':
          return b.achievement - a.achievement;
        case 'level':
          return b.levelValue - a.levelValue || b.achievement - a.achievement;
        case 'dxPct': {
          const pctA = a.dxScoreMax ? a.dxScore / a.dxScoreMax : 0;
          const pctB = b.dxScoreMax ? b.dxScore / b.dxScoreMax : 0;
          return pctB - pctA;
        }
        case 'title':
          return a.title.localeCompare(b.title);
        case 'rating':
        default:
          return b.rating - a.rating || b.achievement - a.achievement;
      }
    });
  }, [indexedSongs, deferredQuery, diffFilter, chartType, minLevel, genreFilter, medalFilter, sortBy]);

  // Reset progressive render window whenever filters or sort change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [deferredQuery, diffFilter, chartType, minLevel, genreFilter, medalFilter, sortBy, viewMode]);

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE));
  }, [filtered.length]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleCount >= filtered.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    const handleExport = async (format: ScoreExportFormat) => {
    setExportAnchor(null);
    await exportScoresFile(format, { songs });
  };

  return () => observer.disconnect();
  }, [visibleCount, filtered.length, loadMore]);

  const visibleSongs = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const hasMore = visibleCount < filtered.length;

  const handleExport = async (format: ScoreExportFormat) => {
    setExportAnchor(null);
    await exportScoresFile(format, { songs });
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ maxWidth: '100%' }}>
        <Tabs
          value={subMode}
          onChange={(_, v) => setSubMode(v)}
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
              px: { xs: 1.8, sm: 2.5 },
              '&.Mui-selected': {
                bgcolor: theme.m3.secondaryContainer,
                color: theme.m3.onSecondaryContainer,
              },
            },
          }}
        >
          <Tab value="library" label="Score Library" />
          <Tab value="plates" label="Plate Tracker" />
          <Tab value="random" label="Random Picker" />
        </Tabs>
      </Box>

      {subMode === 'plates' ? (
        <PlateTrackerPanel songs={songs} onInspect={onInspect} />
      ) : subMode === 'random' ? (
        <RandomSongPickerPanel songs={songs} onInspect={onInspect} />
      ) : (
        <>
          {/* Header + Filter Surface */}
          <Card>
        <CardContent sx={{ p: { xs: 1.75, sm: 2.5 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mb: 2 }}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Music Library & Scores
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {searchQuery && (
                <Chip
                  label={`Query: "${searchQuery}"`}
                  onDelete={onClearSearch}
                  deleteIcon={<ClearRoundedIcon />}
                  color="primary"
                  variant="outlined"
                />
              )}
              <Button
                variant="outlined"
                size="small"
                startIcon={<DownloadRoundedIcon />}
                disabled={songs.length === 0}
                onClick={(e) => setExportAnchor(e.currentTarget)}
              >
                Export
              </Button>
              <Menu
                anchorEl={exportAnchor}
                open={Boolean(exportAnchor)}
                onClose={() => setExportAnchor(null)}
              >
                <MenuItem onClick={() => void handleExport('library-csv')}>
                  All Scores (CSV Spreadsheet)
                </MenuItem>
                <MenuItem onClick={() => void handleExport('library-json')}>
                  Full Backup (JSON)
                </MenuItem>
                <MenuItem onClick={() => void handleExport('dxrating-json')}>
                  DXRating.net Format (JSON)
                </MenuItem>
              </Menu>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={viewMode}
                onChange={(_, v) => v && setViewMode(v)}
                sx={{
                  bgcolor: theme.m3.surfaceContainerHigh,
                  borderRadius: 999,
                  '& .MuiToggleButton-root': { border: 'none', borderRadius: 999, px: 1.5 },
                }}
              >
                <ToggleButton value="table" aria-label="Table view">
                  <Tooltip title="Compact Table">
                    <ViewListRoundedIcon fontSize="small" />
                  </Tooltip>
                </ToggleButton>
                <ToggleButton value="grid" aria-label="Grid view">
                  <Tooltip title="Visual Cards">
                    <GridViewRoundedIcon fontSize="small" />
                  </Tooltip>
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          </Stack>

          {/* Data Source Attribution */}
          <Box
            sx={{
              mb: 2,
              px: 1.6,
              py: 1.1,
              borderRadius: 3,
              bgcolor: theme.m3.surfaceContainerLow,
              border: `1px solid ${theme.m3.outlineVariant}55`,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
            }}
          >
            <InfoOutlinedIcon
              fontSize="small"
              color="primary"
              sx={{ mt: 0.15, flexShrink: 0 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.55 }}>
              <strong>Song Data Sources:</strong> Chart metadata (internal chart constants, BPM,
              artists, release versions, note counts, note designers, region availability, and
              cover jackets) is obtained from the{' '}
              <Link
                href="https://arcade-songs.zetaraku.dev/maimai/"
                target="_blank"
                rel="noopener noreferrer"
                underline="hover"
                sx={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 0.3 }}
              >
                Zetaraku Arcade Songs Database
                <OpenInNewRoundedIcon sx={{ fontSize: 12 }} />
              </Link>
              . Personal play scores, achievements, clear ranks, and medals are synced from your
              connected NET portal session (<code>/maimai-mobile/record/musicGenre/</code>), or
              previewed locally in Demo Sandbox mode.
            </Typography>
          </Box>

          {/* Difficulty Filter Chips */}
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            {DIFFS.map((d) => {
              const active = diffFilter === d;
              const diffColor = d === 'All' ? theme.palette.primary.main : DIFFICULTY_META[d].color;
              const handleExport = async (format: ScoreExportFormat) => {
    setExportAnchor(null);
    await exportScoresFile(format, { songs });
  };

  return (
                <Chip
                  key={d}
                  label={d}
                  onClick={() => {
                    setDiffFilter(d);
                    if (d !== 'All' && chartType === 'UTAGE') setChartType('ALL');
                  }}
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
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

          {/* Mobile Always-Visible Sort + Collapsible Filters Bar */}
          {isMobile && (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: mobileFiltersOpen ? 1.5 : 0 }}>
              <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
                <InputLabel>Sort By</InputLabel>
                <Select
                  label="Sort By"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                >
                  <MenuItem value="rating">DX Rating (High → Low)</MenuItem>
                  <MenuItem value="achievement">Achievement %</MenuItem>
                  <MenuItem value="level">Chart Constant</MenuItem>
                  <MenuItem value="dxPct">DX Score %</MenuItem>
                  <MenuItem value="title">Song Title (A–Z)</MenuItem>
                </Select>
              </FormControl>

              <Button
                size="small"
                variant={mobileFiltersOpen || activeExtraFilterCount > 0 ? 'contained' : 'outlined'}
                startIcon={<FilterListRoundedIcon fontSize="small" />}
                endIcon={
                  mobileFiltersOpen ? (
                    <ExpandLessRoundedIcon fontSize="small" />
                  ) : (
                    <ExpandMoreRoundedIcon fontSize="small" />
                  )
                }
                onClick={() => setMobileFiltersOpen((v) => !v)}
                sx={{ flexShrink: 0, height: 40, px: 1.5 }}
              >
                {activeExtraFilterCount > 0 ? `Filters (${activeExtraFilterCount})` : 'Filters'}
              </Button>
            </Stack>
          )}

          {/* Secondary Filter Controls (Collapsible on Mobile, Always Open on Tablet/Desktop) */}
          <Collapse in={!isMobile || mobileFiltersOpen} unmountOnExit={false}>
            <Grid container spacing={1.5} alignItems="center">
              <Grid size={{ xs: 6, sm: 3, md: 2.2 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Chart Type</InputLabel>
                  <Select
                    label="Chart Type"
                    value={chartType}
                    onChange={(e) => {
                      const next = e.target.value as 'ALL' | 'DX' | 'STD' | 'UTAGE';
                      setChartType(next);
                      if (next === 'UTAGE') setDiffFilter('All');
                    }}
                  >
                    <MenuItem value="ALL">All (DX + STD + UTAGE)</MenuItem>
                    <MenuItem value="DX">DX Charts</MenuItem>
                    <MenuItem value="STD">Standard Charts</MenuItem>
                    <MenuItem value="UTAGE">Utage Charts</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 6, sm: 3, md: 2.2 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Min Level</InputLabel>
                  <Select
                    label="Min Level"
                    value={minLevel}
                    onChange={(e) => setMinLevel(Number(e.target.value))}
                  >
                    <MenuItem value={0}>Any Level</MenuItem>
                    <MenuItem value={12}>12+</MenuItem>
                    <MenuItem value={13}>13+</MenuItem>
                    <MenuItem value={13.6}>13+ (13.6+)</MenuItem>
                    <MenuItem value={14}>14+</MenuItem>
                    <MenuItem value={14.6}>14+ (14.6+)</MenuItem>
                    <MenuItem value={15}>15 Only</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 6, sm: 3, md: 2.6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Genre</InputLabel>
                  <Select
                    label="Genre"
                    value={genreFilter}
                    onChange={(e) => setGenreFilter(e.target.value)}
                  >
                    {genres.map((g) => (
                      <MenuItem key={g} value={g}>
                        {g === 'all' ? 'All Genres' : g}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 6, sm: 3, md: 2.5 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Medal / Status</InputLabel>
                  <Select
                    label="Medal / Status"
                    value={medalFilter}
                    onChange={(e) => setMedalFilter(e.target.value)}
                  >
                    <MenuItem value="all">All Scores</MenuItem>
                    <MenuItem value="sss+">SSS+ Only</MenuItem>
                    <MenuItem value="under-sss">Under SSS (Targets)</MenuItem>
                    <MenuItem value="ap">AP / AP+ Clears</MenuItem>
                    <MenuItem value="fc">Full Combo+</MenuItem>
                    <MenuItem value="no-fc">Not Yet FC</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {!isMobile && (
                <Grid size={{ xs: 12, sm: 12, md: 2.5 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Sort By</InputLabel>
                    <Select
                      label="Sort By"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                    >
                      <MenuItem value="rating">DX Rating (High → Low)</MenuItem>
                      <MenuItem value="achievement">Achievement %</MenuItem>
                      <MenuItem value="level">Chart Constant</MenuItem>
                      <MenuItem value="dxPct">DX Score %</MenuItem>
                      <MenuItem value="title">Song Title (A–Z)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
              )}

              {isMobile && activeExtraFilterCount > 0 && (
                <Grid size={{ xs: 12 }}>
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<ClearRoundedIcon fontSize="small" />}
                    onClick={handleResetExtraFilters}
                  >
                    Reset Filters ({activeExtraFilterCount})
                  </Button>
                </Grid>
              )}
            </Grid>
          </Collapse>
        </CardContent>
      </Card>

      {/* Results */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent sx={{ py: 6, textAlign: 'center' }}>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              No charts match those filters
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Try relaxing your difficulty, level, or search criteria.
            </Typography>
          </CardContent>
        </Card>
      ) : viewMode === 'table' && isMobile ? (
        <Card sx={{ overflow: 'hidden' }}>
          {visibleSongs.map((song, idx) => (
            <SongMobileListRow
              key={song.id}
              song={song}
              onInspect={onInspect}
              primaryContainer={theme.m3.primaryContainer}
              onPrimaryContainer={theme.m3.onPrimaryContainer}
              outlineVariant={theme.m3.outlineVariant}
              hoverBg={theme.m3.surfaceContainerHigh}
              isLast={idx === visibleSongs.length - 1}
            />
          ))}
        </Card>
      ) : viewMode === 'table' ? (
        <Card sx={{ overflow: 'hidden' }}>
          <TableContainer sx={{ overflowX: 'hidden' }}>
            <Table size="small" sx={{ width: '100%', tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '32%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '8%' }} />
              </colgroup>
              <TableHead>
                <TableRow sx={{ bgcolor: theme.m3.surfaceContainerHigh }}>
                  <TableCell sx={{ fontWeight: 800, py: 1.4, px: 1.5 }}>Song</TableCell>
                  <TableCell sx={{ fontWeight: 800, px: 1 }}>Chart</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1 }}>
                    Achievement
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, px: 1 }}>Medals</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1 }}>
                    DX Score
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, px: 1.5 }}>
                    Rating
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleSongs.map((song) => (
                  <SongTableRow
                    key={song.id}
                    song={song}
                    onInspect={onInspect}
                    primaryContainer={theme.m3.primaryContainer}
                    onPrimaryContainer={theme.m3.onPrimaryContainer}
                  />
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {visibleSongs.map((song) => (
            <SongGridCard
              key={song.id}
              song={song}
              onInspect={onInspect}
              primaryMain={theme.palette.primary.main}
              primaryContainer={theme.m3.primaryContainer}
              onPrimaryContainer={theme.m3.onPrimaryContainer}
              outlineVariant={theme.m3.outlineVariant}
            />
          ))}
        </Grid>
      )}

      {filtered.length > 0 && (
        <Box
          ref={loadMoreRef}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
            py: 1.5,
          }}
        >
          <Typography variant="caption" className="mono-num" color="text.secondary">
            Showing {visibleSongs.length.toLocaleString()} of {filtered.length.toLocaleString()} charts
          </Typography>
          {hasMore && (
            <Button size="small" variant="outlined" onClick={loadMore}>
              Load More (+{Math.min(PAGE_SIZE, filtered.length - visibleSongs.length)})
            </Button>
          )}
        </Box>
      )}
        </>
      )}
    </Stack>
  );
}
