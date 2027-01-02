import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ViewAgendaRoundedIcon from '@mui/icons-material/ViewAgendaRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import type { PlayerProfile, PlayRecord } from '../types/maimai';
import {
  ChartTypeBadge,
  DifficultyPill,
  ScoreBadges,
  SongArtThumb,
} from '../components/RatingBadge';
import type { InspectableItem } from '../components/ScoreDetailSheet';
import { MarqueeText } from '../components/MarqueeText';
import { SessionRecapDialog } from '../components/SessionRecapDialog';
import { CreditPhotoDialog } from '../components/CreditPhotoDialog';
import { PlaylogArchiveDialog } from '../components/PlaylogArchiveDialog';
import { groupRecordsBySession, type ArcadeSessionGroup } from '../utils/levelFilter';
import {
  formatTrackLabel,
  groupCreditsByDate,
  groupRecordsByCredit,
  type ArcadeCreditGroup,
} from '../utils/creditGrouping';
import {
  analyzeTimingOffset,
  computeFastLateStats,
  resolveRecordTiming,
  summarizeSessionTiming,
  useSessionTimingCache,
} from '../utils/sessionTimingCache';
import { maimaiApi } from '../services/api';
import { useBackHandler } from '../native/backNavigation';

interface RecordsPageProps {
  records: PlayRecord[];
  profile?: PlayerProfile | null;
  onInspect: (item: InspectableItem) => void;
}

export function RecordsPage({ records, profile, onInspect }: RecordsPageProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<'all' | 'new' | 'sss' | 'fc'>('all');
  const [viewMode, setViewMode] = useState<'sessions' | 'flat'>('sessions');
  const [recapSession, setRecapSession] = useState<ArcadeSessionGroup | null>(null);
  const [creditPhotoTarget, setCreditPhotoTarget] = useState<ArcadeCreditGroup | null>(null);
  const [loadingTimingKey, setLoadingTimingKey] = useState<string | null>(null);
  const [timingProgress, setTimingProgress] = useState<{ done: number; total: number } | null>(null);
  const [timingNotice, setTimingNotice] = useState<string | null>(null);
  const [offsetDialogOpen, setOffsetDialogOpen] = useState<boolean>(false);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState<boolean>(false);
  const [analyzerScope, setAnalyzerScope] = useState<'latest' | 'all'>('latest');
  const [excludeLowAcc, setExcludeLowAcc] = useState<boolean>(true);
  const cancelTimingRef = useRef(false);
  const { timings, save: saveTiming } = useSessionTimingCache();

  useBackHandler(offsetDialogOpen, () => setOffsetDialogOpen(false));

  const handleLoadRecordsTiming = async (taskKey: string, targetRecords: PlayRecord[]) => {
    if (loadingTimingKey === taskKey) {
      cancelTimingRef.current = true;
      return;
    }
    const missing = targetRecords.filter(
      (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
    );
    if (missing.length === 0) return;

    cancelTimingRef.current = false;
    setTimingNotice(null);
    setLoadingTimingKey(taskKey);
    setTimingProgress({ done: 0, total: missing.length });

    let savedCount = 0;
    try {
      for (let i = 0; i < missing.length; i++) {
        if (cancelTimingRef.current) break;
        const rec = missing[i];
        try {
          const detail = await maimaiApi.getRecordDetail(rec.idx!);
          if (typeof detail.fastCount === 'number' && typeof detail.lateCount === 'number') {
            saveTiming(rec, detail);
            savedCount += 1;
          }
        } catch {
          // continue remaining tracks on individual detail failure
        }
        setTimingProgress({ done: i + 1, total: missing.length });
        if (i < missing.length - 1 && !cancelTimingRef.current) {
          await new Promise((res) => window.setTimeout(res, 350));
        }
      }
      if (!cancelTimingRef.current && savedCount === 0) {
        setTimingNotice(
          'No FAST/LATE counts were returned by SEGA NET for these tracks. Make sure FAST/LATE display is enabled on your cabinet options.'
        );
      }
    } finally {
      setLoadingTimingKey(null);
      setTimingProgress(null);
    }
  };

  const handleLoadSessionTiming = (session: ArcadeSessionGroup) =>
    handleLoadRecordsTiming(session.dateKey, session.records);

  const allSessions = useMemo(() => groupRecordsBySession(records), [records]);
  const latestSession = allSessions[0] || null;
  const analyzerRecords = useMemo(
    () => (analyzerScope === 'latest' && latestSession ? latestSession.records : records),
    [analyzerScope, latestSession, records]
  );
  const offsetAnalysis = useMemo(
    () => analyzeTimingOffset(analyzerRecords, timings, { excludeLowAccuracy: excludeLowAcc }),
    [analyzerRecords, timings, excludeLowAcc]
  );
  const analyzerTimingSummary = useMemo(
    () => summarizeSessionTiming(analyzerRecords, timings),
    [analyzerRecords, timings]
  );
  const latestMissingCount = useMemo(
    () =>
      latestSession
        ? latestSession.records.filter((r) => Boolean(r.idx) && !resolveRecordTiming(r, timings))
            .length
        : 0,
    [latestSession, timings]
  );

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (filter === 'new') return r.isNewRecord;
      if (filter === 'sss') return r.achievement >= 100.0;
      if (filter === 'fc') return Boolean(r.fc);
      return true;
    });
  }, [records, filter]);

  const sessions = useMemo(() => groupRecordsBySession(filtered), [filtered]);
  const allCredits = useMemo(() => groupRecordsByCredit(records), [records]);
  const creditsByDate = useMemo(() => groupCreditsByDate(allCredits), [allCredits]);
  const visibleRecordIds = useMemo(() => new Set(filtered.map((r) => r.id)), [filtered]);

  const renderRecordCard = (rec: PlayRecord) => {
    const recTiming = resolveRecordTiming(rec, timings);
    const recFlStats = recTiming
      ? computeFastLateStats(recTiming.fastCount, recTiming.lateCount)
      : null;

    return (
    <Grid key={rec.id} size={{ xs: 12, md: 6 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => onInspect({ kind: 'record', data: rec })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onInspect({ kind: 'record', data: rec });
        }}
        sx={{
          cursor: 'pointer',
          transition: 'transform 140ms ease, border-color 140ms ease',
          '&:hover': {
            transform: 'translateY(-2px)',
            borderColor: theme.palette.primary.main,
          },
        }}
      >
        <CardContent sx={{ p: 2.2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
            <Stack direction="row" spacing={0.8} alignItems="center">
              <Chip
                size="small"
                label={formatTrackLabel(rec.trackNumber)}
                className="mono-num"
                sx={{
                  height: 20,
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  bgcolor: theme.m3.surfaceContainerHighest,
                }}
              />
              <Typography variant="caption" color="text.secondary" className="mono-num">
                {rec.playedAt}
              </Typography>
            </Stack>

            <Stack direction="row" spacing={0.8} alignItems="center">
              {rec.isNewRecord && (
                <Chip
                  size="small"
                  label="NEW RECORD"
                  sx={{
                    height: 20,
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    bgcolor: '#ef4444',
                    color: '#fff',
                  }}
                />
              )}
              {rec.ratingDelta && rec.ratingDelta > 0 ? (
                <Chip
                  size="small"
                  label={`+${rec.ratingDelta} RT`}
                  className="mono-num"
                  sx={{
                    height: 20,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    bgcolor: 'rgba(22, 163, 74, 0.16)',
                    color: 'success.main',
                  }}
                />
              ) : null}
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1.8} alignItems="center">
            <SongArtThumb
              title={rec.title}
              difficulty={rec.chartType === 'UTAGE' ? 'Utage' : rec.difficulty}
              jacketUrl={rec.jacketUrl}
              size={58}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <MarqueeText variant="subtitle1" fontWeight={800}>
                {rec.title}
              </MarqueeText>
              <Stack direction="row" spacing={0.7} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                <DifficultyPill
                  difficulty={rec.chartType === 'UTAGE' ? 'Utage' : rec.difficulty}
                  level={rec.level !== '—' ? rec.level : undefined}
                />
                <ChartTypeBadge chartType={rec.chartType} utageType={rec.utageType} />
                {rec.chartType !== 'UTAGE' && rec.level !== '—' && (
                  <Typography variant="caption" color="text.secondary" className="mono-num">
                    CC {rec.levelValue.toFixed(1)}
                  </Typography>
                )}
                {recFlStats && (
                  <Typography variant="caption" className="mono-num" fontWeight={700}>
                    <Box component="span" sx={{ color: '#0ea5e9' }}>
                      FAST {recFlStats.fast}
                    </Box>
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      {' / '}
                    </Box>
                    <Box component="span" sx={{ color: '#f43f5e' }}>
                      LATE {recFlStats.late}
                    </Box>
                  </Typography>
                )}
              </Stack>
            </Box>

            <Box textAlign="right" sx={{ flexShrink: 0 }}>
              <Typography variant="h6" className="mono-num" fontWeight={800}>
                {rec.achievement.toFixed(4)}%
              </Typography>
              <Typography variant="caption" className="mono-num" color="text.secondary">
                DX {rec.dxScore.toLocaleString()}
              </Typography>
            </Box>
          </Stack>

          <Box
            sx={{ mt: 1.4, pt: 1.1, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}
          >
            <ScoreBadges
              rank={rec.rank}
              fc={rec.fc}
              fs={rec.fs}
              dxStars={rec.dxStars}
            />
          </Box>
        </CardContent>
      </Card>
    </Grid>
    );
  };

  return (
    <Stack spacing={1.5}>
      {/* Compact Top Control Bar: filter chips + view toggle + on-demand Offset button */}
      <Stack spacing={1}>
        <Stack
          direction="row"
          spacing={0.75}
          alignItems="center"
          sx={{
            flexWrap: { xs: 'nowrap', sm: 'wrap' },
            overflowX: { xs: 'auto', sm: 'visible' },
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            '& > *': { flexShrink: 0 },
          }}
        >
          {[
            { id: 'all', label: `All (${records.length})` },
            { id: 'new', label: 'New Records' },
            { id: 'sss', label: 'SSS / SSS+' },
            { id: 'fc', label: 'FC / AP' },
          ].map((opt) => (
            <Chip
              key={opt.id}
              size="small"
              label={opt.label}
              onClick={() => setFilter(opt.id as typeof filter)}
              sx={{
                height: 30,
                borderRadius: 999,
                fontWeight: 700,
                bgcolor:
                  filter === opt.id
                    ? theme.m3.primaryContainer
                    : theme.m3.surfaceContainerHigh,
                color:
                  filter === opt.id
                    ? theme.m3.onPrimaryContainer
                    : theme.m3.onSurfaceVariant,
              }}
            />
          ))}
        </Stack>

        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          spacing={0.75}
        >
          <ToggleButtonGroup
            size="small"
            exclusive
            value={viewMode}
            onChange={(_, v: 'sessions' | 'flat' | null) => v && setViewMode(v)}
            aria-label="Recent plays view mode"
            sx={{
              flexShrink: 0,
              '& .MuiToggleButton-root': {
                py: 0.45,
                px: { xs: 0.85, sm: 1.15 },
                fontSize: { xs: '0.72rem', sm: '0.76rem' },
                textTransform: 'none',
                fontWeight: 700,
              },
            }}
          >
            <ToggleButton value="sessions">
              <CalendarMonthRoundedIcon sx={{ fontSize: 15, mr: 0.4 }} />
              Sessions
            </ToggleButton>
            <ToggleButton value="flat">
              <ViewAgendaRoundedIcon sx={{ fontSize: 15, mr: 0.4 }} />
              Flat
            </ToggleButton>
          </ToggleButtonGroup>

          <Stack direction="row" spacing={0.65} alignItems="center" sx={{ flexShrink: 0 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<HistoryRoundedIcon sx={{ fontSize: '15px !important' }} />}
              onClick={() => setArchiveDialogOpen(true)}
              sx={{
                minHeight: 32,
                minWidth: 0,
                px: { xs: 1.0, sm: 1.25 },
                borderRadius: 999,
                fontSize: { xs: '0.72rem', sm: '0.74rem' },
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              Archive
            </Button>

            {records.length > 0 && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<TuneRoundedIcon sx={{ fontSize: '15px !important' }} />}
                onClick={() => setOffsetDialogOpen(true)}
                className="mono-num"
                sx={{
                  minHeight: 32,
                  minWidth: 0,
                  px: { xs: 1.0, sm: 1.3 },
                  borderRadius: 999,
                  fontSize: { xs: '0.72rem', sm: '0.74rem' },
                  fontWeight: 700,
                  flexShrink: 0,
                  ...(offsetAnalysis.confidence !== 'none'
                    ? {
                        borderColor:
                          offsetAnalysis.delta === 0
                            ? 'success.main'
                            : offsetAnalysis.delta > 0
                              ? '#f43f5e'
                              : '#0ea5e9',
                        color:
                          offsetAnalysis.delta === 0
                            ? 'success.main'
                            : offsetAnalysis.delta > 0
                              ? '#f43f5e'
                              : '#0ea5e9',
                      }
                    : {}),
                }}
              >
                {offsetAnalysis.confidence !== 'none'
                  ? `Offset: ${offsetAnalysis.deltaLabel}`
                  : 'Offset'}
              </Button>
            )}
          </Stack>
        </Stack>
      </Stack>

      {timingNotice && (
        <Alert severity="info" onClose={() => setTimingNotice(null)} sx={{ borderRadius: 4 }}>
          {timingNotice}
        </Alert>
      )}

      {viewMode === 'sessions' ? (
        <Stack spacing={2}>
          {sessions.map((session) => {
            const timingSummary = summarizeSessionTiming(session.records, timings);
            const missingTimingCount = session.records.filter(
              (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
            ).length;
            const isLoadingThis = loadingTimingKey === session.dateKey;
            const hasTimingData = timingSummary.loadedCount > 0;

            return (
              <Stack key={session.dateKey} spacing={1.2}>
                <Card sx={{ bgcolor: theme.m3.surfaceContainerLow }}>
                  <CardContent sx={{ py: 1.15, px: 1.6, '&:last-child': { pb: 1.15 } }}>
                    <Stack spacing={0.7}>
                      {/* Line 1: Date + play count on left, compact Timing / Recap actions on right */}
                      <Stack
                        direction="row"
                        spacing={0.8}
                        alignItems="center"
                        justifyContent="space-between"
                      >
                        <Stack direction="row" spacing={0.7} alignItems="center" sx={{ minWidth: 0 }}>
                          <CalendarMonthRoundedIcon sx={{ fontSize: 16, color: 'primary.main', flexShrink: 0 }} />
                          <Typography variant="subtitle2" fontWeight={800} className="mono-num" noWrap>
                            {session.label}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" fontWeight={700} className="mono-num" noWrap>
                            ({session.playCount})
                          </Typography>
                          {session.newRecordCount > 0 && (
                            <Chip
                              size="small"
                              label={`${session.newRecordCount} NEW`}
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

                        <Stack direction="row" spacing={0.6} alignItems="center" sx={{ flexShrink: 0 }}>
                          {missingTimingCount > 0 && (
                            <Button
                              size="small"
                              variant={isLoadingThis ? 'contained' : 'outlined'}
                              color={isLoadingThis ? 'warning' : 'primary'}
                              disabled={Boolean(loadingTimingKey && !isLoadingThis)}
                              startIcon={
                                isLoadingThis ? (
                                  <CircularProgress size={12} color="inherit" />
                                ) : (
                                  <SpeedRoundedIcon sx={{ fontSize: '14px !important' }} />
                                )
                              }
                              onClick={() => void handleLoadSessionTiming(session)}
                              sx={{ minHeight: 27, px: 1, py: 0.2, fontSize: '0.7rem', borderRadius: 999 }}
                            >
                              {isLoadingThis && timingProgress
                                ? `${timingProgress.done}/${timingProgress.total}`
                                : `Timing (${missingTimingCount})`}
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ImageRoundedIcon sx={{ fontSize: '14px !important' }} />}
                            onClick={() => setRecapSession(session)}
                            sx={{ minHeight: 27, px: 1, py: 0.2, fontSize: '0.7rem', borderRadius: 999 }}
                          >
                            Recap
                          </Button>
                        </Stack>
                      </Stack>

                      {/* Line 2: Compact session stats + single-line Fast/Late summary bar */}
                      <Typography variant="caption" color="text.secondary" className="mono-num" noWrap>
                        Avg <strong>{session.avgAchievement.toFixed(2)}%</strong> / SSS {session.sssCount} / FC {session.fcCount} / AP {session.apCount}
                      </Typography>

                      {hasTimingData && (
                        <Box>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            spacing={0.8}
                            sx={{ mb: 0.35 }}
                          >
                            <Typography
                              variant="caption"
                              fontWeight={800}
                              className="mono-num"
                              noWrap
                              sx={{ color: '#0ea5e9', fontSize: '0.7rem' }}
                            >
                              F {timingSummary.totalFast.toLocaleString()}
                              {timingSummary.stats.total > 0
                                ? ` (${Math.round(timingSummary.stats.fastPct)}%)`
                                : ''}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={700}
                              className="mono-num"
                              noWrap
                              sx={{ fontSize: '0.68rem' }}
                            >
                              {timingSummary.stats.ratioText}
                              {timingSummary.loadedCount < timingSummary.totalCount
                                ? ` (${timingSummary.loadedCount}/${timingSummary.totalCount})`
                                : ''}
                            </Typography>
                            <Typography
                              variant="caption"
                              fontWeight={800}
                              className="mono-num"
                              noWrap
                              sx={{ color: '#f43f5e', fontSize: '0.7rem' }}
                            >
                              L {timingSummary.totalLate.toLocaleString()}
                              {timingSummary.stats.total > 0
                                ? ` (${Math.round(timingSummary.stats.latePct)}%)`
                                : ''}
                            </Typography>
                          </Stack>
                          <Box
                            sx={{
                              height: 5,
                              borderRadius: 999,
                              overflow: 'hidden',
                              display: 'flex',
                              bgcolor: theme.m3.surfaceContainerHigh,
                            }}
                          >
                            <Box sx={{ width: `${timingSummary.stats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                            <Box sx={{ width: `${timingSummary.stats.latePct}%`, bgcolor: '#f43f5e' }} />
                          </Box>
                        </Box>
                      )}
                    </Stack>
                  </CardContent>
                </Card>

                {(() => {
                  const dayCredits = (creditsByDate.get(session.dateKey) || [])
                    .map((credit) => ({
                      credit,
                      visibleTracks: [...credit.tracks]
                        .reverse()
                        .filter((r) => visibleRecordIds.has(r.id)),
                    }))
                    .filter((entry) => entry.visibleTracks.length > 0);

                  if (dayCredits.length === 0) {
                    return (
                      <Grid container spacing={1.5}>
                        {session.records.map(renderRecordCard)}
                      </Grid>
                    );
                  }

                  return (
                    <Stack spacing={1.4}>
                      {dayCredits.map(({ credit, visibleTracks }) => {
                        const creditTiming = summarizeSessionTiming(credit.tracks, timings);
                        const creditMissingTiming = credit.tracks.filter(
                          (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
                        ).length;
                        const isLoadingThisCredit = loadingTimingKey === credit.id;
                        const hasCreditTiming = creditTiming.loadedCount > 0;

                        return (
                        <Stack key={credit.id} spacing={1}>
                          <Stack
                            spacing={0.65}
                            sx={{
                              px: 1.3,
                              py: 0.7,
                              borderRadius: 3,
                              bgcolor: theme.m3.surfaceContainer,
                              border: `1px solid ${theme.m3.outlineVariant}44`,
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
                                spacing={0.75}
                                alignItems="center"
                                sx={{ minWidth: 0, flexWrap: 'wrap' }}
                                useFlexGap
                              >
                                <Chip
                                  size="small"
                                  label={`Credit #${credit.creditIndexInDay}`}
                                  className="mono-num"
                                  sx={{
                                    height: 20,
                                    fontSize: '0.68rem',
                                    fontWeight: 800,
                                    bgcolor: theme.m3.secondaryContainer,
                                    color: theme.m3.onSecondaryContainer,
                                  }}
                                />
                                {credit.timeRangeLabel && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    fontWeight={700}
                                    className="mono-num"
                                    noWrap
                                  >
                                    {credit.timeRangeLabel}
                                  </Typography>
                                )}
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  className="mono-num"
                                  noWrap
                                >
                                  {credit.trackCount} track{credit.trackCount === 1 ? '' : 's'} / Avg{' '}
                                  <strong>{credit.avgAchievement.toFixed(2)}%</strong>
                                </Typography>
                              </Stack>

                              <Stack direction="row" spacing={0.55} alignItems="center" sx={{ flexShrink: 0 }}>
                                {creditMissingTiming > 0 && (
                                  <Button
                                    size="small"
                                    variant={isLoadingThisCredit ? 'contained' : 'outlined'}
                                    color={isLoadingThisCredit ? 'warning' : 'primary'}
                                    disabled={Boolean(loadingTimingKey && !isLoadingThisCredit)}
                                    startIcon={
                                      isLoadingThisCredit ? (
                                        <CircularProgress size={11} color="inherit" />
                                      ) : (
                                        <SpeedRoundedIcon sx={{ fontSize: '13px !important' }} />
                                      )
                                    }
                                    onClick={() => void handleLoadRecordsTiming(credit.id, credit.tracks)}
                                    sx={{
                                      minHeight: 26,
                                      px: 0.9,
                                      py: 0.15,
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      borderRadius: 999,
                                    }}
                                  >
                                    {isLoadingThisCredit && timingProgress
                                      ? `${timingProgress.done}/${timingProgress.total}`
                                      : `Timing (${creditMissingTiming})`}
                                  </Button>
                                )}
                                <Button
                                  size="small"
                                  variant="outlined"
                                  startIcon={<PhotoCameraRoundedIcon sx={{ fontSize: '14px !important' }} />}
                                  onClick={() => setCreditPhotoTarget(credit)}
                                  sx={{
                                    minHeight: 26,
                                    px: 1,
                                    py: 0.15,
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    borderRadius: 999,
                                  }}
                                >
                                  Credit Photo
                                </Button>
                              </Stack>
                            </Stack>

                            {hasCreditTiming && (
                              <Box>
                                <Stack
                                  direction="row"
                                  justifyContent="space-between"
                                  alignItems="center"
                                  spacing={0.8}
                                  sx={{ mb: 0.3 }}
                                >
                                  <Typography
                                    variant="caption"
                                    fontWeight={800}
                                    className="mono-num"
                                    noWrap
                                    sx={{ color: '#0ea5e9', fontSize: '0.68rem' }}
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
                                    noWrap
                                    sx={{ fontSize: '0.66rem' }}
                                  >
                                    {creditTiming.stats.total === 0
                                      ? 'Perfect (0 / 0)'
                                      : creditTiming.stats.summaryLabel}
                                    {creditTiming.loadedCount < creditTiming.totalCount
                                      ? ` (${creditTiming.loadedCount}/${creditTiming.totalCount})`
                                      : ''}
                                  </Typography>
                                  <Typography
                                    variant="caption"
                                    fontWeight={800}
                                    className="mono-num"
                                    noWrap
                                    sx={{ color: '#f43f5e', fontSize: '0.68rem' }}
                                  >
                                    LATE {creditTiming.totalLate.toLocaleString()}
                                    {creditTiming.stats.total > 0
                                      ? ` (${Math.round(creditTiming.stats.latePct)}%)`
                                      : ''}
                                  </Typography>
                                </Stack>
                                <Box
                                  sx={{
                                    height: 4,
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

                          <Grid container spacing={1.5}>
                            {visibleTracks.map(renderRecordCard)}
                          </Grid>
                        </Stack>
                        );
                      })}
                    </Stack>
                  );
                })()}
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Grid container spacing={1.5}>
          {filtered.map(renderRecordCard)}
        </Grid>
      )}

      {/* On-Demand Offset Analyzer Dialog */}
      <Dialog
        open={offsetDialogOpen}
        onClose={() => setOffsetDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ pb: 1, pr: 1.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={0.8} alignItems="center">
              <TuneRoundedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle1" fontWeight={800}>
                Offset Analyzer
              </Typography>
            </Stack>
            <IconButton
              size="small"
              aria-label="Close offset analyzer"
              onClick={() => setOffsetDialogOpen(false)}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: '4px !important', pb: 2.5 }}>
          <Stack spacing={1.6}>
            <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                clickable
                label="Latest Session"
                onClick={() => setAnalyzerScope('latest')}
                sx={{
                  height: 26,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  borderRadius: 999,
                  bgcolor:
                    analyzerScope === 'latest'
                      ? theme.m3.primaryContainer
                      : theme.m3.surfaceContainerHigh,
                  color:
                    analyzerScope === 'latest'
                      ? theme.m3.onPrimaryContainer
                      : theme.m3.onSurfaceVariant,
                }}
              />
              <Chip
                size="small"
                clickable
                label="All Loaded"
                onClick={() => setAnalyzerScope('all')}
                sx={{
                  height: 26,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  borderRadius: 999,
                  bgcolor:
                    analyzerScope === 'all'
                      ? theme.m3.primaryContainer
                      : theme.m3.surfaceContainerHigh,
                  color:
                    analyzerScope === 'all'
                      ? theme.m3.onPrimaryContainer
                      : theme.m3.onSurfaceVariant,
                }}
              />
              <Chip
                size="small"
                clickable
                label="Exclude <97%"
                onClick={() => setExcludeLowAcc((v) => !v)}
                sx={{
                  height: 26,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  borderRadius: 999,
                  bgcolor: excludeLowAcc
                    ? theme.m3.secondaryContainer
                    : theme.m3.surfaceContainerHigh,
                  color: excludeLowAcc
                    ? theme.m3.onSecondaryContainer
                    : theme.m3.onSurfaceVariant,
                }}
              />
            </Stack>

            {offsetAnalysis.confidence === 'none' ? (
              <Stack spacing={1.2}>
                <Typography variant="body2" color="text.secondary">
                  {offsetAnalysis.hint}
                </Typography>
                {latestSession && latestMissingCount > 0 && (
                  <Button
                    size="small"
                    variant={loadingTimingKey === latestSession.dateKey ? 'contained' : 'outlined'}
                    color={loadingTimingKey === latestSession.dateKey ? 'warning' : 'primary'}
                    disabled={Boolean(loadingTimingKey && loadingTimingKey !== latestSession.dateKey)}
                    startIcon={
                      loadingTimingKey === latestSession.dateKey ? (
                        <CircularProgress size={13} color="inherit" />
                      ) : (
                        <SpeedRoundedIcon sx={{ fontSize: '15px !important' }} />
                      )
                    }
                    onClick={() => void handleLoadSessionTiming(latestSession)}
                    sx={{ alignSelf: 'flex-start', borderRadius: 999 }}
                  >
                    {loadingTimingKey === latestSession.dateKey && timingProgress
                      ? `Stop (${timingProgress.done}/${timingProgress.total})`
                      : `Load Latest Timing (${latestMissingCount})`}
                  </Button>
                )}
              </Stack>
            ) : (
              <>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: 3.5,
                    bgcolor: theme.m3.surfaceContainerLow,
                    border: `1px solid ${theme.m3.outlineVariant}55`,
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                    <Chip
                      size="small"
                      className="mono-num"
                      label={offsetAnalysis.headline}
                      sx={{
                        height: 24,
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        bgcolor:
                          offsetAnalysis.delta === 0
                            ? 'rgba(22, 163, 74, 0.16)'
                            : offsetAnalysis.delta > 0
                              ? 'rgba(244, 63, 94, 0.16)'
                              : 'rgba(14, 165, 233, 0.16)',
                        color:
                          offsetAnalysis.delta === 0
                            ? 'success.main'
                            : offsetAnalysis.delta > 0
                              ? '#f43f5e'
                              : '#0ea5e9',
                      }}
                    />
                    <Typography variant="caption" color="text.secondary" className="mono-num">
                      {offsetAnalysis.trackCount} play{offsetAnalysis.trackCount === 1 ? '' : 's'}
                      {offsetAnalysis.excludedCount > 0
                        ? ` (${offsetAnalysis.excludedCount} <97% skipped)`
                        : ''}
                    </Typography>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 0.45 }}>
                    <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#0ea5e9' }}>
                      FAST {offsetAnalysis.stats.fast.toLocaleString()}
                      {offsetAnalysis.stats.total > 0
                        ? ` (${Math.round(offsetAnalysis.stats.fastPct)}%)`
                        : ''}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" fontWeight={700} className="mono-num">
                      {offsetAnalysis.stats.summaryLabel}
                    </Typography>
                    <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#f43f5e' }}>
                      LATE {offsetAnalysis.stats.late.toLocaleString()}
                      {offsetAnalysis.stats.total > 0
                        ? ` (${Math.round(offsetAnalysis.stats.latePct)}%)`
                        : ''}
                    </Typography>
                  </Stack>
                  <Box
                    sx={{
                      height: 8,
                      borderRadius: 999,
                      overflow: 'hidden',
                      display: 'flex',
                      bgcolor: theme.m3.surfaceContainerHigh,
                    }}
                  >
                    <Box sx={{ width: `${offsetAnalysis.stats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                    <Box sx={{ width: `${offsetAnalysis.stats.latePct}%`, bgcolor: '#f43f5e' }} />
                  </Box>

                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                    {offsetAnalysis.hint}
                  </Typography>
                </Box>

                {analyzerTimingSummary.tracks.length >= 2 && (
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700} display="block" sx={{ mb: 0.6 }}>
                      Per-Track Trend (oldest to newest)
                    </Typography>
                    <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
                      {analyzerTimingSummary.tracks.map((pt) => (
                        <Tooltip
                          key={pt.id}
                          title={`${pt.title}: FAST ${pt.fast} / LATE ${pt.late} (${Math.round(pt.fastPct)}% Fast)`}
                        >
                          <Box
                            sx={{
                              flex: '1 1 18px',
                              maxWidth: 32,
                              height: 7,
                              borderRadius: 999,
                              overflow: 'hidden',
                              display: 'flex',
                              bgcolor: theme.m3.surfaceContainerHigh,
                            }}
                          >
                            <Box sx={{ width: `${pt.fastPct}%`, bgcolor: '#0ea5e9' }} />
                            <Box sx={{ width: `${100 - pt.fastPct}%`, bgcolor: '#f43f5e' }} />
                          </Box>
                        </Tooltip>
                      ))}
                    </Stack>
                  </Box>
                )}

                {latestSession && latestMissingCount > 0 && (
                  <Button
                    size="small"
                    variant={loadingTimingKey === latestSession.dateKey ? 'contained' : 'outlined'}
                    color={loadingTimingKey === latestSession.dateKey ? 'warning' : 'primary'}
                    disabled={Boolean(loadingTimingKey && loadingTimingKey !== latestSession.dateKey)}
                    startIcon={
                      loadingTimingKey === latestSession.dateKey ? (
                        <CircularProgress size={13} color="inherit" />
                      ) : (
                        <SpeedRoundedIcon sx={{ fontSize: '15px !important' }} />
                      )
                    }
                    onClick={() => void handleLoadSessionTiming(latestSession)}
                    sx={{ alignSelf: 'flex-start', borderRadius: 999 }}
                  >
                    {loadingTimingKey === latestSession.dateKey && timingProgress
                      ? `Stop (${timingProgress.done}/${timingProgress.total})`
                      : `Load Remaining Timing (${latestMissingCount})`}
                  </Button>
                )}
              </>
            )}
          </Stack>
        </DialogContent>
      </Dialog>

      <PlaylogArchiveDialog
        open={archiveDialogOpen}
        onClose={() => setArchiveDialogOpen(false)}
        records={records}
        profile={profile}
        onInspect={onInspect}
      />

      <SessionRecapDialog
        session={recapSession}
        profile={profile}
        timingSummary={
          recapSession ? summarizeSessionTiming(recapSession.records, timings) : null
        }
        onClose={() => setRecapSession(null)}
      />

      <CreditPhotoDialog
        credit={creditPhotoTarget}
        profile={profile}
        onClose={() => setCreditPhotoTarget(null)}
      />
    </Stack>
  );
}
