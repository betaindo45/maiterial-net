import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import type { PlayerProfile } from '../types/maimai';
import type { ArcadeCreditGroup } from '../utils/creditGrouping';
import type { B50ThemeId } from '../utils/b50ImageGenerator';
import {
  generateCreditPhotoImage,
  type CreditPhotoRenderResult,
} from '../utils/creditPhotoGenerator';
import {
  resolveRecordTiming,
  summarizeSessionTiming,
  useSessionTimingCache,
} from '../utils/sessionTimingCache';
import { maimaiApi } from '../services/api';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';

const SHOW_TIMING_KEY = 'mdxm_creditphoto_show_timing_v1';

function readBoolPref(key: string, fallback = true): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeBoolPref(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

interface CreditPhotoDialogProps {
  credit: ArcadeCreditGroup | null;
  profile?: PlayerProfile | null;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: B50ThemeId; label: string }> = [
  { id: 'midnight', label: 'Midnight Prism' },
  { id: 'daybreak', label: 'Sky Daybreak' },
  { id: 'neon', label: 'Arcade Neon' },
];

export function CreditPhotoDialog({
  credit,
  profile,
  onClose,
}: CreditPhotoDialogProps) {
  const theme = useTheme();
  const open = Boolean(credit);
  const { timings, save: saveTiming } = useSessionTimingCache();

  const [cardTheme, setCardTheme] = useState<B50ThemeId>(() =>
    theme.palette.mode === 'dark' ? 'midnight' : 'daybreak'
  );
  const [showTiming, setShowTiming] = useState<boolean>(() => readBoolPref(SHOW_TIMING_KEY, true));
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<CreditPhotoRenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [loadingTiming, setLoadingTiming] = useState(false);
  const [timingProgress, setTimingProgress] = useState<{ done: number; total: number } | null>(null);

  const cancelTimingRef = useRef(false);
  const autoFetchedCreditIdRef = useRef<string | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  useBackHandler(open, onClose);

  const revokePrevious = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }, []);

  const missingTimingTracks = useMemo(() => {
    if (!credit) return [];
    return credit.tracks.filter((r) => Boolean(r.idx) && !resolveRecordTiming(r, timings));
  }, [credit, timings]);

  const timingSummary = useMemo(
    () => (credit ? summarizeSessionTiming(credit.tracks, timings) : null),
    [credit, timings]
  );
  const hasAnyTiming = Boolean(timingSummary && timingSummary.loadedCount > 0);
  const canToggleTiming = hasAnyTiming || missingTimingTracks.length > 0;

  useEffect(() => {
    if (!open) {
      cancelTimingRef.current = true;
      autoFetchedCreditIdRef.current = null;
      setLoadingTiming(false);
      setTimingProgress(null);
      setNotice(null);
    }
  }, [open]);

  useEffect(() => {
    if (!credit) {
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

    generateCreditPhotoImage(credit, {
      profile,
      timings,
      showTiming: showTiming && hasAnyTiming,
      theme: cardTheme,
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
          setError(err instanceof Error ? err.message : 'Unable to generate credit photo PNG.');
        }
      })
      .finally(() => {
        if (runIdRef.current === runId) setRendering(false);
      });
  }, [credit, profile, timings, showTiming, hasAnyTiming, cardTheme, revokePrevious]);

  useEffect(() => revokePrevious, [revokePrevious]);

  const handleLoadCreditTiming = useCallback(async () => {
    if (!credit) return;
    if (loadingTiming) {
      cancelTimingRef.current = true;
      return;
    }
    const missing = missingTimingTracks;
    if (missing.length === 0) return;

    cancelTimingRef.current = false;
    setNotice(null);
    setError(null);
    setLoadingTiming(true);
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
        setNotice(
          'No FAST/LATE counts were returned by SEGA NET for these tracks. Check that FAST/LATE display is enabled on your cabinet.'
        );
      }
    } finally {
      setLoadingTiming(false);
      setTimingProgress(null);
    }
  }, [credit, loadingTiming, missingTimingTracks, saveTiming]);

  // Automatically load missing Fast/Late timing once per credit open when Fast/Late is enabled
  useEffect(() => {
    if (!open || !credit || !showTiming) return;
    if (loadingTiming || missingTimingTracks.length === 0) return;
    if (autoFetchedCreditIdRef.current === credit.id) return;
    autoFetchedCreditIdRef.current = credit.id;
    void handleLoadCreditTiming();
  }, [open, credit, showTiming, loadingTiming, missingTimingTracks.length, handleLoadCreditTiming]);

  const filename = credit
    ? `maiterial-credit-${credit.dateKey.replace(/[^a-zA-Z0-9_-]/g, '-')}-c${credit.creditIndexInDay}.png`
    : 'maiterial-credit.png';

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
    if (!result || !credit) return;
    setError(null);
    try {
      await shareImageBlob(
        result.blob,
        filename,
        `maimai DX Credit #${credit.creditIndexInDay} (${credit.dateLabel})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open share sheet.');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <PhotoCameraRoundedIcon color="primary" />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
              Credit Photo PNG
            </Typography>
            {credit && (
              <Typography variant="caption" color="text.secondary" className="mono-num">
                {credit.dateLabel}
                {credit.timeRangeLabel ? ` · ${credit.timeRangeLabel}` : ''} · Credit #
                {credit.creditIndexInDay} ({credit.trackCount} track
                {credit.trackCount === 1 ? '' : 's'})
              </Typography>
            )}
          </Box>
        </Stack>
        <IconButton
          aria-label="Close credit photo dialog"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            justifyContent="space-between"
            flexWrap="wrap"
            useFlexGap
          >
            <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
              {THEME_OPTIONS.map((opt) => (
                <Chip
                  key={opt.id}
                  label={opt.label}
                  clickable
                  onClick={() => setCardTheme(opt.id)}
                  sx={{
                    fontWeight: 700,
                    borderRadius: 999,
                    bgcolor:
                      cardTheme === opt.id
                        ? theme.palette.primary.main
                        : theme.m3.surfaceContainerHigh,
                    color: cardTheme === opt.id ? '#fff' : theme.m3.onSurfaceVariant,
                  }}
                />
              ))}
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {(missingTimingTracks.length > 0 || loadingTiming) && (
                <Button
                  size="small"
                  variant={loadingTiming ? 'contained' : 'outlined'}
                  color={loadingTiming ? 'warning' : 'primary'}
                  startIcon={
                    loadingTiming ? (
                      <CircularProgress size={13} color="inherit" />
                    ) : (
                      <SpeedRoundedIcon sx={{ fontSize: '15px !important' }} />
                    )
                  }
                  onClick={() => void handleLoadCreditTiming()}
                  sx={{ borderRadius: 999, fontWeight: 700, fontSize: '0.74rem' }}
                >
                  {loadingTiming && timingProgress
                    ? `Cancel (${timingProgress.done}/${timingProgress.total})`
                    : `Load Timing (${missingTimingTracks.length})`}
                </Button>
              )}

              <Tooltip
                title={
                  hasAnyTiming
                    ? 'Toggle FAST / LATE counts and credit balance bar'
                    : missingTimingTracks.length > 0
                      ? 'Enable to fetch FAST / LATE counts for this credit'
                      : 'No FAST / LATE data stored for these tracks'
                }
              >
                <span>
                  <FormControlLabel
                    sx={{ m: 0 }}
                    control={
                      <Switch
                        size="small"
                        checked={showTiming && canToggleTiming}
                        disabled={!canToggleTiming}
                        onChange={(_, checked) => {
                          setShowTiming(checked);
                          writeBoolPref(SHOW_TIMING_KEY, checked);
                          if (!checked && loadingTiming) {
                            cancelTimingRef.current = true;
                          } else if (
                            checked &&
                            !loadingTiming &&
                            missingTimingTracks.length > 0 &&
                            credit
                          ) {
                            autoFetchedCreditIdRef.current = credit.id;
                            void handleLoadCreditTiming();
                          }
                        }}
                      />
                    }
                    label={
                      <Typography variant="caption" fontWeight={700}>
                        Fast/Late
                      </Typography>
                    }
                  />
                </span>
              </Tooltip>
            </Stack>
          </Stack>

          {notice && (
            <Alert severity="info" onClose={() => setNotice(null)}>
              {notice}
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {savedPath && <Alert severity="success">Saved PNG: {savedPath}</Alert>}

          {rendering ? (
            <Stack alignItems="center" spacing={1.5} sx={{ py: 6 }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary">
                Rendering credit photo card...
              </Typography>
            </Stack>
          ) : result ? (
            <Box
              component="img"
              src={result.dataUrl}
              alt="Credit Photo Preview"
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
