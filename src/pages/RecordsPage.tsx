import { useMemo, useRef, useState } from 'react';
import {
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
    setLoadingTimingKey(session.dateKey);
    setTimingProgress({ done: 0, total: missing.length });

    try {
      for (let i = 0; i < missing.length; i++) {
        if (cancelTimingRef.current) break;
        const rec = missing[i];
        try {
          const detail = await maimaiApi.getRecordDetail(rec.idx!);
          saveTiming(rec, detail);
        } catch {
          // continue remaining tracks on individual detail failure
        }
        setTimingProgress({ done: i + 1, total: missing.length });
        if (i < missing.length - 1 && !cancelTimingRef.current) {
          await new Promise((res) => window.setTimeout(res, 350));
        }
      }
    } finally {
      setLoadingTimingKey(null);
      setTimingProgress(null);
    }
  };

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (filter === 'new') return r.isNewRecord;
      if (filter === 'sss') return r.achievement >= 100.0;
      if (filter === 'fc') return Boolean(r.fc);
      return true;
    });
  }, [records, filter]);

  const sessions = useMemo(() => groupRecordsBySession(filtered), [filtered]);

  const renderRecordCard = (rec: PlayRecord) => (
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
                {rec.fastCount !== undefined && rec.lateCount !== undefined && (
                  <Typography variant="caption" color="text.secondary" className="mono-num">
                    • F:{rec.fastCount} / L:{rec.lateCount}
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

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mt: 1.5, pt: 1.2, borderTop: `1px solid ${theme.m3.outlineVariant}44` }}
          >
            <ScoreBadges
              rank={rec.rank}
              fc={rec.fc}
              fs={rec.fs}
              dxStars={rec.dxStars}
            />
            <Typography variant="caption" color="primary.main" fontWeight={700}>
              Inspect breakdown →
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={1.5}
          >
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Recent Plays
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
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
          </Stack>
        </CardContent>
      </Card>

      {viewMode === 'sessions' ? (
        <Stack spacing={2.5}>
          {sessions.map((session) => {
            const timingSummary = summarizeSessionTiming(session.records, timings);
            const missingTimingCount = session.records.filter(
              (r) => Boolean(r.idx) && !resolveRecordTiming(r, timings)
            ).length;
            const isLoadingThis = loadingTimingKey === session.dateKey;
            const hasTimingData =
              timingSummary.loadedCount > 0 &&
              timingSummary.totalFast + timingSummary.totalLate > 0;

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
                            </Typography>
                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                              {timingSummary.biasLabel} ({timingSummary.loadedCount}/{timingSummary.totalCount} tracks)
                            </Typography>
                            <Typography variant="caption" fontWeight={800} className="mono-num" sx={{ color: '#f43f5e' }}>
                              LATE {timingSummary.totalLate}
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
                            <Box sx={{ width: `${timingSummary.fastPct}%`, bgcolor: '#0ea5e9' }} />
                            <Box sx={{ width: `${100 - timingSummary.fastPct}%`, bgcolor: '#f43f5e' }} />
                          </Box>

                          {timingSummary.tracks.length >= 2 && (
                            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.9 }}>
                              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem', mr: 0.4 }}>
                                Trend:
                              </Typography>
                              {timingSummary.tracks.map((pt) => (
                                <Tooltip
                                  key={pt.id}
                                  title={`${pt.title} — FAST ${pt.fast} / LATE ${pt.late} (${Math.round(pt.fastPct)}% Fast)`}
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
