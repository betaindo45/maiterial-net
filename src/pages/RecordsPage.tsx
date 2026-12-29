import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid2 as Grid,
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
import { groupRecordsBySession, type ArcadeSessionGroup } from '../utils/levelFilter';
import {
  analyzeTimingOffset,
  computeFastLateStats,
  resolveRecordTiming,
  summarizeSessionTiming,
  useSessionTimingCache,
} from '../utils/sessionTimingCache';
import { maimaiApi } from '../services/api';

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
  const [loadingTimingKey, setLoadingTimingKey] = useState<string | null>(null);
  const [timingProgress, setTimingProgress] = useState<{ done: number; total: number } | null>(null);
  const [timingNotice, setTimingNotice] = useState<string | null>(null);
  const [analyzerScope, setAnalyzerScope] = useState<'latest' | 'all'>('latest');
  const [excludeLowAcc, setExcludeLowAcc] = useState<boolean>(true);
  const cancelTimingRef = useRef(false);
  const { timings, save: saveTiming } = useSessionTimingCache();

  const handleLoadSessionTiming = async (session: ArcadeSessionGroup) => {
    if (loadingTimingKey === session.dateKey) {
      cancelTimingRef.current = true;
      return;
    }
    const missing = session.records.filter(
      (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
    );
    if (missing.length === 0) return;

    cancelTimingRef.current = false;
    setTimingNotice(null);
    setLoadingTimingKey(session.dateKey);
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
          'No FAST/LATE counts were returned by SEGA NET for this session. Make sure FAST/LATE display is enabled on your cabinet options.'
        );
      }
    } finally {
      setLoadingTimingKey(null);
      setTimingProgress(null);
    }
  };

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
                label={`TRACK 0${rec.trackNumber}`}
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
                  <Typography variant="caption" color="text.secondary" className="mono-num">
                    {recFlStats.compactCardLabel}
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
    <Stack spacing={2}>
      <Card>
        <CardContent sx={{ p: { xs: 1.5, sm: 2 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', sm: 'center' }}
            spacing={1.2}
          >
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
                  label={opt.label}
                  onClick={() => setFilter(opt.id as typeof filter)}
                  sx={{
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

            <ToggleButtonGroup
              size="small"
              exclusive
              value={viewMode}
              onChange={(_, v: 'sessions' | 'flat' | null) => v && setViewMode(v)}
              aria-label="Recent plays view mode"
              sx={{ alignSelf: { xs: 'flex-start', sm: 'center' }, flexShrink: 0 }}
            >
              <ToggleButton value="sessions" sx={{ textTransform: 'none', fontWeight: 700, px: 1.2 }}>
                <CalendarMonthRoundedIcon sx={{ fontSize: 16, mr: 0.5 }} />
                Sessions
              </ToggleButton>
              <ToggleButton value="flat" sx={{ textTransform: 'none', fontWeight: 700, px: 1.2 }}>
                <ViewAgendaRoundedIcon sx={{ fontSize: 16, mr: 0.5 }} />
                Flat
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </CardContent>
      </Card>

      {timingNotice && (
        <Alert severity="info" onClose={() => setTimingNotice(null)} sx={{ borderRadius: 4 }}>
          {timingNotice}
        </Alert>
      )}

      {/* Compact Offset Analyzer Card */}
      {records.length > 0 && (
        <Card sx={{ bgcolor: theme.m3.surfaceContainerLow }}>
          <CardContent sx={{ py: 1.6, px: { xs: 1.75, sm: 2.2 }, '&:last-child': { pb: 1.6 } }}>
            <Stack spacing={1.2}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1}
                flexWrap="wrap"
                useFlexGap
              >
                <Stack direction="row" spacing={0.8} alignItems="center">
                  <TuneRoundedIcon fontSize="small" color="primary" />
                  <Typography variant="subtitle2" fontWeight={800}>
                    Offset Analyzer
                  </Typography>
                  {offsetAnalysis.confidence !== 'none' && (
                    <Chip
                      size="small"
                      className="mono-num"
                      label={offsetAnalysis.headline}
                      sx={{
                        height: 22,
                        fontSize: '0.72rem',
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
                  )}
                </Stack>

                <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Chip
                    size="small"
                    clickable
                    label="Latest Session"
                    onClick={() => setAnalyzerScope('latest')}
                    sx={{
                      height: 24,
                      fontSize: '0.7rem',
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
                      height: 24,
                      fontSize: '0.7rem',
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
                      height: 24,
                      fontSize: '0.7rem',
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
              </Stack>

              {offsetAnalysis.confidence === 'none' ? (
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1}
                >
                  <Typography variant="caption" color="text.secondary">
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
                      sx={{ minHeight: 30, px: 1.3, fontSize: '0.72rem', borderRadius: 999, flexShrink: 0 }}
                    >
                      {loadingTimingKey === latestSession.dateKey && timingProgress
                        ? `Stop (${timingProgress.done}/${timingProgress.total})`
                        : `Load Latest Timing (${latestMissingCount})`}
                    </Button>
                  )}
                </Stack>
              ) : (
                <>
                  <Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 0.45 }}>
                      <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#0ea5e9' }}>
                        FAST {offsetAnalysis.stats.fast}
                        {offsetAnalysis.stats.total > 0
                          ? ` (${Math.round(offsetAnalysis.stats.fastPct)}%)`
                          : ''}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" fontWeight={700} className="mono-num">
                        {offsetAnalysis.stats.summaryLabel}
                      </Typography>
                      <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#f43f5e' }}>
                        LATE {offsetAnalysis.stats.late}
                        {offsetAnalysis.stats.total > 0
                          ? ` (${Math.round(offsetAnalysis.stats.latePct)}%)`
                          : ''}
                      </Typography>
                    </Stack>
                    <Box
                      sx={{
                        height: 7,
                        borderRadius: 999,
                        overflow: 'hidden',
                        display: 'flex',
                        bgcolor: theme.m3.surfaceContainerHigh,
                      }}
                    >
                      <Box sx={{ width: `${offsetAnalysis.stats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                      <Box sx={{ width: `${offsetAnalysis.stats.latePct}%`, bgcolor: '#f43f5e' }} />
                    </Box>
                  </Box>

                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={0.5}
                  >
                    <Typography variant="caption" color="text.secondary">
                      {offsetAnalysis.hint}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" className="mono-num" sx={{ flexShrink: 0 }}>
                      {offsetAnalysis.trackCount} play{offsetAnalysis.trackCount === 1 ? '' : 's'}
                      {offsetAnalysis.excludedCount > 0 ? ` (${offsetAnalysis.excludedCount} <97% skipped)` : ''}
                    </Typography>
                  </Stack>
                </>
              )}
            </Stack>
          </CardContent>
        </Card>
      )}

      {viewMode === 'sessions' ? (
        <Stack spacing={2.5}>
          {sessions.map((session) => {
            const timingSummary = summarizeSessionTiming(session.records, timings);
            const missingTimingCount = session.records.filter(
              (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
            ).length;
            const isLoadingThis = loadingTimingKey === session.dateKey;
            const hasTimingData = timingSummary.loadedCount > 0;

            return (
              <Stack key={session.dateKey} spacing={1.4}>
                <Card sx={{ bgcolor: theme.m3.surfaceContainerLow }}>
                  <CardContent sx={{ py: 1.4, px: 2, '&:last-child': { pb: 1.4 } }}>
                    <Stack spacing={1.2}>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        justifyContent="space-between"
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <CalendarMonthRoundedIcon fontSize="small" color="primary" />
                          <Typography variant="subtitle2" fontWeight={800} className="mono-num">
                            {session.label}
                          </Typography>
                          <Chip
                            size="small"
                            label={`${session.playCount} play${session.playCount === 1 ? '' : 's'}`}
                            className="mono-num"
                            sx={{
                              height: 21,
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              bgcolor: theme.m3.primaryContainer,
                              color: theme.m3.onPrimaryContainer,
                            }}
                          />
                          {session.newRecordCount > 0 && (
                            <Chip
                              size="small"
                              label={`${session.newRecordCount} NEW`}
                              sx={{
                                height: 21,
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                bgcolor: '#ef4444',
                                color: '#fff',
                              }}
                            />
                          )}
                        </Stack>

                        <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Chip
                            size="small"
                            label={`Avg ${session.avgAchievement.toFixed(4)}%`}
                            className="mono-num"
                            sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                          />
                          <Chip
                            size="small"
                            label={`SSS ${session.sssCount}`}
                            className="mono-num"
                            sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                          />
                          <Chip
                            size="small"
                            label={`FC ${session.fcCount} • AP ${session.apCount}`}
                            className="mono-num"
                            sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: theme.m3.surfaceContainerHigh }}
                          />
                          {missingTimingCount > 0 && (
                            <Button
                              size="small"
                              variant={isLoadingThis ? 'contained' : 'outlined'}
                              color={isLoadingThis ? 'warning' : 'primary'}
                              disabled={Boolean(loadingTimingKey && !isLoadingThis)}
                              startIcon={
                                isLoadingThis ? (
                                  <CircularProgress size={13} color="inherit" />
                                ) : (
                                  <SpeedRoundedIcon sx={{ fontSize: '15px !important' }} />
                                )
                              }
                              onClick={() => void handleLoadSessionTiming(session)}
                              sx={{ minHeight: 30, px: 1.2, fontSize: '0.72rem', borderRadius: 999 }}
                            >
                              {isLoadingThis && timingProgress
                                ? `Stop (${timingProgress.done}/${timingProgress.total})`
                                : `Load Timing (${missingTimingCount})`}
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ImageRoundedIcon sx={{ fontSize: '15px !important' }} />}
                            onClick={() => setRecapSession(session)}
                            sx={{ minHeight: 30, px: 1.2, fontSize: '0.72rem', borderRadius: 999 }}
                          >
                            Recap PNG
                          </Button>
                        </Stack>
                      </Stack>

                      {/* Session Fast/Late Timing Summary & Trend */}
                      {hasTimingData && (
                        <Box
                          sx={{
                            pt: 1,
                            borderTop: `1px solid ${theme.m3.outlineVariant}44`,
                          }}
                        >
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            spacing={1}
                            sx={{ mb: 0.5 }}
                          >
                            <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#0ea5e9' }}>
                              FAST {timingSummary.totalFast}
                              {timingSummary.stats.total > 0
                                ? ` (${Math.round(timingSummary.stats.fastPct)}%)`
                                : ''}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" fontWeight={700} className="mono-num">
                              {timingSummary.stats.summaryLabel} ({timingSummary.loadedCount}/{timingSummary.totalCount})
                            </Typography>
                            <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#f43f5e' }}>
                              LATE {timingSummary.totalLate}
                              {timingSummary.stats.total > 0
                                ? ` (${Math.round(timingSummary.stats.latePct)}%)`
                                : ''}
                            </Typography>
                          </Stack>
                          <Box
                            sx={{
                              height: 7,
                              borderRadius: 999,
                              overflow: 'hidden',
                              display: 'flex',
                              bgcolor: theme.m3.surfaceContainerHigh,
                            }}
                          >
                            <Box sx={{ width: `${timingSummary.stats.fastPct}%`, bgcolor: '#0ea5e9' }} />
                            <Box sx={{ width: `${timingSummary.stats.latePct}%`, bgcolor: '#f43f5e' }} />
                          </Box>

                          {timingSummary.offset.confidence !== 'none' && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              display="block"
                              sx={{ mt: 0.65, fontSize: '0.7rem' }}
                            >
                              Offset hint:{' '}
                              <Box component="span" className="mono-num" sx={{ fontWeight: 800, color: 'text.primary' }}>
                                {timingSummary.offset.headline}
                              </Box>
                              {timingSummary.offset.excludedCount > 0
                                ? ` (excl. ${timingSummary.offset.excludedCount} <97%)`
                                : ''}
                              {timingSummary.offset.confidence === 'low' ? ' • low sample' : ''}
                            </Typography>
                          )}

                          {timingSummary.tracks.length >= 2 && (
                            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.7 }}>
                              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem', mr: 0.4 }}>
                                Trend:
                              </Typography>
                              {timingSummary.tracks.map((pt) => (
                                <Tooltip
                                  key={pt.id}
                                  title={`${pt.title}: FAST ${pt.fast} / LATE ${pt.late} (${Math.round(pt.fastPct)}% Fast)`}
                                >
                                  <Box
                                    sx={{
                                      flex: 1,
                                      maxWidth: 36,
                                      height: 6,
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
                          )}
                        </Box>
                      )}
                    </Stack>
                  </CardContent>
                </Card>

                <Grid container spacing={2}>
                  {session.records.map(renderRecordCard)}
                </Grid>
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Grid container spacing={2}>
          {filtered.map(renderRecordCard)}
        </Grid>
      )}

      <SessionRecapDialog
        session={recapSession}
        profile={profile}
        timingSummary={
          recapSession ? summarizeSessionTiming(recapSession.records, timings) : null
        }
        onClose={() => setRecapSession(null)}
      />
    </Stack>
  );
}
