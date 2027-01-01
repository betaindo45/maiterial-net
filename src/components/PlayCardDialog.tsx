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
  IconButton,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import type { PlayerProfile, PlayRecord, SongScore } from '../types/maimai';
import type { B50ThemeId } from '../utils/b50ImageGenerator';
import {
  generatePlayCardImage,
  type PlayCardRenderResult,
} from '../utils/playCardGenerator';
import {
  formatPlayCountBadge,
  resolvePlayCardLastPlayed,
  type PlayCardDifficultyRow,
  type PlayCardPlayCount,
} from '../utils/playCardStats';
import {
  canShareImages,
  copyImageBlobToClipboard,
  saveBlobFile,
  shareImageBlob,
} from '../native/nativeHttp';
import { useBackHandler } from '../native/backNavigation';

const SHOW_PLAY_COUNT_KEY = 'mdxm_playcard_show_playcount_v1';
const SHOW_LAST_PLAYED_KEY = 'mdxm_playcard_show_lastplayed_v1';
const SHOW_ALL_DIFFS_KEY = 'mdxm_playcard_all_diffs_v1';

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
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

interface PlayCardDialogProps {
  open: boolean;
  onClose: () => void;
  data: SongScore | PlayRecord | null;
  record?: PlayRecord | null;
  profile?: PlayerProfile | null;
  playCount?: PlayCardPlayCount | null;
  lastPlayedAt?: string;
  allDifficulties?: PlayCardDifficultyRow[];
  totalPlayCount?: number;
  loadingPlayStats?: boolean;
}

const THEME_OPTIONS: Array<{ id: B50ThemeId; label: string }> = [
  { id: 'midnight', label: 'Midnight Prism' },
  { id: 'daybreak', label: 'Sky Daybreak' },
  { id: 'neon', label: 'Arcade Neon' },
];

function safeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'score';
}

export function PlayCardDialog({
  open,
  onClose,
  data,
  record,
  profile,
  playCount,
  lastPlayedAt,
  allDifficulties = [],
  totalPlayCount = 0,
  loadingPlayStats = false,
}: PlayCardDialogProps) {
  const theme = useTheme();
  const [cardTheme, setCardTheme] = useState<B50ThemeId>(() =>
    theme.palette.mode === 'dark' ? 'midnight' : 'daybreak'
  );
  const [showAllDiffs, setShowAllDiffs] = useState<boolean>(() =>
    readBoolPref(SHOW_ALL_DIFFS_KEY, false)
  );
  const [showPlayCount, setShowPlayCount] = useState<boolean>(() =>
    readBoolPref(SHOW_PLAY_COUNT_KEY, true)
  );
  const [showLastPlayed, setShowLastPlayed] = useState<boolean>(() =>
    readBoolPref(SHOW_LAST_PLAYED_KEY, true)
  );
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<PlayCardRenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);

  const canAllDiffs = Boolean(data && data.chartType !== 'UTAGE' && allDifficulties.length > 0);
  const useAllDiffs = showAllDiffs && canAllDiffs;

  const chartPlays = playCount?.chart;
  const totalPlays = playCount?.total;
  const hasSinglePlayCount = Boolean(formatPlayCountBadge(playCount));
  const hasAllDiffPlayCount = Boolean(
    totalPlayCount > 0 || allDifficulties.some((r) => (r.playCount ?? 0) > 0)
  );
  const hasPlayCount = useAllDiffs ? hasAllDiffPlayCount : hasSinglePlayCount;

  const resolvedLastPlayed = resolvePlayCardLastPlayed({
    recordPlayedAt: record?.playedAt,
    lastPlayedAt,
  });
  const hasAllDiffLastPlayed = allDifficulties.some((r) => Boolean(r.lastPlayedAt));
  const hasLastPlayed = useAllDiffs ? hasAllDiffLastPlayed : Boolean(resolvedLastPlayed);

  const renderedPlayCountKey =
    !useAllDiffs && showPlayCount && hasSinglePlayCount
      ? `${chartPlays ?? ''}:${totalPlays ?? ''}`
      : '';
  const renderedLastPlayed =
    !useAllDiffs && showLastPlayed && hasLastPlayed ? resolvedLastPlayed : undefined;

  const allDiffsSig = useMemo(() => {
    if (!useAllDiffs) return '';
    return JSON.stringify({
      showPlayCount: showPlayCount && hasAllDiffPlayCount,
      showLastPlayed: showLastPlayed && hasAllDiffLastPlayed,
      totalPlayCount,
      rows: allDifficulties,
    });
  }, [
    useAllDiffs,
    showPlayCount,
    hasAllDiffPlayCount,
    showLastPlayed,
    hasAllDiffLastPlayed,
    totalPlayCount,
    allDifficulties,
  ]);
  const allDiffsRef = useRef<PlayCardDifficultyRow[]>(allDifficulties);
  allDiffsRef.current = allDifficulties;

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
    if (!open || !data) {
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

    const effectivePlayCount = renderedPlayCountKey
      ? { chart: chartPlays, total: totalPlays }
      : null;

    generatePlayCardImage(data, {
      record,
      profile,
      theme: cardTheme,
      mode: useAllDiffs ? 'all-difficulties' : 'single',
      playCount: effectivePlayCount,
      lastPlayedAt: renderedLastPlayed,
      allDifficulties: useAllDiffs ? allDiffsRef.current : undefined,
      totalPlayCount: useAllDiffs && showPlayCount ? totalPlayCount : undefined,
      showPlayCount: showPlayCount && hasPlayCount,
      showLastPlayed: showLastPlayed && hasLastPlayed,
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
          setError(err instanceof Error ? err.message : 'Unable to generate Play Card PNG.');
        }
      })
      .finally(() => {
        if (runIdRef.current === runId) setRendering(false);
      });
  }, [
    open,
    data,
    record,
    profile,
    cardTheme,
    useAllDiffs,
    renderedPlayCountKey,
    renderedLastPlayed,
    allDiffsSig,
    chartPlays,
    totalPlays,
    totalPlayCount,
    showPlayCount,
    showLastPlayed,
    hasPlayCount,
    hasLastPlayed,
    revokePrevious,
  ]);

  useEffect(() => revokePrevious, [revokePrevious]);

  const filename = useAllDiffs
    ? `maiterial-song-${safeSegment(data?.title || 'score')}-all.png`
    : `maiterial-play-${safeSegment(data?.title || 'score')}-${(data?.achievement || 0).toFixed(2)}.png`;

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
    if (!result || !data) return;
    setError(null);
    try {
      await shareImageBlob(
        result.blob,
        filename,
        useAllDiffs
          ? `${data.title} — All Difficulties`
          : `${data.title} — ${data.achievement.toFixed(4)}%`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open share sheet.');
    }
  };

  const toggleChipSx = (active: boolean) => ({
    fontWeight: 700,
    borderRadius: 999,
    ...(active
      ? {
          bgcolor: theme.m3.secondaryContainer,
          color: theme.m3.onSecondaryContainer,
        }
      : {
          borderColor: theme.m3.outlineVariant,
          color: theme.m3.onSurfaceVariant,
        }),
  });

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <ImageRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight={800}>
            Share Play Card PNG
          </Typography>
        </Stack>
        <IconButton
          aria-label="Close play card dialog"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap alignItems="center">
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

            <Tooltip
              title={
                canAllDiffs
                  ? useAllDiffs
                    ? 'Switch back to single-chart Play Card'
                    : 'Show all played difficulties with scores, play counts, and last played'
                  : data?.chartType === 'UTAGE'
                    ? 'UTAGE charts only have one difficulty'
                    : 'No played difficulty data available'
              }
            >
              <span>
                <Chip
                  label="All Difficulties"
                  clickable={canAllDiffs}
                  disabled={!canAllDiffs}
                  icon={useAllDiffs ? <CheckRoundedIcon /> : undefined}
                  variant={useAllDiffs ? 'filled' : 'outlined'}
                  aria-pressed={useAllDiffs}
                  onClick={() => {
                    if (!canAllDiffs) return;
                    setShowAllDiffs((prev) => {
                      const next = !prev;
                      writeBoolPref(SHOW_ALL_DIFFS_KEY, next);
                      return next;
                    });
                  }}
                  sx={toggleChipSx(useAllDiffs)}
                />
              </span>
            </Tooltip>

            <Tooltip
              title={
                hasPlayCount
                  ? showPlayCount
                    ? 'Hide play count on PNG'
                    : 'Show play count on PNG'
                  : loadingPlayStats
                    ? 'Loading play count...'
                    : 'Play count unavailable for this chart'
              }
            >
              <span>
                <Chip
                  label="Play Count"
                  clickable={hasPlayCount}
                  disabled={!hasPlayCount}
                  icon={showPlayCount && hasPlayCount ? <CheckRoundedIcon /> : undefined}
                  variant={showPlayCount && hasPlayCount ? 'filled' : 'outlined'}
                  aria-pressed={showPlayCount && hasPlayCount}
                  onClick={() => {
                    if (!hasPlayCount) return;
                    setShowPlayCount((prev) => {
                      const next = !prev;
                      writeBoolPref(SHOW_PLAY_COUNT_KEY, next);
                      return next;
                    });
                  }}
                  sx={toggleChipSx(showPlayCount && hasPlayCount)}
                />
              </span>
            </Tooltip>

            <Tooltip
              title={
                hasLastPlayed
                  ? showLastPlayed
                    ? 'Hide last played date on PNG'
                    : 'Show last played date on PNG'
                  : !useAllDiffs && record?.playedAt && lastPlayedAt
                    ? 'Play timestamp is already shown on this card'
                    : loadingPlayStats
                      ? 'Loading last played date...'
                      : 'Last played date unavailable for this chart'
              }
            >
              <span>
                <Chip
                  label="Last Played"
                  clickable={hasLastPlayed}
                  disabled={!hasLastPlayed}
                  icon={showLastPlayed && hasLastPlayed ? <CheckRoundedIcon /> : undefined}
                  variant={showLastPlayed && hasLastPlayed ? 'filled' : 'outlined'}
                  aria-pressed={showLastPlayed && hasLastPlayed}
                  onClick={() => {
                    if (!hasLastPlayed) return;
                    setShowLastPlayed((prev) => {
                      const next = !prev;
                      writeBoolPref(SHOW_LAST_PLAYED_KEY, next);
                      return next;
                    });
                  }}
                  sx={toggleChipSx(showLastPlayed && hasLastPlayed)}
                />
              </span>
            </Tooltip>

            {loadingPlayStats && !hasPlayCount && !hasLastPlayed && (
              <Stack direction="row" spacing={0.6} alignItems="center" sx={{ ml: 0.5 }}>
                <CircularProgress size={13} />
                <Typography variant="caption" color="text.secondary">
                  Loading play stats...
                </Typography>
              </Stack>
            )}
          </Stack>

          {error && <Alert severity="error">{error}</Alert>}
          {savedPath && <Alert severity="success">Saved PNG: {savedPath}</Alert>}

          {rendering ? (
            <Stack alignItems="center" spacing={1.5} sx={{ py: 6 }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary">
                Rendering share card...
              </Typography>
            </Stack>
          ) : result ? (
            <Box
              component="img"
              src={result.dataUrl}
              alt="Play Card Preview"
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
