import { useCallback, useEffect, useRef, useState } from 'react';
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
  IconButton,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import type { PlayerProfile } from '../types/maimai';
import type { ArcadeSessionGroup } from '../utils/levelFilter';
import type { SessionTimingSummary } from '../utils/sessionTimingCache';
import type { B50ThemeId } from '../utils/b50ImageGenerator';
import {
  generateSessionRecapImage,
  type SessionRecapRenderResult,
} from '../utils/sessionRecapGenerator';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';

interface SessionRecapDialogProps {
  session: ArcadeSessionGroup | null;
  profile?: PlayerProfile | null;
  timingSummary?: SessionTimingSummary | null;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: B50ThemeId; label: string }> = [
  { id: 'midnight', label: 'Midnight Prism' },
  { id: 'daybreak', label: 'Sky Daybreak' },
  { id: 'neon', label: 'Arcade Neon' },
];

export function SessionRecapDialog({
  session,
  profile,
  timingSummary,
  onClose,
}: SessionRecapDialogProps) {
  const theme = useTheme();
  const open = Boolean(session);
  const [recapTheme, setRecapTheme] = useState<B50ThemeId>(() =>
    theme.palette.mode === 'dark' ? 'midnight' : 'daybreak'
  );
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<SessionRecapRenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  useBackHandler(open, onClose);

  const activeUrlRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  const revokePrevious = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!session) {
      runIdRef.current++;
      revokePrevious();
      setResult(null);
      setError(null);
      setCopied(false);
      return;
    }

    const runId = ++runIdRef.current;
    setRendering(true);
    setError(null);
    setCopied(false);
    setSavedPath(null);

    generateSessionRecapImage(session, {
      profile,
      timingSummary,
      theme: recapTheme,
    })
      .then((rendered) => {
        if (runIdRef.current !== runId) {
          URL.revokeObjectURL(rendered.dataUrl);
          return;
        }
        revokePrevious();
        activeUrlRef.current = rendered.dataUrl;
        setResult(rendered);
      })
      .catch((err) => {
        if (runIdRef.current === runId) {
          setError(err instanceof Error ? err.message : 'Unable to generate session recap PNG.');
        }
      })
      .finally(() => {
        if (runIdRef.current === runId) setRendering(false);
      });
  }, [session, profile, timingSummary, recapTheme, revokePrevious]);

  useEffect(() => revokePrevious, [revokePrevious]);

  const filename = `maiterial-session-${(session?.dateKey || 'recent').replace(/[^a-zA-Z0-9_-]/g, '-')}.png`;

  const handleDownload = async () => {
    if (!result) return;
    try {
      const saved = await saveBlobFile(result.blob, filename);
      setSavedPath(saved);
      window.setTimeout(() => setSavedPath(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save PNG file.');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    setError(null);
    try {
      await copyImageBlobToClipboard(result.blob, filename);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not copy PNG to clipboard. Use Download PNG.'
      );
    }
  };

  const handleShare = async () => {
    if (!result || !session) return;
    setError(null);
    try {
      await shareImageBlob(
        result.blob,
        filename,
        `maimai DX Session Recap (${session.label})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open share sheet.');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <ImageRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight={800}>
            Session Recap PNG
          </Typography>
        </Stack>
        <IconButton
          aria-label="Close session recap dialog"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
            {THEME_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                label={opt.label}
                clickable
                onClick={() => setRecapTheme(opt.id)}
                sx={{
                  fontWeight: 700,
                  borderRadius: 999,
                  bgcolor:
                    recapTheme === opt.id
                      ? theme.palette.primary.main
                      : theme.m3.surfaceContainerHigh,
                  color: recapTheme === opt.id ? '#fff' : theme.m3.onSurfaceVariant,
                }}
              />
            ))}
          </Stack>

          {error && <Alert severity="error">{error}</Alert>}
          {savedPath && <Alert severity="success">Saved PNG: {savedPath}</Alert>}

          {rendering ? (
            <Stack alignItems="center" spacing={1.5} sx={{ py: 6 }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary">
                Rendering session recap card...
              </Typography>
            </Stack>
          ) : result ? (
            <Box
              component="img"
              src={result.dataUrl}
              alt="Session Recap Preview"
              sx={{
                width: '100%',
                height: 'auto',
                borderRadius: 3,
                border: `1px solid ${theme.m3.outlineVariant}`,
                display: 'block',
              }}
            />
          ) : null}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="outlined"
          startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
          disabled={!result || rendering}
          onClick={handleCopy}
        >
          {copied ? 'Copied PNG' : 'Copy PNG'}
        </Button>
        {canShareImages() && (
          <Button
            variant="outlined"
            startIcon={<ShareRoundedIcon />}
            disabled={!result || rendering}
            onClick={handleShare}
          >
            Share
          </Button>
        )}
        <Button
          variant="contained"
          startIcon={<DownloadRoundedIcon />}
          disabled={!result || rendering}
          onClick={handleDownload}
        >
          Download PNG
        </Button>
      </DialogActions>
    </Dialog>
  );
}
