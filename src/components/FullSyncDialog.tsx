import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded';
import MinimizeRoundedIcon from '@mui/icons-material/MinimizeRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import { useBackHandler } from '../native/backNavigation';
import { formatRelativeSyncTime } from '../utils/offlineCache';
import {
  estimateSyncDurationSec,
  formatEtaLabel,
  FULL_SYNC_SECTIONS,
  type FullSyncPreferences,
  type FullSyncRunMeta,
  type FullSyncStepState,
  type PlayCountsSyncScope,
} from '../utils/accountSync';

export type FullSyncPhase = 'idle' | 'running' | 'completed' | 'cancelled';

export interface FullSyncProgressState {
  phase: FullSyncPhase;
  steps: FullSyncStepState[];
  activeLabel: string;
  progressPct: number;
  etaSec: number;
  sectionsSynced: number;
  timingSynced: number;
  songDetailsSynced: number;
  failedCount: number;
  notice?: string;
}

interface FullSyncDialogProps {
  open: boolean;
  onClose: () => void;
  onMinimize: () => void;
  isLive: boolean;
  serverLabel: string;
  prefs: FullSyncPreferences;
  onChangePrefs: (next: FullSyncPreferences) => void;
  lastMeta: FullSyncRunMeta | null;
  estimatedTimingTargets: number;
  estimatedSongTargets: number;
  progress: FullSyncProgressState;
  onStart: () => void;
  onCancel: () => void;
  onRetryFailed: () => void;
  onResetToConfig: () => void;
}

export function FullSyncDialog({
  open,
  onClose,
  onMinimize,
  isLive,
  serverLabel,
  prefs,
  onChangePrefs,
  lastMeta,
  estimatedTimingTargets,
  estimatedSongTargets,
  progress,
  onStart,
  onCancel,
  onRetryFailed,
  onResetToConfig,
}: FullSyncDialogProps) {
  const theme = useTheme();
  const isRunning = progress.phase === 'running';
  const isDone = progress.phase === 'completed' || progress.phase === 'cancelled';

  useBackHandler(open, () => {
    if (isRunning) onMinimize();
    else onClose();
  });

  const preStartEtaSec = estimateSyncDurationSec({
    pendingSections: FULL_SYNC_SECTIONS.length,
    timingTargets: prefs.includeTiming ? estimatedTimingTargets : 0,
    songTargets: prefs.playCountsScope !== 'off' ? estimatedSongTargets : 0,
    isDemo: !isLive,
  });

  const renderStepIcon = (status: FullSyncStepState['status']) => {
    if (status === 'done') {
      return <CheckCircleRoundedIcon sx={{ fontSize: 18, color: 'success.main', flexShrink: 0 }} />;
    }
    if (status === 'running') {
      return <CircularProgress size={16} thickness={5} sx={{ flexShrink: 0 }} />;
    }
    if (status === 'failed') {
      return <ErrorOutlineRoundedIcon sx={{ fontSize: 18, color: 'warning.main', flexShrink: 0 }} />;
    }
    if (status === 'skipped') {
      return (
        <RemoveCircleOutlineRoundedIcon
          sx={{ fontSize: 18, color: 'text.disabled', flexShrink: 0 }}
        />
      );
    }
    return (
      <RadioButtonUncheckedRoundedIcon
        sx={{ fontSize: 18, color: 'text.disabled', opacity: 0.65, flexShrink: 0 }}
      />
    );
  };

  return (
    <Dialog
      open={open}
      onClose={isRunning ? onMinimize : onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 5,
          bgcolor: theme.m3.surfaceContainerLow,
        },
      }}
    >
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <SyncRoundedIcon
            color="primary"
            sx={{
              animation: isRunning ? 'fullSyncSpin 1.1s linear infinite' : 'none',
              '@keyframes fullSyncSpin': {
                from: { transform: 'rotate(0deg)' },
                to: { transform: 'rotate(360deg)' },
              },
            }}
          />
          <Typography variant="h6" fontWeight={800}>
            Full Account Sync
          </Typography>
          <Chip
            size="small"
            label={isLive ? `Live • ${serverLabel}` : 'Demo Sandbox'}
            sx={{
              fontWeight: 700,
              bgcolor: isLive ? 'rgba(22, 163, 74, 0.16)' : theme.m3.tertiaryContainer,
              color: isLive ? 'success.main' : theme.m3.onTertiaryContainer,
            }}
          />
        </Stack>
        <IconButton
          aria-label={isRunning ? 'Minimize sync dialog' : 'Close sync dialog'}
          onClick={isRunning ? onMinimize : onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          {isRunning ? <MinimizeRoundedIcon /> : <CloseRoundedIcon />}
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {progress.phase === 'idle' ? (
          <Stack spacing={2.2}>
            <Box>
              <Typography variant="body2" color="text.secondary">
                Syncs all {FULL_SYNC_SECTIONS.length} account sections sequentially (Profile, B50
                Rating, Recent Plays, All Songs, Events, Album, Shop, Circle, Friends, Collections,
                and Options)
                {isLive
                  ? ' and saves them to your local offline snapshot.'
                  : ' using Demo Sandbox data (kept separate from live local caches).'}
              </Typography>
              {lastMeta && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', mt: 0.75 }}
                >
                  Last full sync: <strong>{formatRelativeSyncTime(lastMeta.completedAt)}</strong>
                  {lastMeta.playerName ? ` • ${lastMeta.playerName}` : ''} (
                  {lastMeta.sectionsSynced}/{FULL_SYNC_SECTIONS.length} sections)
                </Typography>
              )}
            </Box>

            <Box
              sx={{
                p: 2,
                borderRadius: 4,
                bgcolor: theme.m3.surfaceContainer,
                border: `1px solid ${theme.m3.outlineVariant}66`,
              }}
            >
              <Stack spacing={1.8}>
                <Box>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={prefs.includeTiming}
                        onChange={(_, checked) =>
                          onChangePrefs({ ...prefs, includeTiming: checked })
                        }
                      />
                    }
                    label={
                      <Typography variant="subtitle2" fontWeight={700}>
                        Playlog FAST/LATE Timing
                      </Typography>
                    }
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', pl: 6.5 }}>
                    Fetches timing details for recent plays missing cached FAST/LATE counts
                    {estimatedTimingTargets > 0
                      ? ` (${estimatedTimingTargets} currently missing).`
                      : ' (all currently loaded recent plays cached).'}
                  </Typography>
                </Box>

                <Divider />

                <Box>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                    Song Play Counts &amp; Last Played
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    value={prefs.playCountsScope}
                    onChange={(_, val: PlayCountsSyncScope | null) => {
                      if (val) onChangePrefs({ ...prefs, playCountsScope: val });
                    }}
                    aria-label="Song play counts sync scope"
                  >
                    <ToggleButton value="off" sx={{ textTransform: 'none', fontWeight: 700 }}>
                      Off
                    </ToggleButton>
                    <ToggleButton
                      value="b50_recent"
                      sx={{ textTransform: 'none', fontWeight: 700 }}
                    >
                      B50 &amp; Recent
                    </ToggleButton>
                    <ToggleButton value="all" sx={{ textTransform: 'none', fontWeight: 700 }}>
                      Full Library
                    </ToggleButton>
                  </ToggleButtonGroup>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.9 }}>
                    {prefs.playCountsScope === 'off'
                      ? 'Skip per-song detail requests (fastest sync).'
                      : prefs.playCountsScope === 'b50_recent'
                        ? `Updates songs in Recent Plays plus uncached B50 charts (${estimatedSongTargets > 0 ? `${estimatedSongTargets} unique songs queued` : 'refreshes newly discovered plays after sections load'}).`
                        : `Fetches play counts and per-difficulty last played for every played unique song (${estimatedSongTargets > 0 ? `${estimatedSongTargets} currently queued` : 'calculated once All Songs loads'}). Safe to cancel and resume later.`}
                  </Typography>
                </Box>

                {(prefs.includeTiming || prefs.playCountsScope !== 'off') && (
                  <>
                    <Divider />
                    <Box>
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={prefs.forceRefreshCached}
                            onChange={(_, checked) =>
                              onChangePrefs({ ...prefs, forceRefreshCached: checked })
                            }
                          />
                        }
                        label={
                          <Typography variant="body2" fontWeight={700}>
                            Force refresh already-cached songs &amp; timing
                          </Typography>
                        }
                      />
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block', pl: 5.2 }}
                      >
                        Off by default: skips already-cached entries while always updating songs
                        seen in Recent Plays.
                      </Typography>
                    </Box>
                  </>
                )}
              </Stack>
            </Box>

            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{
                px: 1.75,
                py: 1.1,
                borderRadius: 3,
                bgcolor: theme.m3.surfaceContainerHigh,
              }}
            >
              <Typography variant="caption" fontWeight={700} color="text.secondary">
                ESTIMATED DURATION (POLITE PACING)
              </Typography>
              <Typography variant="subtitle2" fontWeight={800} className="mono-num">
                {formatEtaLabel(preStartEtaSec)}
              </Typography>
            </Stack>
          </Stack>
        ) : (
          <Stack spacing={2}>
            {isRunning && (
              <Box>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  spacing={1}
                  sx={{ mb: 0.75 }}
                >
                  <Typography variant="subtitle2" fontWeight={700} noWrap>
                    {progress.activeLabel || 'Syncing account...'}
                  </Typography>
                  <Typography variant="caption" fontWeight={700} className="mono-num" color="text.secondary">
                    {Math.round(progress.progressPct)}% • {formatEtaLabel(progress.etaSec)}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={Math.max(2, Math.min(100, progress.progressPct))}
                  sx={{ height: 8, borderRadius: 999 }}
                />
              </Box>
            )}

            {isDone && (
              <Alert
                severity={
                  progress.phase === 'cancelled' || progress.failedCount > 0
                    ? 'warning'
                    : 'success'
                }
                sx={{ borderRadius: 3 }}
              >
                {progress.notice ||
                  (progress.phase === 'cancelled'
                    ? `Sync cancelled. Kept ${progress.sectionsSynced} synced sections, ${progress.timingSynced} playlog timings, and ${progress.songDetailsSynced} song details.`
                    : `Synced ${progress.sectionsSynced}/${FULL_SYNC_SECTIONS.length} sections${progress.timingSynced > 0 ? `, ${progress.timingSynced} timings` : ''}${progress.songDetailsSynced > 0 ? `, ${progress.songDetailsSynced} song details` : ''}${progress.failedCount > 0 ? ` (${progress.failedCount} failed)` : ''}.`)}
              </Alert>
            )}

            <Stack
              spacing={0.75}
              sx={{
                maxHeight: 340,
                overflowY: 'auto',
                pr: 0.5,
              }}
            >
              {progress.steps.map((step) => (
                <Stack
                  key={step.id}
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  spacing={1.2}
                  sx={{
                    px: 1.5,
                    py: 1,
                    borderRadius: 3,
                    bgcolor:
                      step.status === 'running'
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainer,
                    color:
                      step.status === 'running'
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurface,
                  }}
                >
                  <Stack direction="row" spacing={1.1} alignItems="center" sx={{ minWidth: 0 }}>
                    {renderStepIcon(step.status)}
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} noWrap>
                        {step.label}
                      </Typography>
                      {step.error && (
                        <Typography variant="caption" color="warning.main" display="block">
                          {step.error}
                        </Typography>
                      )}
                    </Box>
                  </Stack>
                  {(step.detail || (step.total !== undefined && step.total > 0)) && (
                    <Typography
                      variant="caption"
                      fontWeight={700}
                      className="mono-num"
                      sx={{
                        flexShrink: 0,
                        opacity: step.status === 'running' ? 0.95 : 0.78,
                      }}
                    >
                      {step.detail || `${step.done ?? 0} / ${step.total}`}
                    </Typography>
                  )}
                </Stack>
              ))}
            </Stack>
          </Stack>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        {progress.phase === 'idle' && (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="contained" startIcon={<SyncRoundedIcon />} onClick={onStart}>
              Start Full Sync
            </Button>
          </>
        )}

        {isRunning && (
          <>
            <Button
              variant="outlined"
              color="warning"
              startIcon={<StopRoundedIcon />}
              onClick={onCancel}
            >
              Cancel Sync
            </Button>
            <Button
              variant="contained"
              startIcon={<MinimizeRoundedIcon />}
              onClick={onMinimize}
            >
              Minimize
            </Button>
          </>
        )}

        {isDone && (
          <>
            <Button variant="text" onClick={onResetToConfig}>
              Options
            </Button>
            {progress.failedCount > 0 && (
              <Button
                variant="outlined"
                color="warning"
                startIcon={<ReplayRoundedIcon />}
                onClick={onRetryFailed}
              >
                Retry Failed ({progress.failedCount})
              </Button>
            )}
            <Button variant="contained" onClick={onClose}>
              Done
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
