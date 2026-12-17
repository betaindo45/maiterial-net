import { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Switch,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import MotionPhotosAutoRoundedIcon from '@mui/icons-material/MotionPhotosAutoRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import BackupRoundedIcon from '@mui/icons-material/BackupRounded';
import { M3_SEEDS, type M3SeedId } from '../theme/m3Theme';
import {
  applyLocalBackup,
  exportLocalBackupFile,
  parseLocalBackupText,
  type BackupPreferences,
  type ParsedBackupPreview,
} from '../utils/localBackup';
import { useGrindQueue } from '../utils/grindQueue';
import { useChartNotes } from '../utils/chartNotes';
import { useSessionTimingCache } from '../utils/sessionTimingCache';

interface ThemeDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: 'light' | 'dark';
  onToggleMode: () => void;
  seedId: M3SeedId;
  onChangeSeed: (seed: M3SeedId) => void;
  startupAnimationEnabled: boolean;
  onToggleStartupAnimation: (enabled: boolean) => void;
  onBackupRestored?: (prefs: BackupPreferences) => void;
}

export function ThemeDrawer({
  open,
  onClose,
  mode,
  onToggleMode,
  seedId,
  onChangeSeed,
  startupAnimationEnabled,
  onToggleStartupAnimation,
  onBackupRestored,
}: ThemeDrawerProps) {
  const theme = useTheme();
  const grindQueue = useGrindQueue();
  const chartNotes = useChartNotes();
  const sessionTiming = useSessionTimingCache();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackupPreview | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    severity: 'success' | 'error';
    message: string;
  } | null>(null);

  const notesCount = Object.keys(chartNotes.notes).length;
  const timingCount = Object.keys(sessionTiming.timings).length;

  const handleExportBackup = async () => {
    setBackupFeedback(null);
    try {
      const saved = await exportLocalBackupFile({
        mode,
        seedId,
        startupAnimationEnabled,
      });
      setBackupFeedback({
        severity: 'success',
        message: `Backup exported (${saved}).`,
      });
    } catch (err) {
      setBackupFeedback({
        severity: 'error',
        message: err instanceof Error ? err.message : 'Unable to export backup JSON.',
      });
    }
  };

  const handleSelectBackupFile = async (file: File | undefined) => {
    if (!file) return;
    setBackupFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseLocalBackupText(text);
      setPendingRestore(parsed);
    } catch (err) {
      setPendingRestore(null);
      setBackupFeedback({
        severity: 'error',
        message: err instanceof Error ? err.message : 'Invalid backup file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyRestore = (strategy: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    const restoredPrefs = applyLocalBackup(pendingRestore.backup, strategy);
    onBackupRestored?.(restoredPrefs);
    setPendingRestore(null);
    setBackupFeedback({
      severity: 'success',
      message:
        strategy === 'merge'
          ? 'Backup merged into your local data.'
          : 'Local data replaced from backup.',
    });
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 340 },
          bgcolor: theme.m3.surfaceContainerLow,
          borderTopLeftRadius: { xs: 0, sm: '28px' },
          borderBottomLeftRadius: { xs: 0, sm: '28px' },
          px: { xs: 2, sm: 3 },
          pt: { xs: 'calc(env(safe-area-inset-top, 0px) + 16px)', sm: 3 },
          pb: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 20px)', sm: 3 },
        },
      }}
    >
      <Stack spacing={3}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Material You Theme
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Dynamic M3 tonal palettes & surface elevation
            </Typography>
          </Box>
          <IconButton onClick={onClose} aria-label="Close theme customizer">
            <CloseRoundedIcon />
          </IconButton>
        </Stack>

        {/* Light / Dark */}
        <Box
          sx={{
            p: 2,
            borderRadius: 4,
            bgcolor: theme.m3.surfaceContainerHigh,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            {mode === 'dark' ? <DarkModeRoundedIcon /> : <LightModeRoundedIcon />}
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                {mode === 'dark' ? 'Dark Surface' : 'Light Surface'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Adaptive high-contrast M3 tokens
              </Typography>
            </Box>
          </Stack>
          <Switch checked={mode === 'dark'} onChange={onToggleMode} />
        </Box>

        {/* Startup Animation Toggle */}
        <Box
          sx={{
            p: 2,
            borderRadius: 4,
            bgcolor: theme.m3.surfaceContainerHigh,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            <MotionPhotosAutoRoundedIcon />
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                Startup Animation
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Arcade ring intro on app launch
              </Typography>
            </Box>
          </Stack>
          <Switch
            checked={startupAnimationEnabled}
            onChange={(_, checked) => onToggleStartupAnimation(checked)}
            inputProps={{ 'aria-label': 'Toggle startup animation' }}
          />
        </Box>

        {/* Color Seeds */}
        <Box>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.2 }}>
            Dynamic Color Seed
          </Typography>
          <Stack spacing={1.2}>
            {(Object.keys(M3_SEEDS) as M3SeedId[]).map((id) => {
              const seed = M3_SEEDS[id];
              const selected = id === seedId;
              return (
                <Box
                  key={id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onChangeSeed(id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onChangeSeed(id);
                  }}
                  sx={{
                    p: 1.5,
                    borderRadius: 4,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    bgcolor: selected ? theme.m3.primaryContainer : theme.m3.surfaceContainer,
                    color: selected ? theme.m3.onPrimaryContainer : theme.m3.onSurface,
                    border: selected
                      ? `2px solid ${theme.palette.primary.main}`
                      : `1px solid ${theme.m3.outlineVariant}55`,
                    transition: 'all 150ms ease',
                  }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Box
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        bgcolor: seed.swatch,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.25)',
                      }}
                    >
                      {selected && <CheckRoundedIcon fontSize="small" />}
                    </Box>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.2 }}>
                        {seed.label}
                      </Typography>
                      <Typography variant="caption" sx={{ opacity: 0.8 }}>
                        {seed.subtitle}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Box>

        <Divider />

        {/* Local Backup & Restore JSON */}
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.6 }}>
            <BackupRoundedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={800}>
              Local Backup &amp; Restore
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.4 }}>
            Grind List ({grindQueue.count}) • Notes ({notesCount}) • Timing ({timingCount}) • History &amp; Theme
          </Typography>

          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="contained"
              fullWidth
              startIcon={<DownloadRoundedIcon fontSize="small" />}
              onClick={() => void handleExportBackup()}
            >
              Export JSON
            </Button>
            <Button
              size="small"
              variant="outlined"
              fullWidth
              startIcon={<UploadFileRoundedIcon fontSize="small" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Import JSON
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleSelectBackupFile(e.target.files?.[0])}
            />
          </Stack>

          {pendingRestore && (
            <Box
              sx={{
                mt: 1.5,
                p: 1.5,
                borderRadius: 3.5,
                bgcolor: theme.m3.surfaceContainerHigh,
                border: `1px solid ${theme.palette.primary.main}66`,
              }}
            >
              <Typography variant="caption" fontWeight={800} display="block" sx={{ mb: 0.4 }}>
                Ready to restore backup ({pendingRestore.backup.exportedAt.slice(0, 10)})
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.2 }}>
                {pendingRestore.summary.grindCount} pinned • {pendingRestore.summary.notesCount} notes •{' '}
                {pendingRestore.summary.timingCount} timings • {pendingRestore.summary.historySnapshots} rating snapshots
              </Typography>
              <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
                <Button
                  size="small"
                  variant="contained"
                  onClick={() => handleApplyRestore('merge')}
                >
                  Merge
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="warning"
                  onClick={() => handleApplyRestore('replace')}
                >
                  Replace All
                </Button>
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => setPendingRestore(null)}
                >
                  Cancel
                </Button>
              </Stack>
            </Box>
          )}

          {backupFeedback && (
            <Alert severity={backupFeedback.severity} sx={{ mt: 1.4, borderRadius: 3, py: 0.2 }}>
              {backupFeedback.message}
            </Alert>
          )}
        </Box>
      </Stack>
    </Drawer>
  );
}
