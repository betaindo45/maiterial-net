import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import type { PlayerProfile, RatingBreakdown } from '../types/maimai';
import {
  generateB50Image,
  type B50RenderResult,
  type B50ThemeId,
} from '../utils/b50ImageGenerator';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';

interface B50ImageDialogProps {
  open: boolean;
  onClose: () => void;
  profile: PlayerProfile;
  rating: RatingBreakdown;
}

const THEME_OPTIONS: Array<{ id: B50ThemeId; label: string }> = [
  { id: 'midnight', label: 'Midnight Prism' },
  { id: 'daybreak', label: 'Sky Daybreak' },
  { id: 'neon', label: 'Arcade Neon' },
];

function sanitizeFileSegment(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 32) || 'player';
}

export function B50ImageDialog({ open, onClose, profile, rating }: B50ImageDialogProps) {
  const theme = useTheme();
  const [b50Theme, setB50Theme] = useState<B50ThemeId>(() =>
    theme.palette.mode === 'dark' ? 'midnight' : 'daybreak'
  );
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: 0,
  });
  const [result, setResult] = useState<B50RenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  useBackHandler(open, onClose);

  const activeUrlRef = useRef<string | null>(null);
  const renderRunRef = useRef(0);

  const revokePreviousUrl = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  const runRender = useCallback(
    async (selectedTheme: B50ThemeId) => {
      const runId = ++renderRunRef.current;
      setRendering(true);
      setError(null);
      setCopied(false);
      setSavedPath(null);
      setProgress({ loaded: 0, total: 0 });

      try {
        const rendered = await generateB50Image(profile, rating, {
          theme: selectedTheme,
          onProgress: (loaded, total) => {
            if (renderRunRef.current === runId) {
              setProgress({ loaded, total });
            }
          },
        });
        if (renderRunRef.current !== runId) {
          URL.revokeObjectURL(rendered.dataUrl);
          return;
        }
        revokePreviousUrl();
        activeUrlRef.current = rendered.dataUrl;
        setResult(rendered);
      } catch (err) {
        if (renderRunRef.current === runId) {
          setError(err instanceof Error ? err.message : 'Unable to generate B50 image.');
        }
      } finally {
        if (renderRunRef.current === runId) {
          setRendering(false);
        }
      }
    },
    [profile, rating, revokePreviousUrl]
  );

  useEffect(() => {
    if (open) {
      runRender(b50Theme);
    } else {
      renderRunRef.current++;
      revokePreviousUrl();
      setResult(null);
      setError(null);
      setCopied(false);
    }
  }, [open, b50Theme, runRender, revokePreviousUrl]);

  useEffect(() => revokePreviousUrl, [revokePreviousUrl]);

  const handleDownload = async () => {
    if (!result) return;
    const filename = `maiterial-net-b50-${sanitizeFileSegment(profile.name)}-${rating.totalRating}.png`;
    try {
      const saved = await saveBlobFile(result.blob, filename);
      setSavedPath(saved);
      window.setTimeout(() => setSavedPath(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save PNG file.');
    }
  };

  const handleCopyImage = async () => {
    if (!result) return;
    setError(null);
    const filename = `maiterial-net-b50-${sanitizeFileSegment(profile.name)}-${rating.totalRating}.png`;
    try {
      await copyImageBlobToClipboard(result.blob, filename);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not copy image to clipboard — please use Download PNG.'
      );
    }
  };

  const handleShareImage = async () => {
    if (!result) return;
    setError(null);
    const filename = `maiterial-net-b50-${sanitizeFileSegment(profile.name)}-${rating.totalRating}.png`;
    try {
      await shareImageBlob(result.blob, filename, `Maiterial Net B50 (${rating.totalRating} RT)`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to share PNG.');
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle
        sx={{
          pb: 1.2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Stack direction="row" spacing={1.2} alignItems="center">
          <ImageRoundedIcon color="primary" />
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Best 50 Image Generator
            </Typography>
          </Box>
        </Stack>
        <IconButton onClick={onClose} aria-label="Close B50 image generator">
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ p: { xs: 2, md: 3 } }}>
        <Stack spacing={2}>
          {/* Controls bar */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mr: 0.5 }}>
                CARD STYLE:
              </Typography>
              {THEME_OPTIONS.map((opt) => (
                <Chip
                  key={opt.id}
                  label={opt.label}
                  onClick={() => setB50Theme(opt.id)}
                  disabled={rendering}
                  sx={{
                    borderRadius: 999,
                    fontWeight: 700,
                    bgcolor:
                      b50Theme === opt.id
                        ? theme.m3.primaryContainer
                        : theme.m3.surfaceContainerHigh,
                    color:
                      b50Theme === opt.id
                        ? theme.m3.onPrimaryContainer
                        : theme.m3.onSurfaceVariant,
                  }}
                />
              ))}
            </Stack>

            {result && !rendering && (
              <Typography variant="caption" className="mono-num" color="text.secondary">
                {result.width}×{result.height}px • {(result.blob.size / 1024).toFixed(0)} KB •{' '}
                {result.jacketsLoaded}/{result.jacketsTotal} jackets
              </Typography>
            )}
          </Stack>

          {error && (
            <Alert severity="warning" sx={{ borderRadius: 3 }}>
              {error}
            </Alert>
          )}

          {rendering && (
            <Box
              sx={{
                p: 3,
                borderRadius: 4,
                bgcolor: theme.m3.surfaceContainerLow,
                border: `1px solid ${theme.m3.outlineVariant}66`,
              }}
            >
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Loading song jackets and rendering B50 card…
                </Typography>
                <Typography variant="caption" className="mono-num" fontWeight={700}>
                  {progress.loaded}/{progress.total} ({progressPct}%)
                </Typography>
              </Stack>
              <LinearProgress
                variant={progress.total > 0 ? 'determinate' : 'indeterminate'}
                value={progressPct}
                sx={{ height: 8, borderRadius: 999 }}
              />
            </Box>
          )}

          {result && (
            <Box
              sx={{
                borderRadius: 4,
                overflow: 'auto',
                maxHeight: '64vh',
                bgcolor: theme.m3.surfaceContainerLowest,
                border: `1px solid ${theme.m3.outlineVariant}66`,
                p: 1.5,
                textAlign: 'center',
              }}
            >
              <Box
                component="img"
                src={result.dataUrl}
                alt={`Maiterial Net Best 50 image for ${profile.name}`}
                sx={{
                  width: '100%',
                  height: 'auto',
                  borderRadius: 2.5,
                  display: 'block',
                  boxShadow: '0 12px 32px rgba(0,0,0,0.22)',
                }}
              />
            </Box>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="text"
          startIcon={<RefreshRoundedIcon />}
          disabled={rendering}
          onClick={() => runRender(b50Theme)}
        >
          Regenerate
        </Button>

        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button
            variant="outlined"
            startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
            disabled={!result || rendering}
            onClick={handleCopyImage}
          >
            {copied ? 'Copied PNG!' : 'Copy Image'}
          </Button>
          {canShareImages() && (
            <Button
              variant="outlined"
              startIcon={<ShareRoundedIcon />}
              disabled={!result || rendering}
              onClick={handleShareImage}
            >
              Share
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={savedPath ? <CheckRoundedIcon /> : <DownloadRoundedIcon />}
            disabled={!result || rendering}
            onClick={handleDownload}
          >
            {savedPath ? 'Saved PNG!' : 'Download PNG'}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
