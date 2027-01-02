import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import LayersRoundedIcon from '@mui/icons-material/LayersRounded';
import ViewAgendaRoundedIcon from '@mui/icons-material/ViewAgendaRounded';
import type { PlayerProfile, PlayRecord } from '../types/maimai';
import type { InspectableItem } from './ScoreDetailSheet';
import { CreditPhotoDialog } from './CreditPhotoDialog';
import { ChartTypeBadge, DifficultyPill, SongArtThumb } from './RatingBadge';
import { getRankStyle } from '../utils/rating';
import {
  archivedEntryToPlayRecord,
  buildActivityHeatmap,
  mergePlaylogArchiveEntries,
  playRecordToArchivedEntry,
  usePlaylogArchive,
  type ArchivedPlayEntry,
} from '../utils/playlogArchive';
import {
  findCreditForRecord,
  formatTrackLabel,
  groupArchivedEntriesByCredit,
  groupRecordsByCredit,
  type ArcadeCreditGroup,
} from '../utils/creditGrouping';
import {
  resolveRecordTiming,
  summarizeSessionTiming,
  useSessionTimingCache,
} from '../utils/sessionTimingCache';
import { useBackHandler } from '../native/backNavigation';

interface PlaylogArchiveDialogProps {
  open: boolean;
  onClose: () => void;
  records: PlayRecord[];
  profile?: PlayerProfile | null;
  onInspect: (item: InspectableItem) => void;
}

const PAGE_STEP = 40;
const CREDIT_PAGE_STEP = 15;

function getHeatmapColors(isDark: boolean): readonly [string, string, string, string, string] {
  return isDark
    ? ['#1E293B', '#0E4429', '#006D32', '#26A641', '#39D353']
    : ['#E2E8F0', '#BBF7D0', '#4ADE80', '#16A34A', '#15803D'];
}

export function PlaylogArchiveDialog({
  open,
  onClose,
  records,
  profile,
  onInspect,
}: PlaylogArchiveDialogProps) {
  const theme = useTheme();
  const isLive = profile?.source === 'live';
  const archive = usePlaylogArchive(profile?.name);
  const { timings } = useSessionTimingCache();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [listMode, setListMode] = useState<'plays' | 'credits'>('plays');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [visibleCreditsCount, setVisibleCreditsCount] = useState(CREDIT_PAGE_STEP);
  const [creditPhotoTarget, setCreditPhotoTarget] = useState<ArcadeCreditGroup | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);

  useBackHandler(open, onClose);

  // Merge live archive with currently loaded live records; use in-memory preview in Demo Mode.
  const entries = useMemo<ArchivedPlayEntry[]>(() => {
    if (!open) return [];
    const liveEntries = records.map(playRecordToArchivedEntry);
    if (!isLive) {
      return mergePlaylogArchiveEntries([], liveEntries);
    }
    return mergePlaylogArchiveEntries(archive.entries, liveEntries);
  }, [open, isLive, archive.entries, records]);

  const heatmap = useMemo(() => buildActivityHeatmap(entries, { weeks: 26 }), [entries]);
  const levelColors = getHeatmapColors(theme.palette.mode === 'dark');

  useEffect(() => {
    if (!open) {
      setSelectedDate(null);
      setQuery('');
      setVisibleCount(PAGE_STEP);
      setVisibleCreditsCount(CREDIT_PAGE_STEP);
      setCreditPhotoTarget(null);
      setConfirmClear(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const el = heatmapScrollRef.current;
      if (el) el.scrollLeft = el.scrollWidth;
    });
    const timer = window.setTimeout(() => {
      const el = heatmapScrollRef.current;
      if (el) el.scrollLeft = el.scrollWidth;
    }, 80);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [open, heatmap.weeks.length]);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
    setVisibleCreditsCount(CREDIT_PAGE_STEP);
  }, [selectedDate, query, listMode]);

  const liveCredits = useMemo(
    () => (open ? groupRecordsByCredit(records) : []),
    [open, records]
  );

  const archivedCredits = useMemo(
    () => (open ? groupArchivedEntriesByCredit(entries) : []),
    [open, entries]
  );

  const filteredCredits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return archivedCredits.filter((credit) => {
      if (selectedDate && credit.dateKey !== selectedDate) return false;
      if (!q) return true;
      return (
        credit.dateLabel.toLowerCase().includes(q) ||
        credit.timeRangeLabel.toLowerCase().includes(q) ||
        credit.tracks.some(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.playedAt.toLowerCase().includes(q) ||
            t.difficulty.toLowerCase().includes(q)
        )
      );
    });
  }, [archivedCredits, selectedDate, query]);

  const resolveBestCreditForPhoto = (credit: ArcadeCreditGroup): ArcadeCreditGroup => {
    if (credit.tracks.length > 0 && liveCredits.length > 0) {
      const liveMatch = findCreditForRecord(liveCredits, credit.tracks[0]);
      if (liveMatch && liveMatch.trackCount >= credit.trackCount) {
        return liveMatch;
      }
    }
    return credit;
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedDate && entry.dateKey !== selectedDate) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.playedAt.toLowerCase().includes(q) ||
        entry.difficulty.toLowerCase().includes(q)
      );
    });
  }, [entries, selectedDate, query]);

  if (!open) return null;

  const visibleEntries = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;
  const visibleCredits = filteredCredits.slice(0, visibleCreditsCount);
  const hasMoreCredits = visibleCreditsCount < filteredCredits.length;
  const monthLabelByWeek = new Map(heatmap.monthLabels.map((m) => [m.weekIndex, m.label]));

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6, pb: 1.25 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <HistoryRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
            Playlog Archive
          </Typography>
          <Chip
            size="small"
            className="mono-num"
            label={isLive ? `${entries.length.toLocaleString()} saved` : 'Demo Preview'}
            sx={{
              height: 22,
              fontSize: '0.68rem',
              fontWeight: 800,
              bgcolor: isLive ? theme.m3.primaryContainer : theme.m3.surfaceContainerHigh,
              color: isLive ? theme.m3.onPrimaryContainer : theme.m3.onSurfaceVariant,
              border: `1px solid ${theme.m3.outlineVariant}`,
            }}
          />
        </Stack>
        <IconButton
          aria-label="Close playlog archive"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ px: { xs: 1.75, sm: 2.5 }, py: 2 }}>
        <Stack spacing={1.75}>
          {/* 4-cell compact activity strip */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 0.75,
            }}
          >
            {[
              { label: 'PLAYS', value: heatmap.totalPlays.toLocaleString() },
              { label: 'DAYS', value: String(heatmap.activeDays) },
              { label: 'STREAK', value: `${heatmap.longestStreak}d` },
              { label: 'BEST DAY', value: heatmap.bestDay ? String(heatmap.bestDay.count) : '0' },
            ].map((stat) => (
              <Box
                key={stat.label}
                sx={{
                  px: { xs: 0.85, sm: 1.25 },
                  py: { xs: 0.85, sm: 1.05 },
                  borderRadius: 2.25,
                  bgcolor: theme.m3.surfaceContainerLow,
                  border: `1px solid ${theme.m3.outlineVariant}`,
                  textAlign: 'center',
                }}
              >
                <Typography
                  variant="caption"
                  color="text.secondary"
                  fontWeight={700}
                  sx={{ fontSize: '0.62rem', display: 'block', lineHeight: 1.2 }}
                >
                  {stat.label}
                </Typography>
                <Typography
                  variant="subtitle1"
                  className="mono-num"
                  fontWeight={900}
                  sx={{ lineHeight: 1.2, mt: 0.2, fontSize: { xs: '0.95rem', sm: '1.05rem' } }}
                >
                  {stat.value}
                </Typography>
              </Box>
            ))}
          </Box>

          {/* Activity Heatmap */}
          <Box
            sx={{
              p: { xs: 1.25, sm: 1.5 },
              borderRadius: 2.5,
              bgcolor: theme.m3.surfaceContainerLow,
              border: `1px solid ${theme.m3.outlineVariant}`,
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              spacing={1}
              sx={{ mb: 1 }}
            >
              <Typography variant="caption" fontWeight={800} color="text.secondary">
                ACTIVITY HEATMAP (26 WEEKS)
              </Typography>
              <Stack direction="row" spacing={0.4} alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem', mr: 0.25 }}>
                  Less
                </Typography>
                {levelColors.map((col, idx) => (
                  <Box
                    key={idx}
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: '2px',
                      bgcolor: col,
                    }}
                  />
                ))}
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem', ml: 0.25 }}>
                  More
                </Typography>
              </Stack>
            </Stack>

            <Box
              ref={heatmapScrollRef}
              sx={{
                overflowX: 'auto',
                pb: 0.5,
              }}
            >
              <Box sx={{ display: 'inline-flex', flexDirection: 'column', gap: 0.5 }}>
                {/* Month header labels */}
                <Box sx={{ display: 'flex', pl: '26px', gap: '3px', height: 14 }}>
                  {heatmap.weeks.map((_, wIdx) => (
                    <Box
                      key={wIdx}
                      sx={{
                        width: 13,
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        color: 'text.secondary',
                        lineHeight: '14px',
                        whiteSpace: 'nowrap',
                        overflow: 'visible',
                      }}
                    >
                      {monthLabelByWeek.get(wIdx) || ''}
                    </Box>
                  ))}
                </Box>

                {/* Weekday labels + 26-week cell columns */}
                <Box sx={{ display: 'flex', gap: '4px' }}>
                  <Box
                    sx={{
                      width: 22,
                      display: 'grid',
                      gridTemplateRows: 'repeat(7, 13px)',
                      rowGap: '3px',
                      alignItems: 'center',
                      fontSize: '0.58rem',
                      fontWeight: 700,
                      color: 'text.secondary',
                      flexShrink: 0,
                    }}
                  >
                    <span />
                    <span>Mon</span>
                    <span />
                    <span>Wed</span>
                    <span />
                    <span>Fri</span>
                    <span />
                  </Box>

                  <Box sx={{ display: 'flex', gap: '3px' }}>
                    {heatmap.weeks.map((week, wIdx) => (
                      <Box
                        key={wIdx}
                        sx={{
                          display: 'grid',
                          gridTemplateRows: 'repeat(7, 13px)',
                          rowGap: '3px',
                        }}
                      >
                        {week.map((cell) => {
                          const isSelected = selectedDate === cell.dateKey;
                          const label = `${cell.dateKey.replace(/-/g, '/')}: ${cell.count} ${
                            cell.count === 1 ? 'play' : 'plays'
                          }`;
                          return (
                            <Tooltip key={cell.dateKey} title={label} enterDelay={180} disableTouchListener>
                              <Box
                                component="button"
                                type="button"
                                disabled={!cell.inRange || cell.count === 0}
                                aria-label={label}
                                onClick={() =>
                                  setSelectedDate((cur) => (cur === cell.dateKey ? null : cell.dateKey))
                                }
                                sx={{
                                  width: 13,
                                  height: 13,
                                  p: 0,
                                  border: isSelected
                                    ? `2px solid ${theme.palette.primary.main}`
                                    : 'none',
                                  borderRadius: '3px',
                                  bgcolor: cell.inRange ? levelColors[cell.level] : 'transparent',
                                  cursor: cell.inRange && cell.count > 0 ? 'pointer' : 'default',
                                  opacity: cell.inRange ? 1 : 0.2,
                                  display: 'block',
                                }}
                              />
                            </Tooltip>
                          );
                        })}
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>

          {/* Compact Search + Selected Date Filter Row */}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField
              size="small"
              placeholder="Search archived plays..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: 1, minWidth: 170 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                  </InputAdornment>
                ),
                endAdornment: query ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      aria-label="Clear archive search"
                      onClick={() => setQuery('')}
                    >
                      <ClearRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              }}
            />

            <ToggleButtonGroup
              size="small"
              exclusive
              value={listMode}
              onChange={(_, v: 'plays' | 'credits' | null) => v && setListMode(v)}
              aria-label="Archive list mode"
              sx={{
                flexShrink: 0,
                '& .MuiToggleButton-root': {
                  py: 0.45,
                  px: 1.0,
                  fontSize: '0.72rem',
                  textTransform: 'none',
                  fontWeight: 700,
                },
              }}
            >
              <ToggleButton value="plays">
                <ViewAgendaRoundedIcon sx={{ fontSize: 15, mr: 0.4 }} />
                Plays
              </ToggleButton>
              <ToggleButton value="credits">
                <LayersRoundedIcon sx={{ fontSize: 15, mr: 0.4 }} />
                Credits
              </ToggleButton>
            </ToggleButtonGroup>

            {selectedDate && (
              <Chip
                size="small"
                color="primary"
                label={`${selectedDate.replace(/-/g, '/')} (${heatmap.countsByDate[selectedDate] || 0})`}
                onDelete={() => setSelectedDate(null)}
                sx={{ fontWeight: 700, borderRadius: 999 }}
              />
            )}

            {isLive && archive.entries.length > 0 && (
              <Button
                size="small"
                color={confirmClear ? 'error' : 'inherit'}
                variant={confirmClear ? 'contained' : 'text'}
                startIcon={<DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => {
                  if (!confirmClear) {
                    setConfirmClear(true);
                    return;
                  }
                  archive.clear();
                  setSelectedDate(null);
                  setConfirmClear(false);
                }}
                sx={{ fontSize: '0.72rem', borderRadius: 999, ml: 'auto' }}
              >
                {confirmClear ? 'Confirm Clear' : 'Clear'}
              </Button>
            )}
          </Stack>

          {/* Archived Plays or Credits List */}
          {listMode === 'credits' ? (
            visibleCredits.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                {entries.length === 0
                  ? 'Live plays will archive automatically each time you sync your recent records.'
                  : 'No archived credits match this filter.'}
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {visibleCredits.map((credit) => {
                  const photoCredit = resolveBestCreditForPhoto(credit);
                  const creditTiming = summarizeSessionTiming(photoCredit.tracks, timings);
                  const hasCreditTiming = creditTiming.loadedCount > 0;
                  return (
                  <Box
                    key={credit.id}
                    sx={{
                      borderRadius: 3,
                      overflow: 'hidden',
                      border: `1px solid ${theme.m3.outlineVariant}`,
                      bgcolor: theme.m3.surfaceContainerLow,
                    }}
                  >
                    <Stack
                      spacing={0.55}
                      sx={{
                        px: 1.25,
                        py: 0.75,
                        bgcolor: theme.m3.surfaceContainer,
                        borderBottom: `1px solid ${theme.m3.outlineVariant}66`,
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={0.8}
                        alignItems="center"
                        justifyContent="space-between"
                      >
                        <Stack
                          direction="row"
                          spacing={0.7}
                          alignItems="center"
                          flexWrap="wrap"
                          useFlexGap
                          sx={{ minWidth: 0 }}
                        >
                          <Typography variant="caption" fontWeight={800} className="mono-num">
                            {credit.dateLabel}
                          </Typography>
                          <Chip
                            size="small"
                            label={`Credit #${credit.creditIndexInDay}`}
                            className="mono-num"
                            sx={{
                              height: 19,
                              fontSize: '0.65rem',
                              fontWeight: 800,
                              bgcolor: theme.m3.secondaryContainer,
                              color: theme.m3.onSecondaryContainer,
                            }}
                          />
                          {credit.timeRangeLabel && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              className="mono-num"
                            >
                              {credit.timeRangeLabel}
                            </Typography>
                          )}
                          <Typography variant="caption" color="text.secondary" className="mono-num">
                            {credit.trackCount} track{credit.trackCount === 1 ? '' : 's'} / Avg{' '}
                            <strong>{credit.avgAchievement.toFixed(2)}%</strong>
                          </Typography>
                        </Stack>

                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<PhotoCameraRoundedIcon sx={{ fontSize: '14px !important' }} />}
                          onClick={() => setCreditPhotoTarget(photoCredit)}
                          sx={{
                            minHeight: 26,
                            px: 1,
                            py: 0.15,
                            fontSize: '0.69rem',
                            fontWeight: 700,
                            borderRadius: 999,
                            flexShrink: 0,
                          }}
                        >
                          Credit Photo
                        </Button>
                      </Stack>

                      {hasCreditTiming && (
                        <Box>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            spacing={0.8}
                            sx={{ mb: 0.25 }}
                          >
                            <Typography
                              variant="caption"
                              fontWeight={800}
                              className="mono-num"
                              sx={{ color: '#0ea5e9', fontSize: '0.66rem' }}
                            >
                              FAST {creditTiming.totalFast.toLocaleString()}
                              {creditTiming.stats.total > 0
                                ? ` (${Math.round(creditTiming.stats.fastPct)}%)`
                                : ''}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={700}
                              className="mono-num"
                              sx={{ fontSize: '0.64rem' }}
                            >
                              {creditTiming.stats.total === 0
                                ? 'Perfect (0 / 0)'
                                : creditTiming.stats.summaryLabel}
                            </Typography>
                            <Typography
                              variant="caption"
                              fontWeight={800}
                              className="mono-num"
                              sx={{ color: '#f43f5e', fontSize: '0.66rem' }}
                            >
                              LATE {creditTiming.totalLate.toLocaleString()}
                              {creditTiming.stats.total > 0
                                ? ` (${Math.round(creditTiming.stats.latePct)}%)`
                                : ''}
                            </Typography>
                          </Stack>
                          <Box
                            sx={{
                              height: 3.5,
                              borderRadius: 999,
                              overflow: 'hidden',
                              display: 'flex',
                              bgcolor: theme.m3.surfaceContainerHigh,
                            }}
                          >
                            {creditTiming.stats.total === 0 ? (
                              <Box sx={{ width: '100%', bgcolor: '#10b981' }} />
                            ) : (
                              <>
                                <Box sx={{ width: `${creditTiming.stats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                                <Box sx={{ width: `${creditTiming.stats.latePct}%`, bgcolor: '#f43f5e' }} />
                              </>
                            )}
                          </Box>
                        </Box>
                      )}
                    </Stack>

                    <Stack divider={<Box sx={{ borderBottom: `1px solid ${theme.m3.outlineVariant}44` }} />}>
                      {photoCredit.tracks.map((track) => {
                        const rankStyle = getRankStyle(track.rank);
                        const trackTiming = resolveRecordTiming(track, timings);
                        return (
                          <ButtonBase
                            key={track.id}
                            onClick={() => onInspect({ kind: 'record', data: track })}
                            sx={{
                              width: '100%',
                              textAlign: 'left',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1.0,
                              px: 1.15,
                              py: 0.75,
                              transition: 'background-color 120ms ease',
                              '&:hover': {
                                bgcolor: theme.m3.surfaceContainerHigh,
                              },
                            }}
                          >
                            <Chip
                              size="small"
                              label={formatTrackLabel(track.trackNumber).replace('TRACK ', 'T')}
                              className="mono-num"
                              sx={{
                                height: 20,
                                fontSize: '0.64rem',
                                fontWeight: 800,
                                bgcolor: theme.m3.surfaceContainerHighest,
                                flexShrink: 0,
                              }}
                            />
                            <SongArtThumb
                              title={track.title}
                              difficulty={track.chartType === 'UTAGE' ? 'Utage' : track.difficulty}
                              jacketUrl={track.jacketUrl}
                              size={34}
                            />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={700} noWrap sx={{ lineHeight: 1.25 }}>
                                {track.title}
                              </Typography>
                              <Stack
                                direction="row"
                                spacing={0.5}
                                alignItems="center"
                                flexWrap="wrap"
                                useFlexGap
                                sx={{ mt: 0.2 }}
                              >
                                <DifficultyPill
                                  difficulty={track.chartType === 'UTAGE' ? 'Utage' : track.difficulty}
                                  level={track.level !== '—' ? track.level : undefined}
                                />
                                <ChartTypeBadge chartType={track.chartType} utageType={track.utageType} />
                                {trackTiming && (
                                  <Typography
                                    variant="caption"
                                    className="mono-num"
                                    fontWeight={700}
                                    sx={{ fontSize: '0.66rem' }}
                                  >
                                    <Box component="span" sx={{ color: '#0ea5e9' }}>
                                      FAST {trackTiming.fastCount}
                                    </Box>
                                    <Box component="span" sx={{ color: 'text.secondary' }}>
                                      {' / '}
                                    </Box>
                                    <Box component="span" sx={{ color: '#f43f5e' }}>
                                      LATE {trackTiming.lateCount}
                                    </Box>
                                  </Typography>
                                )}
                              </Stack>
                            </Box>
                            <Stack alignItems="flex-end" spacing={0.2} sx={{ flexShrink: 0 }}>
                              <Typography variant="body2" className="mono-num" fontWeight={800}>
                                {track.achievement.toFixed(4)}%
                              </Typography>
                              <Box
                                className="mono-num"
                                sx={{
                                  px: 0.65,
                                  py: '1px',
                                  borderRadius: 0.85,
                                  background: rankStyle.bg,
                                  color: rankStyle.color,
                                  fontSize: '0.62rem',
                                  fontWeight: 900,
                                  lineHeight: 1.25,
                                }}
                              >
                                {track.rank}
                              </Box>
                            </Stack>
                          </ButtonBase>
                        );
                      })}
                    </Stack>
                  </Box>
                  );
                })}

                {hasMoreCredits && (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => setVisibleCreditsCount((c) => c + CREDIT_PAGE_STEP)}
                    sx={{ alignSelf: 'center', borderRadius: 999, mt: 0.5 }}
                  >
                    Show more ({filteredCredits.length - visibleCreditsCount} credits remaining)
                  </Button>
                )}
              </Stack>
            )
          ) : visibleEntries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
              {entries.length === 0
                ? 'Live plays will archive automatically each time you sync your recent records.'
                : 'No archived plays match this filter.'}
            </Typography>
          ) : (
            <Stack spacing={0.75}>
              {visibleEntries.map((entry) => {
                const rankStyle = getRankStyle(entry.rank);
                const entryRecord = archivedEntryToPlayRecord(entry);
                const entryTiming = resolveRecordTiming(entryRecord, timings);
                return (
                  <ButtonBase
                    key={entry.key}
                    onClick={() => onInspect({ kind: 'record', data: entryRecord })}
                    sx={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.1,
                      px: 1.1,
                      py: 0.8,
                      borderRadius: 2,
                      bgcolor: theme.m3.surfaceContainerLow,
                      border: `1px solid ${theme.m3.outlineVariant}`,
                      transition: 'border-color 120ms ease, background-color 120ms ease',
                      '&:hover': {
                        borderColor: theme.palette.primary.main,
                        bgcolor: theme.m3.surfaceContainerHigh,
                      },
                    }}
                  >
                    <SongArtThumb
                      title={entry.title}
                      difficulty={entry.chartType === 'UTAGE' ? 'Utage' : entry.difficulty}
                      jacketUrl={entry.jacketUrl}
                      size={36}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} noWrap sx={{ lineHeight: 1.25 }}>
                        {entry.title}
                      </Typography>
                      <Stack
                        direction="row"
                        spacing={0.5}
                        alignItems="center"
                        flexWrap="wrap"
                        useFlexGap
                        sx={{ mt: 0.2 }}
                      >
                        <DifficultyPill
                          difficulty={entry.chartType === 'UTAGE' ? 'Utage' : entry.difficulty}
                          level={entry.level !== '—' ? entry.level : undefined}
                        />
                        <ChartTypeBadge chartType={entry.chartType} utageType={entry.utageType} />
                        <Typography
                          variant="caption"
                          className="mono-num"
                          color="text.secondary"
                          sx={{ fontSize: '0.68rem' }}
                        >
                          {entry.playedAt}
                        </Typography>
                        {entryTiming && (
                          <Typography
                            variant="caption"
                            className="mono-num"
                            fontWeight={700}
                            sx={{ fontSize: '0.66rem' }}
                          >
                            <Box component="span" sx={{ color: '#0ea5e9' }}>
                              FAST {entryTiming.fastCount}
                            </Box>
                            <Box component="span" sx={{ color: 'text.secondary' }}>
                              {' / '}
                            </Box>
                            <Box component="span" sx={{ color: '#f43f5e' }}>
                              LATE {entryTiming.lateCount}
                            </Box>
                          </Typography>
                        )}
                      </Stack>
                    </Box>

                    <Stack alignItems="flex-end" spacing={0.25} sx={{ flexShrink: 0 }}>
                      <Typography variant="body2" className="mono-num" fontWeight={800}>
                        {entry.achievement.toFixed(4)}%
                      </Typography>
                      <Box
                        className="mono-num"
                        sx={{
                          px: 0.65,
                          py: '1px',
                          borderRadius: 0.85,
                          background: rankStyle.bg,
                          color: rankStyle.color,
                          fontSize: '0.62rem',
                          fontWeight: 900,
                          lineHeight: 1.25,
                        }}
                      >
                        {entry.rank}
                      </Box>
                    </Stack>
                  </ButtonBase>
                );
              })}

              {hasMore && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
                  sx={{ alignSelf: 'center', borderRadius: 999, mt: 0.5 }}
                >
                  Show more ({filtered.length - visibleCount} remaining)
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </DialogContent>

      <CreditPhotoDialog
        credit={creditPhotoTarget}
        profile={profile}
        onClose={() => setCreditPhotoTarget(null)}
      />
    </Dialog>
  );
}
