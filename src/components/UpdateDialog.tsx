import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SystemUpdateRoundedIcon from '@mui/icons-material/SystemUpdateRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import InstallMobileRoundedIcon from '@mui/icons-material/InstallMobileRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import {
  downloadAndInstallApk,
  installDownloadedUpdateApk,
  skipUpdateVersion,
  type UpdateDownloadProgress,
  type UpdateReleaseInfo,
} from '../native/appUpdater';
import { isCapacitorNative } from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';
import { toSafeExternalHttpUrl } from '../utils/safeUrl';

interface UpdateDialogProps {
  open: boolean;
  release: UpdateReleaseInfo | null;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateDialog({ open, release, onClose }: UpdateDialogProps) {
  const theme = useTheme();
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'needs_permission' | 'installing'>(
    'idle'
  );
  const [progress, setProgress] = useState<UpdateDownloadProgress>({
    receivedBytes: 0,
    totalBytes: 0,
    percent: 0,
  });
  const [error, setError] = useState<string | null>(null);

  useBackHandler(open && phase !== 'downloading', onClose);

  useEffect(() => {
    if (!open) {
      setPhase('idle');
      setProgress({ receivedBytes: 0, totalBytes: 0, percent: 0 });
      setError(null);
    }
  }, [open]);

  if (!release) return null;

  const handleDownloadAndInstall = async () => {
    setError(null);
    setPhase('downloading');
    setProgress({ receivedBytes: 0, totalBytes: release.apkSize || 0, percent: 0 });

    try {
      const res = await downloadAndInstallApk(release.apkUrl, release.versionName, (p) => {
        setProgress(p);
      });
      if (res.status === 'needs_permission') {
        setPhase('needs_permission');
      } else {
        setPhase('installing');
      }
    } catch (err) {
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Unable to download update APK.');
    }
  };

  const handleInstallReadyApk = async () => {
    setError(null);
    try {
      const res = await installDownloadedUpdateApk();
      if (res.status === 'needs_permission') {
        setPhase('needs_permission');
      } else {
        setPhase('installing');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open package installer.');
    }
  };

  const handleSkip = () => {
    skipUpdateVersion(release.versionName);
    onClose();
  };

  const totalSize = progress.totalBytes || release.apkSize;
  const native = isCapacitorNative();
  const safeReleaseUrl =
    toSafeExternalHttpUrl(release.htmlUrl, ['github.com']) ||
    'https://github.com/betaindo45/maiterial-net/releases';
  const safeApkDownloadUrl = release.apkUrl
    ? toSafeExternalHttpUrl(release.apkUrl, ['github.com'])
    : null;

  return (
    <Dialog
      open={open}
      onClose={phase === 'downloading' ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle
        sx={{
          px: { xs: 2, sm: 3 },
          pt: { xs: 2, sm: 2.5 },
          pb: 1.25,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 3,
              bgcolor: theme.m3.primaryContainer,
              color: theme.m3.onPrimaryContainer,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <SystemUpdateRoundedIcon />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
              Update Available
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4 }}>
              <Chip
                size="small"
                label={`v${release.currentVersion} → v${release.versionName}`}
                className="mono-num"
                color="primary"
                sx={{ height: 22, fontSize: '0.72rem', fontWeight: 800 }}
              />
              {release.apkSize > 0 && (
                <Typography variant="caption" className="mono-num" color="text.secondary">
                  {formatBytes(release.apkSize)}
                </Typography>
              )}
            </Stack>
          </Box>
        </Stack>
        {phase !== 'downloading' && (
          <IconButton size="small" onClick={onClose} aria-label="Close update dialog">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        )}
      </DialogTitle>

      <DialogContent sx={{ px: { xs: 2, sm: 3 }, pt: 1.5, pb: 2 }}>
        <Stack spacing={2}>
          {error && (
            <Alert severity="error" sx={{ borderRadius: 3 }}>
              {error}
            </Alert>
          )}

          {phase === 'needs_permission' && (
            <Alert severity="info" sx={{ borderRadius: 3 }}>
              APK downloaded! Enable <strong>Allow from this source</strong> in Android Settings, then return here and tap <strong>Install Update</strong>.
            </Alert>
          )}

          {phase === 'installing' && (
            <Alert severity="success" sx={{ borderRadius: 3 }}>
              Android Package Installer opened — confirm installation to finish updating Maiterial Net.
            </Alert>
          )}

          {phase === 'downloading' && (
            <Box
              sx={{
                p: 2,
                borderRadius: 3.5,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}66`,
              }}
            >
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Downloading {release.apkName}…
                </Typography>
                <Typography variant="caption" className="mono-num" fontWeight={700}>
                  {progress.percent >= 0 ? `${progress.percent}%` : formatBytes(progress.receivedBytes)}
                </Typography>
              </Stack>
              <LinearProgress
                variant={progress.percent >= 0 ? 'determinate' : 'indeterminate'}
                value={Math.max(0, Math.min(100, progress.percent))}
                sx={{ height: 8, borderRadius: 999 }}
              />
              <Typography variant="caption" className="mono-num" color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
                {formatBytes(progress.receivedBytes)}
                {totalSize > 0 ? ` / ${formatBytes(totalSize)}` : ''}
              </Typography>
            </Box>
          )}

          <Box
            sx={{
              p: 2,
              borderRadius: 3.5,
              bgcolor: theme.m3.surfaceContainerLow,
              border: `1px solid ${theme.m3.outlineVariant}55`,
              maxHeight: 220,
              overflowY: 'auto',
            }}
          >
            <Typography variant="subtitle2" fontWeight={800} gutterBottom>
              {release.title || `Release ${release.tagName}`}
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.5, fontSize: '0.84rem' }}
            >
              {release.notes || 'Bug fixes, layout improvements, and performance updates.'}
            </Typography>
          </Box>
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions
        sx={{
          px: { xs: 2, sm: 3 },
          py: { xs: 1.5, sm: 2 },
          flexDirection: { xs: 'column-reverse', sm: 'row' },
          justifyContent: { sm: 'space-between' },
          alignItems: { xs: 'stretch', sm: 'center' },
          gap: 1,
          '& > :not(style) ~ :not(style)': { ml: { xs: 0, sm: 1 } },
        }}
      >
        <Stack direction="row" spacing={1} justifyContent={{ xs: 'space-between', sm: 'flex-start' }}>
          <Button onClick={handleSkip} color="inherit" size="small" disabled={phase === 'downloading'}>
            Skip Version
          </Button>
          {native ? (
            <Button
              size="small"
              color="inherit"
              endIcon={<OpenInNewRoundedIcon fontSize="small" />}
              href={safeReleaseUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </Button>
          ) : (
            safeApkDownloadUrl && (
              <Button
                size="small"
                color="inherit"
                startIcon={<DownloadRoundedIcon fontSize="small" />}
                href={safeApkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Download APK
              </Button>
            )
          )}
        </Stack>

        {!native ? (
          <Button
            variant="contained"
            endIcon={<OpenInNewRoundedIcon />}
            href={safeReleaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            sx={{ whiteSpace: 'nowrap' }}
          >
            Open Release Page
          </Button>
        ) : phase === 'needs_permission' || phase === 'installing' ? (
          <Button
            variant="contained"
            startIcon={<InstallMobileRoundedIcon />}
            onClick={handleInstallReadyApk}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Install Update
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<DownloadRoundedIcon />}
            disabled={phase === 'downloading' || !release.apkUrl}
            onClick={handleDownloadAndInstall}
            sx={{ whiteSpace: 'nowrap' }}
          >
            {phase === 'downloading' ? 'Downloading…' : 'Download & Install'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
