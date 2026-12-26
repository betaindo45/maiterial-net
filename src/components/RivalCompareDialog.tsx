import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SportsMmaRoundedIcon from '@mui/icons-material/SportsMmaRounded';
import type {
  Difficulty,
  DifficultyIndex,
  RivalComparisonEntry,
} from '../types/maimai';
import { ChartTypeBadge, DifficultyPill, SongArtThumb } from './RatingBadge';
import { MarqueeText } from './MarqueeText';
import { maimaiApi } from '../services/api';
import { summarizeRivalComparison } from '../utils/rivalCompare';
import { useBackHandler } from '../native/backNavigation';

interface RivalCompareDialogProps {
  open: boolean;
  onClose: () => void;
  mode: 'live-vs' | 'imported';
  rivalName: string;
  rivalRating?: number;
  friendIdx?: string;
  importedEntries?: RivalComparisonEntry[];
}

const LIVE_DIFFS: Array<{ idx: DifficultyIndex; label: string }> = [
  { idx: 0, label: 'BAS' },
  { idx: 1, label: 'ADV' },
  { idx: 2, label: 'EXP' },
  { idx: 3, label: 'MAS' },
  { idx: 4, label: 'Re:M' },
];

type OutcomeFilter = 'all' | 'win' | 'lose' | 'draw' | 'only-me' | 'only-rival';
type VsSort = 'loss-first' | 'win-first' | 'level' | 'title';

const PAGE_STEP = 60;

export function RivalCompareDialog({
  open,
  onClose,
  mode,
  rivalName,
  rivalRating,
  friendIdx,
  importedEntries = [],
}: RivalCompareDialogProps) {
  const theme = useTheme();
  const [liveDiff, setLiveDiff] = useState<DifficultyIndex>(3);
  const [importDiff, setImportDiff] = useState<'All' | Difficulty>('All');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [sortBy, setSortBy] = useState<VsSort>('loss-first');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const [cacheByDiff, setCacheByDiff] = useState<Partial<Record<DifficultyIndex, RivalComparisonEntry[]>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useBackHandler(open, onClose);

  // Reset cache when switching target friend or reopening
  useEffect(() => {
    if (!open) return;
    setCacheByDiff({});
    setError(null);
    setOutcomeFilter('all');
    setQuery('');
    setVisibleCount(PAGE_STEP);
  }, [open, friendIdx, mode, rivalName]);

  useEffect(() => {
    if (!open || mode !== 'live-vs' || !friendIdx) return;
    if (cacheByDiff[liveDiff]) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    maimaiApi
      .getFriendVs(friendIdx, liveDiff)
      .then((res) => {
        if (!cancelled) {
          setCacheByDiff((prev) => ({ ...prev, [liveDiff]: res.entries || [] }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error && err.message === 'SESSION_EXPIRED'
              ? 'SEGA NET session expired. Refresh or reconnect in Live Mode to load Friend VS.'
              : err instanceof Error
                ? err.message
                : 'Unable to load Friend VS scores.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, mode, friendIdx, liveDiff, cacheByDiff]);

  const rawEntries = useMemo(() => {
    if (mode === 'imported') {
      return importDiff === 'All'
        ? importedEntries
        : importedEntries.filter((e) => e.difficulty === importDiff);
    }
    return cacheByDiff[liveDiff] || [];
  }, [mode, importedEntries, importDiff, cacheByDiff, liveDiff]);

  const summary = useMemo(() => summarizeRivalComparison(rawEntries), [rawEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rawEntries.filter((e) => {
      if (outcomeFilter !== 'all' && e.outcome !== outcomeFilter) return false;
      if (q && !`${e.title} ${e.genre} ${e.level}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'level') return b.levelValue - a.levelValue || a.title.localeCompare(b.title);
      const dA = a.diff ?? (sortBy === 'loss-first' ? 999 : -999);
      const dB = b.diff ?? (sortBy === 'loss-first' ? 999 : -999);
      if (sortBy === 'loss-first') return dA - dB;
      return dB - dA;
    });
  }, [rawEntries, outcomeFilter, query, sortBy]);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [outcomeFilter, query, sortBy, liveDiff, importDiff]);

  const visibleEntries = filtered.slice(0, visibleCount);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <SportsMmaRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight={800}>
            VS {rivalName}
          </Typography>
          {rivalRating !== undefined && rivalRating > 0 && (
            <Chip
              size="small"
              label={`${rivalRating.toLocaleString()} RT`}
              className="mono-num"
              sx={{
                fontWeight: 800,
                bgcolor: theme.m3.secondaryContainer,
                color: theme.m3.onSecondaryContainer,
              }}
            />
          )}
          <Chip
            size="small"
            label={mode === 'live-vs' ? 'SEGA NET VS' : 'Imported JSON'}
            sx={{ fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
          />
        </Stack>
        <IconButton
          aria-label="Close rival comparison"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          {/* Difficulty Switcher */}
          {mode === 'live-vs' ? (
            <Tabs
              value={liveDiff}
              onChange={(_, v: DifficultyIndex) => setLiveDiff(v)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{
                minHeight: 38,
                bgcolor: theme.m3.surfaceContainerHigh,
                borderRadius: 999,
                p: 0.4,
                '& .MuiTabs-indicator': { display: 'none' },
                '& .MuiTab-root': {
                  minHeight: 32,
                  borderRadius: 999,
                  fontWeight: 800,
                  px: 1.6,
                  '&.Mui-selected': {
                    bgcolor: theme.m3.primaryContainer,
                    color: theme.m3.onPrimaryContainer,
                  },
                },
              }}
            >
              {LIVE_DIFFS.map((d) => (
                <Tab key={d.idx} value={d.idx} label={d.label} />
              ))}
            </Tabs>
          ) : (
            <Stack direction="row" spacing={0.7} flexWrap="wrap" useFlexGap>
              {(['All', 'Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER'] as const).map((d) => (
                <Chip
                  key={d}
                  label={d}
                  clickable
                  onClick={() => setImportDiff(d)}
                  sx={{
                    fontWeight: 700,
                    borderRadius: 999,
                    bgcolor:
                      importDiff === d
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainerHigh,
                    color:
                      importDiff === d
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurfaceVariant,
                  }}
                />
              ))}
            </Stack>
          )}

          {/* Summary Strip */}
          {!loading && !error && rawEntries.length > 0 && (
            <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                label={`WIN ${summary.wins}`}
                className="mono-num"
                sx={{ fontWeight: 800, bgcolor: 'rgba(22,163,74,0.16)', color: 'success.main' }}
              />
              <Chip
                size="small"
                label={`LOSE ${summary.losses}`}
                className="mono-num"
                sx={{ fontWeight: 800, bgcolor: 'rgba(244,63,94,0.16)', color: '#f43f5e' }}
              />
              <Chip
                size="small"
                label={`DRAW ${summary.draws}`}
                className="mono-num"
                sx={{ fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
              />
              {summary.sharedCount > 0 && (
                <Chip
                  size="small"
                  label={`Avg Diff ${summary.avgDiff >= 0 ? '+' : ''}${summary.avgDiff.toFixed(4)}%`}
                  className="mono-num"
                  sx={{
                    fontWeight: 700,
                    bgcolor: theme.m3.secondaryContainer,
                    color: theme.m3.onSecondaryContainer,
                  }}
                />
              )}
            </Stack>
          )}

          {/* Search + Sort + Outcome Filter */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField
              size="small"
              fullWidth
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search song title or level..."
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 170 } }}>
              <InputLabel>Sort By</InputLabel>
              <Select
                label="Sort By"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as VsSort)}
              >
                <MenuItem value="loss-first">Biggest Deficit First</MenuItem>
                <MenuItem value="win-first">Biggest Lead First</MenuItem>
                <MenuItem value="level">Chart Constant</MenuItem>
                <MenuItem value="title">Song Title</MenuItem>
              </Select>
            </FormControl>
          </Stack>

          <Stack direction="row" spacing={0.7} flexWrap="wrap" useFlexGap>
            {(
              [
                ['all', `All (${rawEntries.length})`],
                ['lose', `Losses (${summary.losses})`],
                ['win', `Wins (${summary.wins})`],
                ['draw', `Draws (${summary.draws})`],
                ['only-me', `Only You (${summary.onlyMe})`],
                ['only-rival', `Only Rival (${summary.onlyRival})`],
              ] as Array<[OutcomeFilter, string]>
            ).map(([id, label]) => (
              <Chip
                key={id}
                size="small"
                clickable
                label={label}
                onClick={() => setOutcomeFilter(id)}
                sx={{
                  minHeight: 28,
                  borderRadius: 999,
                  fontWeight: 700,
                  bgcolor:
                    outcomeFilter === id
                      ? theme.palette.primary.main
                      : theme.m3.surfaceContainerHigh,
                  color: outcomeFilter === id ? '#fff' : theme.m3.onSurfaceVariant,
                }}
              />
            ))}
          </Stack>

          {error && <Alert severity="warning">{error}</Alert>}

          {loading ? (
            <Stack alignItems="center" spacing={1.2} sx={{ py: 5 }}>
              <CircularProgress size={30} />
              <Typography variant="body2" color="text.secondary">
                Loading Friend VS scores...
              </Typography>
            </Stack>
          ) : filtered.length === 0 ? (
            <Alert severity="info">
              No head-to-head scores found for this difficulty and filter.
            </Alert>
          ) : (
            <Stack spacing={1}>
              {visibleEntries.map((entry) => {
                const isWin = entry.outcome === 'win';
                const isLose = entry.outcome === 'lose';
                const deltaColor = isWin
                  ? 'success.main'
                  : isLose
                    ? '#f43f5e'
                    : 'text.secondary';
                const deltaBg = isWin
                  ? 'rgba(22,163,74,0.14)'
                  : isLose
                    ? 'rgba(244,63,94,0.14)'
                    : theme.m3.surfaceContainerHigh;

                return (
                  <Box
                    key={entry.id}
                    sx={{
                      p: 1.3,
                      borderRadius: 3.5,
                      bgcolor: theme.m3.surfaceContainerLowest,
                      border: `1px solid ${theme.m3.outlineVariant}55`,
                    }}
                  >
                    <Stack direction="row" spacing={1.2} alignItems="center">
                      <SongArtThumb
                        title={entry.title}
                        difficulty={entry.chartType === 'UTAGE' ? 'Utage' : entry.difficulty}
                        jacketUrl={entry.jacketUrl}
                        size={42}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <MarqueeText variant="subtitle2" fontWeight={800}>
                          {entry.title}
                        </MarqueeText>
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.35 }}>
                          <DifficultyPill
                            difficulty={entry.chartType === 'UTAGE' ? 'Utage' : entry.difficulty}
                            level={entry.level}
                          />
                          <ChartTypeBadge chartType={entry.chartType} />
                        </Stack>
                      </Box>

                      <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                        <Chip
                          size="small"
                          className="mono-num"
                          label={
                            entry.diff !== null
                              ? `${entry.diff > 0 ? '+' : ''}${entry.diff.toFixed(4)}%`
                              : entry.outcome === 'only-me'
                                ? 'ONLY YOU'
                                : 'ONLY RIVAL'
                          }
                          sx={{
                            height: 22,
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            bgcolor: deltaBg,
                            color: deltaColor,
                            mb: 0.4,
                          }}
                        />
                        <Typography
                          variant="caption"
                          className="mono-num"
                          color="text.secondary"
                          display="block"
                          sx={{ fontSize: '0.68rem' }}
                        >
                          You {entry.myAchievement !== null ? `${entry.myAchievement.toFixed(2)}%` : '—'} •{' '}
                          Rival {entry.rivalAchievement !== null ? `${entry.rivalAchievement.toFixed(2)}%` : '—'}
                        </Typography>
                      </Box>
                    </Stack>
                  </Box>
                );
              })}

              {visibleCount < filtered.length && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
                  sx={{ alignSelf: 'center', mt: 0.5 }}
                >
                  Load More ({filtered.length - visibleCount} remaining)
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
